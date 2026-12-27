from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import ensure_course_access, ensure_course_manager, get_current_user, require_roles
from app.models import (
    Assessment,
    AssessmentAttempt,
    AssessmentCodingProblem,
    AssessmentQuestion,
    AssessmentStatus,
    AttemptStatus,
    CodingProblem,
    Course,
    Enrollment,
    Question,
    QuestionStatus,
    User,
    UserRole,
)
from app.schemas import (
    AssessmentCodingDetailOut,
    AssessmentCodingItemIn,
    AssessmentCreate,
    AssessmentDetailOut,
    AssessmentOut,
    AssessmentQuestionDetailOut,
    AssessmentQuestionItemIn,
    AssessmentUpdate,
    StudentAttemptSummary,
)

router = APIRouter(prefix="/api/assessments", tags=["Assessments"])


def _sync_assessment_questions(
    db: Session,
    assessment: Assessment,
    items: list[AssessmentQuestionItemIn],
    *,
    require_approved: bool,
) -> float:
    seen: set[int] = set()
    db.query(AssessmentQuestion).filter(AssessmentQuestion.assessment_id == assessment.id).delete()
    total_marks = 0.0

    for idx, item in enumerate(items, start=1):
        if item.question_id in seen:
            continue
        seen.add(item.question_id)

        q = db.get(Question, item.question_id)
        if not q or q.course_id != assessment.course_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Question {item.question_id} does not belong to this course",
            )
        # Business Rule: Only instructor-approved questions are published
        if require_approved and q.status != QuestionStatus.APPROVED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Question #{q.id} is not approved yet (status: {q.status.value}). Approve it before publishing.",
            )
        db.add(
            AssessmentQuestion(
                assessment_id=assessment.id,
                question_id=q.id,
                marks=float(item.marks),
                position=idx,
            )
        )
        total_marks += float(item.marks)

    return round(total_marks, 2)


def _sync_assessment_coding_problems(
    db: Session,
    assessment: Assessment,
    items: list[AssessmentCodingItemIn],
    *,
    require_approved: bool,
) -> float:
    seen: set[int] = set()
    db.query(AssessmentCodingProblem).filter(
        AssessmentCodingProblem.assessment_id == assessment.id
    ).delete()
    total_marks = 0.0

    for idx, item in enumerate(items, start=1):
        if item.coding_problem_id in seen:
            continue
        seen.add(item.coding_problem_id)

        cp = db.get(CodingProblem, item.coding_problem_id)
        if not cp or cp.course_id != assessment.course_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Coding problem {item.coding_problem_id} does not belong to this course",
            )
        if require_approved and cp.status != QuestionStatus.APPROVED:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Coding problem #{cp.id} is not approved yet (status: {cp.status.value}). Approve it before publishing.",
            )
        db.add(
            AssessmentCodingProblem(
                assessment_id=assessment.id,
                coding_problem_id=cp.id,
                marks=float(item.marks),
                position=idx,
            )
        )
        total_marks += float(item.marks)

    return round(total_marks, 2)


def _recompute_total_marks(db: Session, assessment: Assessment) -> float:
    mcq_total = (
        db.scalar(
            select(func.coalesce(func.sum(AssessmentQuestion.marks), 0.0)).where(
                AssessmentQuestion.assessment_id == assessment.id
            )
        )
        or 0.0
    )
    code_total = (
        db.scalar(
            select(func.coalesce(func.sum(AssessmentCodingProblem.marks), 0.0)).where(
                AssessmentCodingProblem.assessment_id == assessment.id
            )
        )
        or 0.0
    )
    return round(float(mcq_total) + float(code_total), 2)


