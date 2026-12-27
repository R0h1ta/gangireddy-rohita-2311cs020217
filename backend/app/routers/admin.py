from __future__ import annotations

import csv
import io
import re

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import require_roles
from app.models import Assessment, AssessmentAttempt, AttemptStatus, Course, Enrollment, User, UserRole
from app.schemas import AdminUserSummaryOut, UserCreate, UserOut, UserUpdate
from app.security import hash_password

router = APIRouter(prefix="/api/admin", tags=["Admin"])


@router.get("/users", response_model=list[AdminUserSummaryOut])
def list_users(
    role: UserRole | None = None,
    search: str | None = Query(default=None, max_length=120),
    is_active: bool | None = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> list[AdminUserSummaryOut]:
    stmt = select(User).order_by(User.role, User.full_name)
    if role is not None:
        stmt = stmt.where(User.role == role)
    if is_active is not None:
        stmt = stmt.where(User.is_active == is_active)
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(or_(User.full_name.ilike(q), User.email.ilike(q)))
    users = db.scalars(stmt).all()
    if not users:
        return []

    user_ids = [u.id for u in users]

    # Grouped SQL stats (zero N+1)
    taught_map = {
        uid: int(cnt)
        for uid, cnt in db.execute(
            select(Course.instructor_id, func.count(Course.id))
            .where(Course.instructor_id.in_(user_ids))
            .group_by(Course.instructor_id)
        ).all()
        if uid is not None
    }
    enrolled_map = {
        uid: int(cnt)
        for uid, cnt in db.execute(
            select(Enrollment.student_id, func.count(Enrollment.id))
            .where(Enrollment.student_id.in_(user_ids))
            .group_by(Enrollment.student_id)
        ).all()
    }
    attempt_stats = {
        uid: (int(cnt), round(float(avg_pct), 1) if avg_pct is not None else None)
        for uid, cnt, avg_pct in db.execute(
            select(
                AssessmentAttempt.student_id,
                func.count(AssessmentAttempt.id),
                func.avg(AssessmentAttempt.percentage),
            )
            .where(
                AssessmentAttempt.student_id.in_(user_ids),
                AssessmentAttempt.status.in_([AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED]),
            )
            .group_by(AssessmentAttempt.student_id)
        ).all()
    }

    out: list[AdminUserSummaryOut] = []
    for u in users:
        base = UserOut.model_validate(u).model_dump()
        if u.role == UserRole.STUDENT:
            tests_cnt, avg_pct = attempt_stats.get(u.id, (0, None))
            out.append(
                AdminUserSummaryOut(
                    **base,
                    courses_count=enrolled_map.get(u.id, 0),
                    tests_taken=tests_cnt,
                    avg_score_pct=avg_pct,
                )
            )
        elif u.role == UserRole.INSTRUCTOR:
            out.append(
                AdminUserSummaryOut(
                    **base,
                    courses_count=taught_map.get(u.id, 0),
                    tests_taken=None,
                    avg_score_pct=None,
                )
            )
        else:
            out.append(
                AdminUserSummaryOut(
                    **base,
                    courses_count=None,
                    tests_taken=None,
                    avg_score_pct=None,
                )
            )
    return out


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> UserOut:
    email = payload.email.strip().lower()
    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with this email already exists",
        )
    user = User(
        email=email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email already in use")
    db.refresh(user)
    return UserOut.model_validate(user)


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> UserOut:
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")

    if user.id == current_admin.id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own admin account",
        )
    if payload.full_name is not None:
        user.full_name = payload.full_name.strip()
    if payload.role is not None:
        user.role = payload.role
    if payload.is_active is not None:
        user.is_active = payload.is_active
    if payload.password is not None:
        user.password_hash = hash_password(payload.password)

    db.commit()
    db.refresh(user)
    return UserOut.model_validate(user)


@router.delete("/users/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(
    user_id: int,
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_roles(UserRole.ADMIN)),
) -> None:
    if user_id == current_admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot delete your own admin account",
        )
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    db.delete(user)
    db.commit()


