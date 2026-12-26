from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import ensure_course_access, get_current_user, require_roles
from app.models import (
    Assessment,
    AssessmentAttempt,
    AssessmentCodingProblem,
    AssessmentQuestion,
    AssessmentStatus,
    AttemptAnswer,
    AttemptCodeAnswer,
    AttemptStatus,
    CodingProblem,
    QuestionStatus,
    Recommendation,
    User,
    UserRole,
)
from app.schemas import (
    AttemptResultOut,
    AttemptSessionOut,
    CodeRunOut,
    CodeRunRequest,
    CodingExample,
    RecommendationOut,
    ResultCodingProblemOut,
    ResultQuestionOut,
    SaveAnswerRequest,
    SaveCodeAnswerRequest,
    StudentCodingProblemOut,
    StudentQuestionOut,
    SubmitAttemptRequest,
    TopicBreakdownItem,
)
from app.services.code_runner import execute_python_tests
from app.services.grading_service import check_and_auto_finalize_if_expired, finalize_and_grade_attempt

router = APIRouter(prefix="/api/attempts", tags=["Timed Assessments & Grading"])


def _safe_coding_examples(raw: str) -> list[CodingExample]:
    try:
        items = json.loads(raw or "[]")
        if isinstance(items, list):
            return [
                CodingExample(
                    input=str(x.get("input", "")),
                    output=str(x.get("output", "")),
                    explanation=str(x.get("explanation", "")),
                )
                for x in items
                if isinstance(x, dict)
            ]
    except json.JSONDecodeError:
        pass
    return []


def _build_session_response(db: Session, attempt: AssessmentAttempt) -> AttemptSessionOut:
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
    saved_answers = {
        a.question_id: a.selected_option
        for a in db.scalars(select(AttemptAnswer).where(AttemptAnswer.attempt_id == attempt.id)).all()
    }
    saved_code = {
        c.coding_problem_id: c.source_code
        for c in db.scalars(select(AttemptCodeAnswer).where(AttemptCodeAnswer.attempt_id == attempt.id)).all()
    }

    # STRICTLY filter to approved questions and omit correct_option & explanation
    questions_out: list[StudentQuestionOut] = []
    for aq in assessment.assessment_questions:
        q = aq.question
        if q.status != QuestionStatus.APPROVED:
            continue
        questions_out.append(
            StudentQuestionOut(
                question_id=q.id,
                position=aq.position,
                marks=aq.marks,
                topic=q.topic,
                difficulty=q.difficulty,
                prompt=q.prompt,
                option_a=q.option_a,
                option_b=q.option_b,
                option_c=q.option_c,
                option_d=q.option_d,
                selected_option=saved_answers.get(q.id),
            )
        )

    coding_out: list[StudentCodingProblemOut] = []
    for ac in assessment.assessment_coding_problems:
        cp = ac.coding_problem
        if cp.status != QuestionStatus.APPROVED:
            continue
        vis = sum(1 for tc in cp.test_cases if not tc.is_hidden)
        hid = sum(1 for tc in cp.test_cases if tc.is_hidden)
        coding_out.append(
            StudentCodingProblemOut(
                coding_problem_id=cp.id,
                position=ac.position,
                marks=ac.marks,
                title=cp.title,
                topic=cp.topic,
                difficulty=cp.difficulty,
                description=cp.description,
                constraints=cp.constraints,
                examples=_safe_coding_examples(cp.examples_json),
                function_name=cp.function_name,
                starter_code=cp.starter_code,
                visible_test_count=vis,
                hidden_test_count=hid,
                source_code=saved_code.get(cp.id, cp.starter_code),
            )
        )

    return AttemptSessionOut(
        attempt_id=attempt.id,
        assessment_id=assessment.id,
        assessment_title=assessment.title,
        course_id=assessment.course_id,
        course_code=assessment.course.code,
        course_title=assessment.course.title,
        status=attempt.status,
        started_at=attempt.started_at,
        expires_at=attempt.expires_at,
        server_time=datetime.now(timezone.utc),
        duration_minutes=assessment.duration_minutes,
        passing_marks=assessment.passing_marks,
        total_marks=assessment.total_marks,
        questions=questions_out,
        coding_problems=coding_out,
    )


