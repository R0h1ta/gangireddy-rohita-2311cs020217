from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import ensure_course_manager, require_roles
from app.models import (
    Course,
    DifficultyLevel,
    Material,
    Question,
    QuestionSource,
    QuestionStatus,
    User,
    UserRole,
)
from app.schemas import (
    AIGenerateQuestionsRequest,
    QuestionBulkStatusUpdate,
    QuestionCreate,
    QuestionOut,
    QuestionUpdate,
)
from app.services.ai_service import AIServiceError, generate_explanation, generate_mcqs

router = APIRouter(prefix="/api/questions", tags=["Question Bank & AI Generation"])


@router.get("", response_model=list[QuestionOut])
def list_questions(
    course_id: int | None = None,
    topic: str | None = None,
    difficulty: DifficultyLevel | None = None,
    status_filter: QuestionStatus | None = Query(default=None, alias="status"),
    source: QuestionSource | None = None,
    search: str | None = Query(default=None, max_length=160),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> list[QuestionOut]:
    """STRICTLY restricted to instructors and admins so answer keys are never exposed to students."""
    stmt = select(Question).order_by(Question.created_at.desc())

    if course_id is not None:
        ensure_course_manager(db, current_user, course_id)
        stmt = stmt.where(Question.course_id == course_id)
    elif current_user.role == UserRole.INSTRUCTOR:
        stmt = stmt.join(Course, Course.id == Question.course_id).where(
            Course.instructor_id == current_user.id
        )

    if topic and topic.strip():
        stmt = stmt.where(Question.topic.ilike(f"%{topic.strip()}%"))
    if difficulty is not None:
        stmt = stmt.where(Question.difficulty == difficulty)
    if status_filter is not None:
        stmt = stmt.where(Question.status == status_filter)
    if source is not None:
        stmt = stmt.where(Question.source == source)
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(or_(Question.prompt.ilike(q), Question.topic.ilike(q)))

    return [QuestionOut.model_validate(q) for q in db.scalars(stmt).all()]


@router.post("", response_model=QuestionOut, status_code=status.HTTP_201_CREATED)
def create_question(
    payload: QuestionCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> QuestionOut:
    ensure_course_manager(db, current_user, payload.course_id)
    if payload.material_id is not None:
        mat = db.get(Material, payload.material_id)
        if not mat or mat.course_id != payload.course_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Material not found in this course",
            )
    now = datetime.now(timezone.utc)
    q = Question(
        course_id=payload.course_id,
        material_id=payload.material_id,
        topic=payload.topic.strip(),
        difficulty=payload.difficulty,
        prompt=payload.prompt.strip(),
        option_a=payload.option_a.strip(),
        option_b=payload.option_b.strip(),
        option_c=payload.option_c.strip(),
        option_d=payload.option_d.strip(),
        correct_option=payload.correct_option,
        explanation=payload.explanation.strip(),
        source=QuestionSource.MANUAL,
        status=QuestionStatus.APPROVED if payload.auto_approve else QuestionStatus.PENDING_REVIEW,
        created_by=current_user.id,
        reviewed_by=current_user.id if payload.auto_approve else None,
        reviewed_at=now if payload.auto_approve else None,
    )
    db.add(q)
    db.commit()
    db.refresh(q)
    return QuestionOut.model_validate(q)


@router.post("/generate", response_model=list[QuestionOut], status_code=status.HTTP_201_CREATED)
def generate_ai_questions(
    payload: AIGenerateQuestionsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> list[QuestionOut]:
    """Generates MCQs via NVIDIA Nemotron API from topic/difficulty and/or uploaded material.
    All generated questions enter the queue as PENDING_REVIEW and require instructor approval.
    """
    course = ensure_course_manager(db, current_user, payload.course_id)
    material_text = None
    if payload.material_id is not None:
        material = db.get(Material, payload.material_id)
        if not material or material.course_id != course.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Material not found in this course",
            )
        material_text = material.extracted_text

    try:
        items = generate_mcqs(
            course_title=course.title,
            topic=payload.topic.strip(),
            difficulty=payload.difficulty.value,
            count=payload.count,
            material_text=material_text,
        )
    except AIServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))

    created: list[Question] = []
    for item in items:
        q = Question(
            course_id=course.id,
            material_id=payload.material_id,
            topic=item["topic"],
            difficulty=DifficultyLevel(item["difficulty"]),
            prompt=item["prompt"],
            option_a=item["option_a"],
            option_b=item["option_b"],
            option_c=item["option_c"],
            option_d=item["option_d"],
            correct_option=item["correct_option"],
            explanation=item["explanation"],
            source=QuestionSource.AI,
            status=QuestionStatus.PENDING_REVIEW,
            created_by=current_user.id,
        )
        db.add(q)
        created.append(q)

    db.commit()
    for q in created:
        db.refresh(q)
    return [QuestionOut.model_validate(q) for q in created]


@router.post("/bulk-status", response_model=list[QuestionOut])
def bulk_update_status(
    payload: QuestionBulkStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> list[QuestionOut]:
    questions = db.scalars(select(Question).where(Question.id.in_(payload.question_ids))).all()
    if not questions:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No matching questions found")
    now = datetime.now(timezone.utc)
    for q in questions:
        ensure_course_manager(db, current_user, q.course_id)
        q.status = payload.status
        q.reviewed_by = current_user.id
        q.reviewed_at = now
    db.commit()
    for q in questions:
        db.refresh(q)
    return [QuestionOut.model_validate(q) for q in questions]


@router.patch("/{question_id}", response_model=QuestionOut)
def update_question(
    question_id: int,
    payload: QuestionUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> QuestionOut:
    q = db.get(Question, question_id)
    if not q:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found")
    ensure_course_manager(db, current_user, q.course_id)

    for field in ("topic", "difficulty", "prompt", "option_a", "option_b", "option_c", "option_d", "correct_option", "explanation"):
        val = getattr(payload, field)
        if val is not None:
            setattr(q, field, val.strip() if isinstance(val, str) else val)

    if payload.status is not None:
        q.status = payload.status
        q.reviewed_by = current_user.id
        q.reviewed_at = datetime.now(timezone.utc)

    db.commit()
    db.refresh(q)
    return QuestionOut.model_validate(q)


@router.post("/{question_id}/explanation", response_model=QuestionOut)
def regenerate_question_explanation(
    question_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> QuestionOut:
    q = db.get(Question, question_id)
    if not q:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found")
    ensure_course_manager(db, current_user, q.course_id)
    try:
        explanation = generate_explanation(
            prompt=q.prompt,
            options={"A": q.option_a, "B": q.option_b, "C": q.option_c, "D": q.option_d},
            correct_option=q.correct_option,
            topic=q.topic,
        )
    except AIServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))
    q.explanation = explanation
    db.commit()
    db.refresh(q)
    return QuestionOut.model_validate(q)


@router.delete("/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(
    question_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> None:
    q = db.get(Question, question_id)
    if not q:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Question not found")
    ensure_course_manager(db, current_user, q.course_id)
    db.delete(q)
    db.commit()