def _serialize_assessment(
    db: Session,
    assessment: Assessment,
    current_user: User,
) -> AssessmentOut:
    mcq_count = (
        db.scalar(
            select(func.count(AssessmentQuestion.id)).where(
                AssessmentQuestion.assessment_id == assessment.id
            )
        )
        or 0
    )
    coding_count = (
        db.scalar(
            select(func.count(AssessmentCodingProblem.id)).where(
                AssessmentCodingProblem.assessment_id == assessment.id
            )
        )
        or 0
    )
    q_count = int(mcq_count) + int(coding_count)
    attempt_count = (
        db.scalar(
            select(func.count(AssessmentAttempt.id)).where(
                AssessmentAttempt.assessment_id == assessment.id
            )
        )
        or 0
    )

    enrolled_count = 0
    flags_count = 0
    average_score_pct = None
    pass_rate_pct = None
    if current_user.role != UserRole.STUDENT:
        enrolled_count = int(
            db.scalar(
                select(func.count(Enrollment.id)).where(Enrollment.course_id == assessment.course_id)
            )
            or 0
        )
        flags_count = int(
            db.scalar(
                select(func.count(AssessmentAttempt.id)).where(
                    AssessmentAttempt.assessment_id == assessment.id,
                    or_(
                        AssessmentAttempt.tab_switch_warnings > 0,
                        AssessmentAttempt.termination_reason.ilike("%tab%"),
                        AssessmentAttempt.termination_reason.ilike("%fullscreen%"),
                    ),
                )
            )
            or 0
        )
        completed_attempts = db.scalars(
            select(AssessmentAttempt).where(
                AssessmentAttempt.assessment_id == assessment.id,
                AssessmentAttempt.status.in_([AttemptStatus.SUBMITTED, AttemptStatus.AUTO_SUBMITTED]),
                AssessmentAttempt.percentage.is_not(None),
            )
        ).all()
        if completed_attempts:
            avg_val = sum(float(x.percentage or 0.0) for x in completed_attempts) / len(completed_attempts)
            passed_cnt = sum(1 for x in completed_attempts if x.passed)
            average_score_pct = round(avg_val, 1)
            pass_rate_pct = round((passed_cnt / len(completed_attempts)) * 100.0, 1)

    my_attempt_summary = None
    if current_user.role == UserRole.STUDENT:
        att = db.scalar(
            select(AssessmentAttempt).where(
                AssessmentAttempt.assessment_id == assessment.id,
                AssessmentAttempt.student_id == current_user.id,
            )
        )
        if att:
            hide_score = not assessment.results_released
            my_attempt_summary = StudentAttemptSummary(
                id=att.id,
                status=att.status,
                started_at=att.started_at,
                expires_at=att.expires_at,
                submitted_at=att.submitted_at,
                score=None if hide_score else att.score,
                max_score=None if hide_score else att.max_score,
                percentage=None if hide_score else att.percentage,
                passed=None if hide_score else att.passed,
            )

    return AssessmentOut(
        id=assessment.id,
        course_id=assessment.course_id,
        course_code=assessment.course.code,
        course_title=assessment.course.title,
        title=assessment.title,
        description=assessment.description,
        duration_minutes=assessment.duration_minutes,
        total_marks=assessment.total_marks,
        passing_marks=assessment.passing_marks,
        status=assessment.status,
        results_released=assessment.results_released,
        due_at=assessment.due_at,
        question_count=int(q_count),
        mcq_count=int(mcq_count),
        coding_count=int(coding_count),
        attempt_count=int(attempt_count) if current_user.role != UserRole.STUDENT else 0,
        enrolled_count=enrolled_count,
        flags_count=flags_count,
        average_score_pct=average_score_pct,
        pass_rate_pct=pass_rate_pct,
        created_at=assessment.created_at,
        updated_at=assessment.updated_at,
        my_attempt=my_attempt_summary,
    )