def _build_result_response(
    db: Session,
    attempt: AssessmentAttempt,
    current_user: User,
) -> AttemptResultOut:
    assessment = db.scalar(
        select(Assessment)
        .options(
            joinedload(Assessment.course),
            joinedload(Assessment.assessment_questions).joinedload(AssessmentQuestion.question),
            joinedload(Assessment.assessment_coding_problems).joinedload(AssessmentCodingProblem.coding_problem),
        )
        .where(Assessment.id == attempt.assessment_id)
    )
    student = db.get(User, attempt.student_id)
    answers_map = {
        a.question_id: a
        for a in db.scalars(select(AttemptAnswer).where(AttemptAnswer.attempt_id == attempt.id)).all()
    }
    code_answers_map = {
        c.coding_problem_id: c
        for c in db.scalars(select(AttemptCodeAnswer).where(AttemptCodeAnswer.attempt_id == attempt.id)).all()
    }

    # Business Rule: Correct answers stay hidden until results are released (for students)
    can_view_answers = (
        current_user.role in {UserRole.INSTRUCTOR, UserRole.ADMIN}
        or assessment.results_released
    )

    topic_agg: dict[str, dict[str, float]] = defaultdict(
        lambda: {"correct": 0, "total": 0, "earned": 0.0, "max": 0.0}
    )
    questions_out: list[ResultQuestionOut] = []

    for aq in assessment.assessment_questions:
        q = aq.question
        ans = answers_map.get(q.id)
        topic_agg[q.topic]["total"] += 1
        topic_agg[q.topic]["max"] += float(aq.marks)
        if ans and ans.is_correct:
            topic_agg[q.topic]["correct"] += 1
        if ans and ans.marks_awarded is not None:
            topic_agg[q.topic]["earned"] += float(ans.marks_awarded)

        questions_out.append(
            ResultQuestionOut(
                question_id=q.id,
                position=aq.position,
                marks=aq.marks,
                topic=q.topic,
                difficulty=q.difficulty,
                prompt=q.prompt,
                option_a=q.option_a,
                option_b=q.option_b,
                option_c=q.option_c,
                option_d=q.option_d,
                selected_option=ans.selected_option if ans else None,
                correct_option=q.correct_option if can_view_answers else None,
                is_correct=ans.is_correct if (can_view_answers and ans) else None,
                marks_awarded=ans.marks_awarded if (can_view_answers and ans) else None,
                explanation=q.explanation if can_view_answers else None,
            )
        )

    coding_results_out: list[ResultCodingProblemOut] = []
    for ac in assessment.assessment_coding_problems:
        cp = ac.coding_problem
        ca = code_answers_map.get(cp.id)
        topic_agg[cp.topic]["total"] += 1
        topic_agg[cp.topic]["max"] += float(ac.marks)
        if ca and ca.total_count > 0 and ca.passed_count == ca.total_count:
            topic_agg[cp.topic]["correct"] += 1
        if ca and ca.marks_awarded is not None:
            topic_agg[cp.topic]["earned"] += float(ca.marks_awarded)
        coding_results_out.append(
            ResultCodingProblemOut(
                coding_problem_id=cp.id,
                position=ac.position,
                marks=ac.marks,
                title=cp.title,
                topic=cp.topic,
                difficulty=cp.difficulty,
                source_code=ca.source_code if ca else "",
                passed_count=ca.passed_count if (can_view_answers and ca) else None,
                total_count=ca.total_count if (can_view_answers and ca) else None,
                marks_awarded=ca.marks_awarded if (can_view_answers and ca) else None,
                error_message=ca.error_message if (can_view_answers and ca) else None,
                execution_ms=ca.execution_ms if (can_view_answers and ca) else None,
            )
        )

    topic_breakdown: list[TopicBreakdownItem] = []
    if can_view_answers:
        for topic, stats in sorted(topic_agg.items()):
            pct = round((stats["earned"] / stats["max"]) * 100.0, 1) if stats["max"] > 0 else 0.0
            topic_breakdown.append(
                TopicBreakdownItem(
                    topic=topic,
                    correct_count=int(stats["correct"]),
                    total_questions=int(stats["total"]),
                    marks_awarded=round(stats["earned"], 2),
                    max_marks=round(stats["max"], 2),
                    percentage=pct,
                    needs_attention=pct < 50.0,
                )
            )

    recs_out: list[RecommendationOut] = []
    if can_view_answers:
        recs = db.scalars(
            select(Recommendation)
            .options(joinedload(Recommendation.course), joinedload(Recommendation.material))
            .where(Recommendation.attempt_id == attempt.id)
            .order_by(Recommendation.score_percentage.asc())
        ).all()
        recs_out = [
            RecommendationOut(
                id=r.id,
                student_id=r.student_id,
                course_id=r.course_id,
                course_code=r.course.code if r.course else None,
                course_title=r.course.title if r.course else None,
                assessment_id=r.assessment_id,
                attempt_id=r.attempt_id,
                material_id=r.material_id,
                material_title=r.material.title if r.material else None,
                topic=r.topic,
                score_percentage=r.score_percentage,
                message=r.message,
                ai_generated=r.ai_generated,
                is_dismissed=r.is_dismissed,
                created_at=r.created_at,
            )
            for r in recs
        ]

    return AttemptResultOut(
        attempt_id=attempt.id,
        assessment_id=assessment.id,
        assessment_title=assessment.title,
        course_id=assessment.course_id,
        course_code=assessment.course.code,
        course_title=assessment.course.title,
        student_id=attempt.student_id,
        student_name=student.full_name if student else "Unknown",
        status=attempt.status,
        started_at=attempt.started_at,
        expires_at=attempt.expires_at,
        submitted_at=attempt.submitted_at,
        results_released=assessment.results_released,
        score=attempt.score if can_view_answers else None,
        max_score=attempt.max_score if can_view_answers else None,
        percentage=attempt.percentage if can_view_answers else None,
        passing_marks=assessment.passing_marks,
        passed=attempt.passed if can_view_answers else None,
        topic_breakdown=topic_breakdown,
        questions=questions_out,
        coding_results=coding_results_out,
        recommendations=recs_out,
    )


