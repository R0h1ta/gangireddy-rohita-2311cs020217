from __future__ import annotations

import csv
import io

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import ensure_course_access, require_roles
from app.models import Assessment, AssessmentAttempt, AttemptStatus, Course, User, UserRole
from app.services.analytics_service import get_topic_stats

router = APIRouter(prefix="/api/reports", tags=["Reports & CSV Export"])


@router.get("/attempts.csv")
def export_attempts_csv(
    course_id: int | None = None,
    assessment_id: int | None = None,
    search: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> StreamingResponse:
    stmt = (
        select(AssessmentAttempt)
        .options(
            joinedload(AssessmentAttempt.student),
            joinedload(AssessmentAttempt.assessment).joinedload(Assessment.course),
        )
        .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
        .join(Course, Assessment.course_id == Course.id)
        .join(User, AssessmentAttempt.student_id == User.id)
        .where(
            AssessmentAttempt.status.in_([AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED])
        )
        .order_by(AssessmentAttempt.submitted_at.desc())
    )

    if course_id is not None:
        ensure_course_access(db, current_user, course_id)
        stmt = stmt.where(Course.id == course_id)
    elif current_user.role == UserRole.INSTRUCTOR:
        stmt = stmt.where(Course.instructor_id == current_user.id)

    if assessment_id is not None:
        stmt = stmt.where(Assessment.id == assessment_id)
    if search and search.strip():
        q = search.strip().lower()
    else:
        q = None

    rows = db.scalars(stmt).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Attempt ID",
            "Course Code",
            "Course Title",
            "Assessment Title",
            "Student Name",
            "Student Email",
            "Status",
            "Score",
            "Max Score",
            "Percentage",
            "Passed",
            "Started At",
            "Submitted At",
        ]
    )
    for a in rows:
        if q and not (
            q in a.student.full_name.lower()
            or q in a.student.email.lower()
            or q in a.assessment.title.lower()
            or q in a.assessment.course.code.lower()
        ):
            continue
        writer.writerow(
            [
                a.id,
                a.assessment.course.code,
                a.assessment.course.title,
                a.assessment.title,
                a.student.full_name,
                a.student.email,
                a.status.value,
                a.score,
                a.max_score,
                a.percentage,
                "Yes" if a.passed else "No",
                a.started_at.isoformat() if a.started_at else "",
                a.submitted_at.isoformat() if a.submitted_at else "",
            ]
        )

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="aistudylab-performance-report.csv"'},
    )


@router.get("/topics.csv")
def export_topics_csv(
    course_id: int | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> StreamingResponse:
    if course_id is not None:
        ensure_course_access(db, current_user, course_id)
        course_ids = [course_id]
    elif current_user.role == UserRole.INSTRUCTOR:
        course_ids = list(
            db.scalars(select(Course.id).where(Course.instructor_id == current_user.id)).all()
        )
    else:
        course_ids = None

    stats = get_topic_stats(db, course_ids=course_ids)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "Course Code",
            "Topic",
            "Attempts",
            "Questions Answered",
            "Correct Count",
            "Accuracy %",
            "Needs Attention (<50%)",
        ]
    )
    for s in stats:
        writer.writerow(
            [
                s.course_code or "",
                s.topic,
                s.attempts_count,
                s.questions_answered,
                s.correct_count,
                s.accuracy_pct,
                "Yes" if s.needs_attention else "No",
            ]
        )

    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="aistudylab-topic-analysis.csv"'},
    )

