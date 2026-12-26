from __future__ import annotations

import re
import secrets

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import ensure_course_access, ensure_course_manager, get_current_user, require_roles
from app.models import (
    AssessmentAttempt,
    AttemptStatus,
    Course,
    Enrollment,
    LiveClass,
    LiveClassMessage,
    User,
    UserRole,
)
from app.schemas import (
    LiveClassCreate,
    LiveClassMessageCreate,
    LiveClassMessageOut,
    LiveClassOut,
    LiveClassUpdate,
)

router = APIRouter(prefix="/api/live-classes", tags=["Live Classes & Q&A"])


def _build_jitsi_url(course_code: str, title: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9]+", "-", f"{course_code}-{title}".lower()).strip("-")[:32] or "session"
    suffix = secrets.token_hex(3)
    return f"https://meet.jit.si/LearnLens-{slug}-{suffix}"


def _serialize_class(db: Session, lc: LiveClass, current_user: User) -> LiveClassOut:
    msg_count = int(
        db.scalar(
            select(func.count(LiveClassMessage.id)).where(
                LiveClassMessage.live_class_id == lc.id
            )
        )
        or 0
    )
    unanswered_q = int(
        db.scalar(
            select(func.count(LiveClassMessage.id)).where(
                LiveClassMessage.live_class_id == lc.id,
                LiveClassMessage.is_question.is_(True),
                LiveClassMessage.is_answered.is_(False),
            )
        )
        or 0
    )
    can_manage = current_user.role == UserRole.ADMIN or (
        current_user.role == UserRole.INSTRUCTOR
        and lc.course is not None
        and lc.course.instructor_id == current_user.id
    )
    return LiveClassOut(
        id=lc.id,
        course_id=lc.course_id,
        course_code=lc.course.code if lc.course else "",
        course_title=lc.course.title if lc.course else "",
        instructor_id=lc.instructor_id,
        instructor_name=lc.instructor.full_name if lc.instructor else None,
        title=lc.title,
        description=lc.description,
        scheduled_at=lc.scheduled_at,
        duration_minutes=lc.duration_minutes,
        meeting_mode="custom" if lc.meeting_mode == "custom" else "jitsi",
        meeting_url=lc.meeting_url,
        status=lc.status if lc.status in {"scheduled", "live", "ended"} else "scheduled",  # type: ignore[arg-type]
        message_count=msg_count,
        unanswered_questions_count=unanswered_q,
        can_manage=can_manage,
        created_at=lc.created_at,
    )


def _check_exam_guard(db: Session, user: User) -> None:
    if user.role != UserRole.STUDENT:
        return
    active_attempt = db.scalar(
        select(AssessmentAttempt.id)
        .where(
            AssessmentAttempt.student_id == user.id,
            AssessmentAttempt.status == AttemptStatus.IN_PROGRESS,
        )
        .limit(1)
    )
    if active_attempt:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Live class chat is unavailable while you have an active timed assessment in progress.",
        )


