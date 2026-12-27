from __future__ import annotations

import csv
import io

from fastapi import APIRouter, Depends, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import ensure_course_access, require_roles
from app.models import (
    Assessment,
    AssessmentAttempt,
    AttemptAnswer,
    AttemptStatus,
    Course,
    Enrollment,
    Question,
    User,
    UserRole,
)
from app.services.analytics_service import get_topic_stats

router = APIRouter(prefix="/api/reports", tags=["Reports & CSV Export"])


@router.get("/course-matrix")
def get_course_report_matrix(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> dict:
    course = ensure_course_access(db, current_user, course_id)
    submitted_statuses = (AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED)

    topic_stats = get_topic_stats(db, course_ids=[course.id])
    topics = [s.topic for s in topic_stats]

    # Enrolled students in this course
    enrolled_students = db.scalars(
        select(User)
        .join(Enrollment, Enrollment.student_id == User.id)
        .where(Enrollment.course_id == course.id)
        .order_by(User.full_name)
    ).all()
    student_ids = [s.id for s in enrolled_students]

    attempts_map: dict[int, tuple[int, float | None]] = {}
    per_student_topics: dict[int, dict[str, float]] = {}

    if student_ids:
        for sid, cnt, avg_pct in db.execute(
            select(
                AssessmentAttempt.student_id,
                func.count(AssessmentAttempt.id),
                func.avg(AssessmentAttempt.percentage),
            )
            .join(Assessment, AssessmentAttempt.assessment_id == Assessment.id)
            .where(
                Assessment.course_id == course.id,
                AssessmentAttempt.student_id.in_(student_ids),
                AssessmentAttempt.status.in_(submitted_statuses),
            )
            .group_by(AssessmentAttempt.student_id)
        ).all():
            attempts_map[int(sid)] = (
                int(cnt),
                round(float(avg_pct), 1) if avg_pct is not None else None,
            )

        for sid, topic, total_q, correct_q in db.execute(
            select(
                AssessmentAttempt.student_id,
                Question.topic,
                func.count(AttemptAnswer.id),
                func.sum(case((AttemptAnswer.is_correct.is_(True), 1), else_=0)),
            )
            .join(AttemptAnswer, AttemptAnswer.attempt_id == AssessmentAttempt.id)
            .join(Question, AttemptAnswer.question_id == Question.id)
            .where(
                Question.course_id == course.id,
                AssessmentAttempt.student_id.in_(student_ids),
                AssessmentAttempt.status.in_(submitted_statuses),
            )
            .group_by(AssessmentAttempt.student_id, Question.topic)
        ).all():
            tq = int(total_q or 0)
            cq = int(correct_q or 0)
            if tq > 0:
                per_student_topics.setdefault(int(sid), {})[topic] = round((cq / tq) * 100.0, 1)

    students_out = []
    for s in enrolled_students:
        tests_taken, avg_score_pct = attempts_map.get(s.id, (0, None))
        s_topics_raw = per_student_topics.get(s.id, {})
        topic_scores = {t: s_topics_raw.get(t) for t in topics}
        has_weak_topic = any(val is not None and val < 50.0 for val in topic_scores.values())
        students_out.append(
            {
                "student_id": s.id,
                "student_name": s.full_name,
                "student_email": s.email,
                "tests_taken": tests_taken,
                "average_score_pct": avg_score_pct,
                "topic_scores": topic_scores,
                "has_weak_topic": has_weak_topic,
            }
        )

    return {
        "course_id": course.id,
        "course_code": course.code,
        "course_title": course.title,
        "topics": topics,
        "topic_stats": [
            {
                "topic": t.topic,
                "course_id": t.course_id,
                "course_code": None,  # Single-course view: clean topic labels
                "attempts_count": t.attempts_count,
                "questions_answered": t.questions_answered,
                "correct_count": t.correct_count,
                "accuracy_pct": t.accuracy_pct,
                "needs_attention": t.needs_attention,
            }
            for t in topic_stats
        ],
        "students": students_out,
    }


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
        headers={"Content-Disposition": 'attachment; filename="learnlens-performance-report.csv"'},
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
        headers={"Content-Disposition": 'attachment; filename="learnlens-topic-analysis.csv"'},
    )