@router.get("/attempts")
def list_all_attempts(
    search: str | None = Query(default=None, max_length=120),
    flagged_only: bool = Query(default=False),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> list[dict]:
    """Lists student test attempts across all assessments so Admin can inspect or reset attempts."""
    attempts = db.scalars(
        select(AssessmentAttempt)
        .options(
            joinedload(AssessmentAttempt.student),
            joinedload(AssessmentAttempt.assessment).joinedload(Assessment.course),
        )
        .order_by(AssessmentAttempt.started_at.desc())
        .limit(100)
    ).all()
    q = (search or "").strip().lower()
    out: list[dict] = []
    for a in attempts:
        warnings = int(a.tab_switch_warnings or 0)
        is_flagged = a.status.value == "auto_submitted" or warnings > 0 or bool(a.termination_reason)
        if flagged_only and not is_flagged:
            continue
        student_name = a.student.full_name if a.student else "Unknown"
        student_email = a.student.email if a.student else ""
        course_code = a.assessment.course.code if a.assessment and a.assessment.course else ""
        title = a.assessment.title if a.assessment else ""
        if q and q not in student_name.lower() and q not in student_email.lower() and q not in course_code.lower() and q not in title.lower():
            continue
        out.append(
            {
                "attempt_id": a.id,
                "student_id": a.student_id,
                "student_name": student_name,
                "student_email": student_email,
                "assessment_id": a.assessment_id,
                "assessment_title": title,
                "course_code": course_code,
                "status": a.status.value,
                "score": a.score,
                "max_score": a.max_score,
                "percentage": a.percentage,
                "passed": a.passed,
                "tab_switch_warnings": warnings,
                "termination_reason": a.termination_reason,
                "is_flagged": is_flagged,
                "submitted_at": a.submitted_at.isoformat() if a.submitted_at else None,
            }
        )
    return out


@router.delete("/attempts/{attempt_id}/reset")
def reset_assessment_attempt(
    attempt_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> dict:
    """Admin-only: resets a student's assessment attempt (e.g. after a tab-switch auto-submit)
    so the student can cleanly retake the test while preserving the single-attempt database constraint.
    """
    attempt = db.scalar(
        select(AssessmentAttempt)
        .options(
            joinedload(AssessmentAttempt.student),
            joinedload(AssessmentAttempt.assessment),
        )
        .where(AssessmentAttempt.id == attempt_id)
    )
    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")

    student_name = attempt.student.full_name if attempt.student else "Student"
    assessment_title = attempt.assessment.title if attempt.assessment else "Assessment"
    db.delete(attempt)
    db.commit()
    return {
        "reset": True,
        "attempt_id": attempt_id,
        "student_name": student_name,
        "assessment_title": assessment_title,
        "message": f'Reset test attempt for {student_name} on "{assessment_title}". They can now retake it.',
    }


@router.post("/users/bulk-import")
async def bulk_import_users(
    file: UploadFile = File(...),
    default_role: UserRole = Form(UserRole.STUDENT),
    default_password: str = Form("Welcome@123"),
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> dict:
    """Admin-only CSV bulk import for students/instructors/admins with optional course auto-enrollment.
    Expected columns (case-insensitive): full_name, email, password (optional), role (optional), course_codes (optional, ';' separated).
    """
    if len(default_password.strip()) < 8:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Default password must be at least 8 characters.",
        )
    raw = await file.read()
    if len(raw) > 2 * 1024 * 1024:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="CSV file exceeds 2MB limit.")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Please upload a valid UTF-8 CSV file.")

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="CSV file appears to be empty or missing a header row.")

    courses_by_code = {c.code.strip().upper(): c for c in db.scalars(select(Course)).all()}
    existing_emails = {e.lower() for e in db.scalars(select(User.email)).all()}
    default_pw_hash = hash_password(default_password.strip())

    created_count = 0
    enrolled_count = 0
    skipped_count = 0
    errors: list[str] = []
    created_emails: list[str] = []

    email_re = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

    for idx, raw_row in enumerate(reader, start=2):
        row = {(k or "").strip().lower(): (v or "").strip() for k, v in raw_row.items()}
        full_name = row.get("full_name") or row.get("name") or ""
        email = (row.get("email") or "").lower()
        pw = row.get("password") or ""
        role_raw = (row.get("role") or "").lower()
        course_codes_raw = row.get("course_codes") or row.get("courses") or row.get("course_code") or ""

        if not full_name and not email:
            continue
        if len(full_name) < 2 or not email_re.match(email):
            skipped_count += 1
            errors.append(f"Row {idx}: invalid name or email ('{full_name}' / '{email}').")
            continue
        if email in existing_emails:
            skipped_count += 1
            errors.append(f"Row {idx}: '{email}' already exists (skipped).")
            continue

        if role_raw in {"student", "instructor", "admin"}:
            role = UserRole(role_raw)
        elif role_raw == "teacher":
            role = UserRole.INSTRUCTOR
        else:
            role = default_role

        if pw and len(pw) < 8:
            skipped_count += 1
            errors.append(f"Row {idx}: password for '{email}' must be at least 8 characters.")
            continue

        user = User(
            email=email,
            full_name=full_name[:160],
            password_hash=hash_password(pw) if pw else default_pw_hash,
            role=role,
            is_active=True,
        )
        db.add(user)
        db.flush()
        existing_emails.add(email)
        created_count += 1
        created_emails.append(email)

        if role == UserRole.STUDENT and course_codes_raw:
            codes = [c.strip().upper() for c in re.split(r"[;,|\s]+", course_codes_raw) if c.strip()]
            seen_codes: set[str] = set()
            for code in codes:
                if code in seen_codes:
                    continue
                seen_codes.add(code)
                course = courses_by_code.get(code)
                if course:
                    db.add(Enrollment(course_id=course.id, student_id=user.id))
                    enrolled_count += 1
                else:
                    errors.append(f"Row {idx}: unknown course code '{code}' for '{email}'.")

    db.commit()
    return {
        "created_count": created_count,
        "enrolled_count": enrolled_count,
        "skipped_count": skipped_count,
        "created_emails": created_emails[:20],
        "errors": errors[:25],
    }