@router.post("/assessments/{assessment_id}/start", response_model=AttemptSessionOut)
def start_or_resume_attempt(
    assessment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> AttemptSessionOut:
    """Starts a new timed attempt with server-controlled started_at/expires_at,
    OR resumes the existing in-progress attempt so the timer survives refresh.
    Blocks duplicate attempts after submission.
    """
    assessment = db.get(Assessment, assessment_id)
    if not assessment or assessment.status != AssessmentStatus.PUBLISHED:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Assessment is not available for taking",
        )
    ensure_course_access(db, current_user, assessment.course_id)

    attempt = db.scalar(
        select(AssessmentAttempt).where(
            AssessmentAttempt.assessment_id == assessment_id,
            AssessmentAttempt.student_id == current_user.id,
        )
    )
    if attempt:
        attempt = check_and_auto_finalize_if_expired(db, attempt)
        if attempt.status != AttemptStatus.IN_PROGRESS:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You have already submitted this assessment. Duplicate submissions are not allowed.",
            )
        return _build_session_response(db, attempt)

    now = datetime.now(timezone.utc)
    expires = now + timedelta(minutes=assessment.duration_minutes)
    attempt = AssessmentAttempt(
        assessment_id=assessment.id,
        student_id=current_user.id,
        started_at=now,
        expires_at=expires,
        status=AttemptStatus.IN_PROGRESS,
    )
    db.add(attempt)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        # Concurrent double-click safety: fetch the winning row
        attempt = db.scalar(
            select(AssessmentAttempt).where(
                AssessmentAttempt.assessment_id == assessment_id,
                AssessmentAttempt.student_id == current_user.id,
            )
        )
        if attempt and attempt.status != AttemptStatus.IN_PROGRESS:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="You have already submitted this assessment.",
            )
    db.refresh(attempt)
    return _build_session_response(db, attempt)


@router.get("/{attempt_id}", response_model=AttemptSessionOut)
def get_attempt_session(
    attempt_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> AttemptSessionOut:
    attempt = db.get(AssessmentAttempt, attempt_id)
    if not attempt or attempt.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")
    attempt = check_and_auto_finalize_if_expired(db, attempt)
    if attempt.status != AttemptStatus.IN_PROGRESS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This attempt has already been submitted",
        )
    return _build_session_response(db, attempt)


