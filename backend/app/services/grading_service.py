from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.models import (
    Assessment,
    AssessmentAttempt,
    AssessmentCodingProblem,
    AssessmentQuestion,
    AttemptAnswer,
    AttemptCodeAnswer,
    AttemptStatus,
    CodingProblem,
    Material,
    Recommendation,
)
from app.services.ai_service import generate_recommendation_text
from app.services.code_runner import execute_python_tests


def ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def finalize_and_grade_attempt(
    db: Session,
    attempt: AssessmentAttempt,
    *,
    auto_submitted: bool = False,
    enrich_recommendations_with_ai: bool = True,
) -> AssessmentAttempt:
    """Deterministically grades an attempt server-side against the approved answer key.
    Also generates Recommendation rows for any topic where the student scored strictly below 50%.
    Idempotent: refuses to re-grade if already submitted.
    """
    if attempt.status in {
        AttemptStatus.SUBMITTED,
        AttemptStatus.AUTO_SUBMITTED,
    }:
        return attempt

    assessment = db.scalar(
        select(Assessment)
        .options(
            joinedload(Assessment.course),
            joinedload(Assessment.assessment_questions).joinedload(AssessmentQuestion.question),
            joinedload(Assessment.assessment_coding_problems)
            .joinedload(AssessmentCodingProblem.coding_problem)
            .joinedload(CodingProblem.test_cases),
        )
        .where(Assessment.id == attempt.assessment_id)
    )
    if not assessment:
        raise ValueError("Assessment not found for attempt")

    existing_answers = {
        a.question_id: a
        for a in db.scalars(select(AttemptAnswer).where(AttemptAnswer.attempt_id == attempt.id)).all()
    }
    existing_code_answers = {
        c.coding_problem_id: c
        for c in db.scalars(select(AttemptCodeAnswer).where(AttemptCodeAnswer.attempt_id == attempt.id)).all()
    }

    total_score = 0.0
    max_score = 0.0
    topic_stats: dict[str, dict[str, float]] = defaultdict(
        lambda: {"earned": 0.0, "max": 0.0, "correct": 0, "total": 0}
    )
    topic_labels: dict[str, str] = {}

    now = datetime.now(timezone.utc)

    for aq in assessment.assessment_questions:
        q = aq.question
        marks = float(aq.marks)
        max_score += marks
        t_clean = (q.topic or "General").strip()
        t_key = t_clean.lower()
        topic_labels.setdefault(t_key, t_clean)
        topic_stats[t_key]["max"] += marks
        topic_stats[t_key]["total"] += 1

        ans = existing_answers.get(q.id)
        if ans is None:
            ans = AttemptAnswer(
                attempt_id=attempt.id,
                question_id=q.id,
                selected_option=None,
                answered_at=now,
            )
            db.add(ans)

        is_correct = bool(ans.selected_option and ans.selected_option == q.correct_option)
        marks_awarded = marks if is_correct else 0.0
        ans.is_correct = is_correct
        ans.marks_awarded = marks_awarded

        total_score += marks_awarded
        topic_stats[t_key]["earned"] += marks_awarded
        if is_correct:
            topic_stats[t_key]["correct"] += 1

    # Grade attached coding problems against ALL visible + hidden test cases
    for ac in assessment.assessment_coding_problems:
        cp = ac.coding_problem
        marks = float(ac.marks)
        max_score += marks
        t_clean = (cp.topic or "General").strip()
        t_key = t_clean.lower()
        topic_labels.setdefault(t_key, t_clean)
        topic_stats[t_key]["max"] += marks
        topic_stats[t_key]["total"] += 1

        ca = existing_code_answers.get(cp.id)
        if ca is None:
            ca = AttemptCodeAnswer(
                attempt_id=attempt.id,
                coding_problem_id=cp.id,
                source_code="",
                answered_at=now,
            )
            db.add(ca)

        src = (ca.source_code or "").strip()
        if not src:
            ca.passed_count = 0
            ca.total_count = len(cp.test_cases)
            ca.marks_awarded = 0.0
            ca.results_json = "[]"
            ca.error_message = "No code submitted."
            ca.execution_ms = 0
        else:
            tc_dicts = [
                {
                    "id": tc.id,
                    "input_json": tc.input_json,
                    "expected_json": tc.expected_json,
                    "is_hidden": tc.is_hidden,
                    "position": tc.position,
                }
                for tc in cp.test_cases
            ]
            res = execute_python_tests(
                source_code=src,
                function_name=cp.function_name,
                test_cases=tc_dicts,
                mask_hidden=True,
            )
            ca.passed_count = int(res["passed_count"])
            ca.total_count = int(res["total_count"])
            ratio = (ca.passed_count / ca.total_count) if ca.total_count > 0 else 0.0
            ca.marks_awarded = round(marks * ratio, 2)
            ca.results_json = json.dumps(res["results"])
            ca.error_message = res["error_message"]
            ca.execution_ms = int(res["execution_ms"])

        total_score += float(ca.marks_awarded or 0.0)
        topic_stats[t_key]["earned"] += float(ca.marks_awarded or 0.0)
        if ca.total_count > 0 and ca.passed_count == ca.total_count:
            topic_stats[t_key]["correct"] += 1

    percentage = round((total_score / max_score) * 100.0, 2) if max_score > 0 else 0.0
    passed = total_score >= float(assessment.passing_marks)

    attempt.score = round(total_score, 2)
    attempt.max_score = round(max_score, 2)
    attempt.percentage = percentage
    attempt.passed = passed
    attempt.submitted_at = now
    attempt.status = AttemptStatus.AUTO_SUBMITTED if auto_submitted else AttemptStatus.SUBMITTED

    # Business Rule: Topic score below 50% triggers a relevant, deduplicated recommendation.
    # Topics are grouped case-insensitively and upserted per (student, course, assessment, normalized topic)
    # so duplicates never accumulate; student-facing endpoints also filter to results_released=True.
    for t_key, stats in topic_stats.items():
        if stats["max"] <= 0:
            continue
        topic = topic_labels[t_key]
        topic_pct = round((stats["earned"] / stats["max"]) * 100.0, 2)
        if topic_pct < 50.0:
            material = db.scalar(
                select(Material)
                .where(
                    Material.course_id == assessment.course_id,
                    func.lower(func.trim(Material.topic)) == t_key,
                )
                .order_by(Material.created_at.desc())
                .limit(1)
            )
            if material is None:
                material = db.scalar(
                    select(Material)
                    .where(Material.course_id == assessment.course_id)
                    .order_by(Material.created_at.desc())
                    .limit(1)
                )

            if enrich_recommendations_with_ai:
                msg, ai_generated = generate_recommendation_text(
                    course_title=assessment.course.title,
                    topic=topic,
                    score_percentage=topic_pct,
                    material_title=material.title if material else None,
                )
            else:
                hint = (
                    f' Review "{material.title}" focusing on key concepts and examples.'
                    if material
                    else " Review your course notes on this topic."
                )
                msg = (
                    f"Your score in {topic} ({topic_pct:.0f}%) is below the 50% mastery threshold.{hint}"
                )
                ai_generated = False

            existing_rec = db.scalar(
                select(Recommendation)
                .where(
                    Recommendation.student_id == attempt.student_id,
                    Recommendation.course_id == assessment.course_id,
                    Recommendation.assessment_id == assessment.id,
                    func.lower(func.trim(Recommendation.topic)) == t_key,
                )
                .order_by(Recommendation.id.desc())
                .limit(1)
            )
            if existing_rec:
                existing_rec.attempt_id = attempt.id
                existing_rec.material_id = material.id if material else None
                existing_rec.topic = topic
                existing_rec.score_percentage = topic_pct
                existing_rec.message = msg
                existing_rec.ai_generated = ai_generated
                existing_rec.is_dismissed = False
                existing_rec.created_at = now
            else:
                db.add(
                    Recommendation(
                        student_id=attempt.student_id,
                        course_id=assessment.course_id,
                        assessment_id=assessment.id,
                        attempt_id=attempt.id,
                        material_id=material.id if material else None,
                        topic=topic,
                        score_percentage=topic_pct,
                        message=msg,
                        ai_generated=ai_generated,
                        is_dismissed=False,
                    )
                )

    db.commit()
    db.refresh(attempt)
    return attempt


def check_and_auto_finalize_if_expired(db: Session, attempt: AssessmentAttempt) -> AssessmentAttempt:
    """If an in-progress attempt has passed its server expires_at timestamp, auto-submit and grade it."""
    if attempt.status != AttemptStatus.IN_PROGRESS:
        return attempt
    now = datetime.now(timezone.utc)
    if now > ensure_utc(attempt.expires_at):
        return finalize_and_grade_attempt(db, attempt, auto_submitted=True)
    return attempt