@router.get("", response_model=list[AssessmentOut])
def list_assessments(
    course_id: int | None = None,
    status_filter: AssessmentStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[AssessmentOut]:
    stmt = (
        select(Assessment)
        .options(joinedload(Assessment.course))
        .order_by(Assessment.created_at.desc())
    )

    if course_id is not None:
        ensure_course_access(db, current_user, course_id)
        stmt = stmt.where(Assessment.course_id == course_id)
    elif current_user.role == UserRole.STUDENT:
        stmt = stmt.join(Enrollment, Enrollment.course_id == Assessment.course_id).where(
            Enrollment.student_id == current_user.id
        )
    elif current_user.role == UserRole.INSTRUCTOR:
        stmt = stmt.join(Course, Course.id == Assessment.course_id).where(
            Course.instructor_id == current_user.id
        )

    # Students only see published or closed assessments (never drafts)
    if current_user.role == UserRole.STUDENT:
        stmt = stmt.where(Assessment.status.in_([AssessmentStatus.PUBLISHED, AssessmentStatus.CLOSED]))
    elif status_filter is not None:
        stmt = stmt.where(Assessment.status == status_filter)

    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(or_(Assessment.title.ilike(q), Assessment.description.ilike(q)))

    assessments = db.scalars(stmt).unique().all()
    return [_serialize_assessment(db, a, current_user) for a in assessments]


@router.get("/{assessment_id}", response_model=AssessmentDetailOut)
def get_assessment(
    assessment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> AssessmentDetailOut:
    assessment = db.scalar(
        select(Assessment)
        .options(
            joinedload(Assessment.course),
            joinedload(Assessment.assessment_questions).joinedload(AssessmentQuestion.question),
            joinedload(Assessment.assessment_coding_problems)
            .joinedload(AssessmentCodingProblem.coding_problem)
            .joinedload(CodingProblem.test_cases),
        )
        .where(Assessment.id == assessment_id)
    )
    if not assessment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found")
    ensure_course_access(db, current_user, assessment.course_id)

    if current_user.role == UserRole.STUDENT and assessment.status == AssessmentStatus.DRAFT:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not available")

    base = _serialize_assessment(db, assessment, current_user)
    questions_out: list[AssessmentQuestionDetailOut] = []
    coding_out: list[AssessmentCodingDetailOut] = []
    # NEVER return question prompts/answer keys here to students! Students use /api/attempts endpoints.
    if current_user.role in {UserRole.INSTRUCTOR, UserRole.ADMIN}:
        for aq in assessment.assessment_questions:
            q = aq.question
            questions_out.append(
                AssessmentQuestionDetailOut(
                    question_id=q.id,
                    marks=aq.marks,
                    position=aq.position,
                    topic=q.topic,
                    difficulty=q.difficulty,
                    prompt=q.prompt,
                    option_a=q.option_a,
                    option_b=q.option_b,
                    option_c=q.option_c,
                    option_d=q.option_d,
                    correct_option=q.correct_option,
                    explanation=q.explanation,
                    status=q.status,
                )
            )
        for ac in assessment.assessment_coding_problems:
            cp = ac.coding_problem
            vis = sum(1 for tc in cp.test_cases if not tc.is_hidden)
            hid = sum(1 for tc in cp.test_cases if tc.is_hidden)
            coding_out.append(
                AssessmentCodingDetailOut(
                    coding_problem_id=cp.id,
                    marks=ac.marks,
                    position=ac.position,
                    title=cp.title,
                    topic=cp.topic,
                    difficulty=cp.difficulty,
                    function_name=cp.function_name,
                    visible_test_count=vis,
                    hidden_test_count=hid,
                    status=cp.status,
                )
            )
    return AssessmentDetailOut(**base.model_dump(), questions=questions_out, coding_problems=coding_out)


@router.post("", response_model=AssessmentDetailOut, status_code=status.HTTP_201_CREATED)
def create_assessment(
    payload: AssessmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> AssessmentDetailOut:
    ensure_course_manager(db, current_user, payload.course_id)
    assessment = Assessment(
        course_id=payload.course_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        duration_minutes=payload.duration_minutes,
        passing_marks=payload.passing_marks,
        status=AssessmentStatus.DRAFT,
        results_released=False,
        due_at=payload.due_at,
        created_by=current_user.id,
    )
    db.add(assessment)
    db.flush()

    total = 0.0
    if payload.questions:
        total += _sync_assessment_questions(db, assessment, payload.questions, require_approved=True)
    if payload.coding_problems:
        total += _sync_assessment_coding_problems(
            db, assessment, payload.coding_problems, require_approved=True
        )
    if payload.questions or payload.coding_problems:
        assessment.total_marks = round(total, 2)
        if assessment.passing_marks > assessment.total_marks:
            assessment.passing_marks = round(assessment.total_marks * 0.5, 2)

    db.commit()
    return get_assessment(assessment.id, db, current_user)


@router.patch("/{assessment_id}", response_model=AssessmentDetailOut)
def update_assessment(
    assessment_id: int,
    payload: AssessmentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> AssessmentDetailOut:
    assessment = db.scalar(
        select(Assessment)
        .options(joinedload(Assessment.assessment_questions).joinedload(AssessmentQuestion.question))
        .where(Assessment.id == assessment_id)
    )
    if not assessment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found")
    ensure_course_manager(db, current_user, assessment.course_id)

    if payload.title is not None:
        assessment.title = payload.title.strip()
    if payload.description is not None:
        assessment.description = payload.description.strip()
    if payload.duration_minutes is not None:
        assessment.duration_minutes = payload.duration_minutes
    if "due_at" in payload.model_fields_set:
        assessment.due_at = payload.due_at

    if payload.questions is not None:
        _sync_assessment_questions(db, assessment, payload.questions, require_approved=True)
    if payload.coding_problems is not None:
        _sync_assessment_coding_problems(
            db, assessment, payload.coding_problems, require_approved=True
        )
    if payload.questions is not None or payload.coding_problems is not None:
        db.flush()
        assessment.total_marks = _recompute_total_marks(db, assessment)

    if payload.passing_marks is not None:
        if assessment.total_marks > 0 and payload.passing_marks > assessment.total_marks:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Passing marks cannot exceed total marks",
            )
        assessment.passing_marks = payload.passing_marks

    if payload.status is not None:
        if payload.status == AssessmentStatus.PUBLISHED:
            db.flush()
            aqs = db.scalars(
                select(AssessmentQuestion)
                .options(joinedload(AssessmentQuestion.question))
                .where(AssessmentQuestion.assessment_id == assessment.id)
            ).all()
            acs = db.scalars(
                select(AssessmentCodingProblem)
                .options(joinedload(AssessmentCodingProblem.coding_problem))
                .where(AssessmentCodingProblem.assessment_id == assessment.id)
            ).all()
            if not aqs and not acs:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Cannot publish an assessment with zero questions and zero coding problems",
                )
            unapproved = [aq.question_id for aq in aqs if aq.question.status != QuestionStatus.APPROVED]
            if unapproved:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Only approved questions can be published. Unapproved IDs: {unapproved}",
                )
            unapproved_code = [
                ac.coding_problem_id
                for ac in acs
                if ac.coding_problem.status != QuestionStatus.APPROVED
            ]
            if unapproved_code:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Only approved coding problems can be published. Unapproved IDs: {unapproved_code}",
                )
        assessment.status = payload.status

    if payload.results_released is not None:
        assessment.results_released = payload.results_released

    db.commit()
    return get_assessment(assessment_id, db, current_user)


@router.delete("/{assessment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_assessment(
    assessment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> None:
    assessment = db.get(Assessment, assessment_id)
    if not assessment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assessment not found")
    ensure_course_manager(db, current_user, assessment.course_id)
    db.delete(assessment)
    db.commit()