@router.put("/{attempt_id}/answers", status_code=status.HTTP_200_OK)
def save_answer(
    attempt_id: int,
    payload: SaveAnswerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> dict:
    attempt = db.get(AssessmentAttempt, attempt_id)
    if not attempt or attempt.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")
    attempt = check_and_auto_finalize_if_expired(db, attempt)
    if attempt.status != AttemptStatus.IN_PROGRESS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Time has expired or this attempt is already submitted",
        )

    valid_q = db.scalar(
        select(AssessmentQuestion.id).where(
            AssessmentQuestion.assessment_id == attempt.assessment_id,
            AssessmentQuestion.question_id == payload.question_id,
        )
    )
    if not valid_q:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Question is not part of this assessment",
        )

    ans = db.scalar(
        select(AttemptAnswer).where(
            AttemptAnswer.attempt_id == attempt.id,
            AttemptAnswer.question_id == payload.question_id,
        )
    )
    now = datetime.now(timezone.utc)
    if ans is None:
        ans = AttemptAnswer(
            attempt_id=attempt.id,
            question_id=payload.question_id,
            selected_option=payload.selected_option,
            answered_at=now,
        )
        db.add(ans)
    else:
        ans.selected_option = payload.selected_option
        ans.answered_at = now

    db.commit()
    return {"saved": True, "server_time": now.isoformat()}


@router.put("/{attempt_id}/code", status_code=status.HTTP_200_OK)
def save_code_answer(
    attempt_id: int,
    payload: SaveCodeAnswerRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> dict:
    attempt = db.get(AssessmentAttempt, attempt_id)
    if not attempt or attempt.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")
    attempt = check_and_auto_finalize_if_expired(db, attempt)
    if attempt.status != AttemptStatus.IN_PROGRESS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Time has expired or this attempt is already submitted",
        )

    valid_cp = db.scalar(
        select(AssessmentCodingProblem.id).where(
            AssessmentCodingProblem.assessment_id == attempt.assessment_id,
            AssessmentCodingProblem.coding_problem_id == payload.coding_problem_id,
        )
    )
    if not valid_cp:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Coding problem is not part of this assessment",
        )

    ca = db.scalar(
        select(AttemptCodeAnswer).where(
            AttemptCodeAnswer.attempt_id == attempt.id,
            AttemptCodeAnswer.coding_problem_id == payload.coding_problem_id,
        )
    )
    now = datetime.now(timezone.utc)
    if ca is None:
        ca = AttemptCodeAnswer(
            attempt_id=attempt.id,
            coding_problem_id=payload.coding_problem_id,
            source_code=payload.source_code,
            answered_at=now,
        )
        db.add(ca)
    else:
        ca.source_code = payload.source_code
        ca.answered_at = now
    db.commit()
    return {"saved": True, "server_time": now.isoformat()}