@router.get("", response_model=list[LiveClassOut])
def list_live_classes(
    course_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[LiveClassOut]:
    stmt = (
        select(LiveClass)
        .options(joinedload(LiveClass.course), joinedload(LiveClass.instructor))
        .order_by(LiveClass.scheduled_at.desc())
    )
    if course_id is not None:
        ensure_course_access(db, current_user, course_id)
        stmt = stmt.where(LiveClass.course_id == course_id)
    elif current_user.role == UserRole.STUDENT:
        stmt = stmt.join(Enrollment, Enrollment.course_id == LiveClass.course_id).where(
            Enrollment.student_id == current_user.id
        )
    elif current_user.role == UserRole.INSTRUCTOR:
        stmt = stmt.join(Course, Course.id == LiveClass.course_id).where(
            Course.instructor_id == current_user.id
        )

    rows = db.scalars(stmt).unique().all()
    # Sort: live first, then upcoming scheduled (soonest first), then ended (newest first)
    def sort_key(lc: LiveClass):
        ts = lc.scheduled_at.timestamp() if lc.scheduled_at else 0
        if lc.status == "live":
            return (0, -ts)
        if lc.status == "scheduled":
            return (1, ts)
        return (2, -ts)

    rows.sort(key=sort_key)
    return [_serialize_class(db, lc, current_user) for lc in rows]


@router.post("", response_model=LiveClassOut, status_code=status.HTTP_201_CREATED)
def create_live_class(
    payload: LiveClassCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> LiveClassOut:
    course = ensure_course_manager(db, current_user, payload.course_id)
    if payload.meeting_mode == "custom":
        url = (payload.meeting_url or "").strip()
        if not url or not re.match(r"^https?://", url, re.IGNORECASE):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please enter a valid meeting link starting with https://",
            )
    else:
        url = _build_jitsi_url(course.code, payload.title)

    lc = LiveClass(
        course_id=course.id,
        instructor_id=current_user.id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        scheduled_at=payload.scheduled_at,
        duration_minutes=payload.duration_minutes,
        meeting_mode=payload.meeting_mode,
        meeting_url=url,
        status="scheduled",
    )
    db.add(lc)
    db.commit()
    lc = db.scalar(
        select(LiveClass)
        .options(joinedload(LiveClass.course), joinedload(LiveClass.instructor))
        .where(LiveClass.id == lc.id)
    )
    assert lc is not None
    return _serialize_class(db, lc, current_user)


@router.get("/{class_id}", response_model=LiveClassOut)
def get_live_class(
    class_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LiveClassOut:
    lc = db.scalar(
        select(LiveClass)
        .options(joinedload(LiveClass.course), joinedload(LiveClass.instructor))
        .where(LiveClass.id == class_id)
    )
    if not lc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live class not found")
    ensure_course_access(db, current_user, lc.course_id)
    return _serialize_class(db, lc, current_user)


@router.patch("/{class_id}", response_model=LiveClassOut)
def update_live_class(
    class_id: int,
    payload: LiveClassUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> LiveClassOut:
    lc = db.scalar(
        select(LiveClass)
        .options(joinedload(LiveClass.course), joinedload(LiveClass.instructor))
        .where(LiveClass.id == class_id)
    )
    if not lc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live class not found")
    ensure_course_manager(db, current_user, lc.course_id)

    fields = payload.model_fields_set
    if "title" in fields and payload.title is not None:
        lc.title = payload.title.strip()
    if "description" in fields and payload.description is not None:
        lc.description = payload.description.strip()
    if "scheduled_at" in fields and payload.scheduled_at is not None:
        lc.scheduled_at = payload.scheduled_at
    if "duration_minutes" in fields and payload.duration_minutes is not None:
        lc.duration_minutes = payload.duration_minutes
    if "meeting_mode" in fields and payload.meeting_mode is not None:
        lc.meeting_mode = payload.meeting_mode
    if "meeting_url" in fields and payload.meeting_url:
        if not re.match(r"^https?://", payload.meeting_url.strip(), re.IGNORECASE):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Meeting link must start with https://",
            )
        lc.meeting_url = payload.meeting_url.strip()
    if "status" in fields and payload.status is not None:
        lc.status = payload.status

    db.commit()
    db.refresh(lc)
    return _serialize_class(db, lc, current_user)


@router.delete("/{class_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_live_class(
    class_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> None:
    lc = db.get(LiveClass, class_id)
    if not lc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live class not found")
    ensure_course_manager(db, current_user, lc.course_id)
    db.delete(lc)
    db.commit()


# ---------- Live Q&A Chat Endpoints ----------
@router.get("/{class_id}/messages", response_model=list[LiveClassMessageOut])
def list_class_messages(
    class_id: int,
    after_id: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[LiveClassMessageOut]:
    lc = db.get(LiveClass, class_id)
    if not lc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live class not found")
    ensure_course_access(db, current_user, lc.course_id)
    stmt = (
        select(LiveClassMessage)
        .where(LiveClassMessage.live_class_id == class_id, LiveClassMessage.id > after_id)
        .order_by(LiveClassMessage.id.asc())
        .limit(200)
    )
    rows = db.scalars(stmt).all()
    return [LiveClassMessageOut.model_validate(m) for m in rows]


@router.post("/{class_id}/messages", response_model=LiveClassMessageOut, status_code=status.HTTP_201_CREATED)
def post_class_message(
    class_id: int,
    payload: LiveClassMessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> LiveClassMessageOut:
    lc = db.get(LiveClass, class_id)
    if not lc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live class not found")
    ensure_course_access(db, current_user, lc.course_id)
    _check_exam_guard(db, current_user)

    msg = LiveClassMessage(
        live_class_id=class_id,
        sender_id=current_user.id,
        sender_name=current_user.full_name,
        sender_role=current_user.role.value,
        content=payload.content.strip(),
        is_question=payload.is_question and current_user.role == UserRole.STUDENT,
        is_answered=False,
    )
    db.add(msg)
    db.commit()
    db.refresh(msg)
    return LiveClassMessageOut.model_validate(msg)


@router.patch("/{class_id}/messages/{message_id}/answered", response_model=LiveClassMessageOut)
def toggle_question_answered(
    class_id: int,
    message_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> LiveClassMessageOut:
    lc = db.get(LiveClass, class_id)
    if not lc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live class not found")
    ensure_course_manager(db, current_user, lc.course_id)
    msg = db.get(LiveClassMessage, message_id)
    if not msg or msg.live_class_id != class_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")
    msg.is_answered = not msg.is_answered
    db.commit()
    db.refresh(msg)
    return LiveClassMessageOut.model_validate(msg)


@router.delete("/{class_id}/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_class_message(
    class_id: int,
    message_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> None:
    lc = db.get(LiveClass, class_id)
    if not lc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Live class not found")
    ensure_course_manager(db, current_user, lc.course_id)
    msg = db.get(LiveClassMessage, message_id)
    if not msg or msg.live_class_id != class_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Message not found")
    db.delete(msg)
    db.commit()