@router.post("/{attempt_id}/code/{coding_problem_id}/run", response_model=CodeRunOut)
def run_exam_sample_tests(
    attempt_id: int,
    coding_problem_id: int,
    payload: CodeRunRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> CodeRunOut:
    """Runs ONLY visible sample test cases inside an active timed assessment and auto-saves code."""
    attempt = db.get(AssessmentAttempt, attempt_id)
    if not attempt or attempt.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")
    attempt = check_and_auto_finalize_if_expired(db, attempt)
    if attempt.status != AttemptStatus.IN_PROGRESS:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Attempt is no longer active.")

    link = db.scalar(
        select(AssessmentCodingProblem)
        .options(joinedload(AssessmentCodingProblem.coding_problem).joinedload(CodingProblem.test_cases))
        .where(
            AssessmentCodingProblem.assessment_id == attempt.assessment_id,
            AssessmentCodingProblem.coding_problem_id == coding_problem_id,
        )
    )
    if not link:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coding problem not in assessment.")

    # Auto-save draft code
    now = datetime.now(timezone.utc)
    ca = db.scalar(
        select(AttemptCodeAnswer).where(
            AttemptCodeAnswer.attempt_id == attempt.id,
            AttemptCodeAnswer.coding_problem_id == coding_problem_id,
        )
    )
    if ca is None:
        db.add(
            AttemptCodeAnswer(
                attempt_id=attempt.id,
                coding_problem_id=coding_problem_id,
                source_code=payload.source_code,
                answered_at=now,
            )
        )
    else:
        ca.source_code = payload.source_code
        ca.answered_at = now
    db.commit()

    cp = link.coding_problem
    visible_cases = [
        {
            "id": tc.id,
            "input_json": tc.input_json,
            "expected_json": tc.expected_json,
            "is_hidden": False,
            "position": tc.position,
        }
        for tc in cp.test_cases
        if not tc.is_hidden
    ]
    res = execute_python_tests(
        source_code=payload.source_code,
        function_name=cp.function_name,
        test_cases=visible_cases,
        mask_hidden=True,
    )
    return CodeRunOut(**res)


@router.post("/{attempt_id}/submit", response_model=AttemptResultOut)
def submit_attempt(
    attempt_id: int,
    payload: SubmitAttemptRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> AttemptResultOut:
    attempt = db.get(AssessmentAttempt, attempt_id)
    if not attempt or attempt.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")
    if attempt.status != AttemptStatus.IN_PROGRESS:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Duplicate submission rejected: this assessment has already been submitted.",
        )

    # Check if expired BEFORE applying new late answers (grace window of 5 seconds for network latency)
    now = datetime.now(timezone.utc)
    expires_utc = (
        attempt.expires_at.replace(tzinfo=timezone.utc)
        if attempt.expires_at.tzinfo is None
        else attempt.expires_at.astimezone(timezone.utc)
    )
    is_expired = now > (expires_utc + timedelta(seconds=5))

    if not is_expired and (payload.answers or payload.code_answers):
        valid_qids = set(
            db.scalars(
                select(AssessmentQuestion.question_id).where(
                    AssessmentQuestion.assessment_id == attempt.assessment_id
                )
            ).all()
        )
        for item in payload.answers:
            if item.question_id not in valid_qids:
                continue
            ans = db.scalar(
                select(AttemptAnswer).where(
                    AttemptAnswer.attempt_id == attempt.id,
                    AttemptAnswer.question_id == item.question_id,
                )
            )
            if ans is None:
                db.add(
                    AttemptAnswer(
                        attempt_id=attempt.id,
                        question_id=item.question_id,
                        selected_option=item.selected_option,
                        answered_at=now,
                    )
                )
            else:
                ans.selected_option = item.selected_option
                ans.answered_at = now

        valid_cpids = set(
            db.scalars(
                select(AssessmentCodingProblem.coding_problem_id).where(
                    AssessmentCodingProblem.assessment_id == attempt.assessment_id
                )
            ).all()
        )
        for item in payload.code_answers:
            if item.coding_problem_id not in valid_cpids:
                continue
            ca = db.scalar(
                select(AttemptCodeAnswer).where(
                    AttemptCodeAnswer.attempt_id == attempt.id,
                    AttemptCodeAnswer.coding_problem_id == item.coding_problem_id,
                )
            )
            if ca is None:
                db.add(
                    AttemptCodeAnswer(
                        attempt_id=attempt.id,
                        coding_problem_id=item.coding_problem_id,
                        source_code=item.source_code,
                        answered_at=now,
                    )
                )
            else:
                ca.source_code = item.source_code
                ca.answered_at = now
        db.commit()

    # Record violation / termination metadata so Admin & Instructors can see WHY an attempt ended
    attempt.tab_switch_warnings = max(attempt.tab_switch_warnings or 0, int(payload.tab_switch_warnings or 0))
    reason = (payload.termination_reason or "").strip()[:160] or None
    if is_expired and not reason:
        reason = "Time expired"
    elif payload.auto_submitted and not reason:
        reason = "Auto-submitted"
    if reason:
        attempt.termination_reason = reason

    attempt = finalize_and_grade_attempt(
        db,
        attempt,
        auto_submitted=(is_expired or bool(payload.auto_submitted)),
    )
    return _build_result_response(db, attempt, current_user)


@router.get("/{attempt_id}/result", response_model=AttemptResultOut)
def get_attempt_result(
    attempt_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> AttemptResultOut:
    attempt = db.get(AssessmentAttempt, attempt_id)
    if not attempt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Attempt not found")
    assessment = db.get(Assessment, attempt.assessment_id)
    ensure_course_access(db, current_user, assessment.course_id)

    if current_user.role == UserRole.STUDENT and attempt.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Forbidden")

    attempt = check_and_auto_finalize_if_expired(db, attempt)
    if attempt.status == AttemptStatus.IN_PROGRESS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Assessment attempt is still in progress",
        )
    return _build_result_response(db, attempt, current_user)
