from __future__ import annotations

import json
import logging
import re

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.dependencies import ensure_course_access, ensure_course_manager, require_roles
from app.models import (
    Assessment,
    AssessmentAttempt,
    AssistantChatMessage,
    AssistantThread,
    AttemptStatus,
    Course,
    DifficultyLevel,
    Enrollment,
    Material,
    Question,
    QuestionSource,
    QuestionStatus,
    Recommendation,
    User,
    UserRole,
    utcnow,
)
from app.schemas import (
    AINotesGenerateOut,
    AINotesGenerateRequest,
    AINotesPublishRequest,
    MaterialOut,
    StudentAssistantChatOut,
    StudentAssistantChatRequest,
    StudentAssistantMessageOut,
    StudentAssistantThreadDetailOut,
    StudentAssistantThreadSummary,
)
from app.services.ai_service import (
    AIServiceError,
    chat_study_assistant,
    generate_mcqs,
    generate_study_notes,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/assistant", tags=["AI Assistants"])


def _slug_filename(title: str) -> str:
    slug = re.sub(r"[^a-zA-Z0-9]+", "_", title.strip().lower()).strip("_")[:60] or "study_notes"
    return f"{slug}.md"


def _material_to_out(m: Material) -> MaterialOut:
    return MaterialOut(
        id=m.id,
        course_id=m.course_id,
        title=m.title,
        topic=m.topic,
        description=m.description,
        file_name=m.file_name,
        file_type=m.file_type,
        has_text=bool(m.extracted_text and m.extracted_text.strip()),
        uploaded_by=m.uploaded_by,
        ai_generation_status=m.ai_generation_status,
        ai_generation_error=m.ai_generation_error,
        ai_questions_generated=m.ai_questions_generated,
        created_at=m.created_at,
    )


@router.post("/teacher/generate-notes", response_model=AINotesGenerateOut)
def teacher_generate_notes(
    payload: AINotesGenerateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> AINotesGenerateOut:
    """Drafts or refines structured study notes for a course topic/chapter via NVIDIA AI."""
    course = ensure_course_manager(db, current_user, payload.course_id)
    if not payload.existing_draft and not payload.instructions.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please describe what you want included in the notes.",
        )
    if payload.existing_draft and not (payload.refine_instruction or "").strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter what you want the AI to change or add.",
        )

    try:
        md = generate_study_notes(
            course_title=course.title,
            topic=payload.topic.strip(),
            title=payload.title.strip(),
            instructions=payload.instructions.strip(),
            level=payload.level,
            existing_draft=payload.existing_draft,
            refine_instruction=payload.refine_instruction,
        )
    except AIServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))

    return AINotesGenerateOut(
        title=payload.title.strip(),
        topic=payload.topic.strip(),
        content_markdown=md,
    )


@router.post("/teacher/publish-notes", response_model=MaterialOut, status_code=status.HTTP_201_CREATED)
def teacher_publish_notes(
    payload: AINotesPublishRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> MaterialOut:
    """Saves AI-drafted (and instructor-reviewed) notes into `materials` so students can read/download
    them immediately, and optionally auto-generates pending_review MCQs from those notes.
    """
    course = ensure_course_manager(db, current_user, payload.course_id)
    file_name = _slug_filename(payload.title)

    material = Material(
        course_id=course.id,
        title=payload.title.strip(),
        topic=payload.topic.strip(),
        description=(payload.description.strip() or f"AI-assisted study notes for {payload.topic.strip()}."),
        file_name=file_name,
        file_type="md",
        storage_path=None,  # Served directly from extracted_text in PostgreSQL (persists across Render deploys!)
        extracted_text=payload.content_markdown.strip(),
        uploaded_by=current_user.id,
        ai_generation_status="pending",
    )
    db.add(material)
    db.commit()
    db.refresh(material)

    if payload.auto_generate_mcqs:
        settings = get_settings()
        if not settings.ai_configured:
            material.ai_generation_status = "skipped_unconfigured"
            material.ai_generation_error = "NVIDIA_API_KEY not configured."
        else:
            try:
                generated = generate_mcqs(
                    course_title=course.title,
                    topic=material.topic,
                    difficulty=payload.difficulty.value,
                    count=payload.mcq_count,
                    material_text=material.extracted_text,
                )
                for item in generated:
                    db.add(
                        Question(
                            course_id=course.id,
                            material_id=material.id,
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
                    )
                material.ai_generation_status = "completed"
                material.ai_questions_generated = len(generated)
                material.ai_generation_error = None
            except AIServiceError as exc:
                logger.warning("Auto MCQ generation from AI notes failed: %s", exc)
                material.ai_generation_status = "failed"
                material.ai_generation_error = str(exc)
    else:
        material.ai_generation_status = "skipped"

    db.commit()
    db.refresh(material)
    return _material_to_out(material)


def _make_thread_title(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", (text or "").strip())
    if not cleaned:
        return "Study Chat"
    return cleaned[:64] + ("…" if len(cleaned) > 64 else "")


def _safe_json_list(raw: str | None) -> list[str]:
    if not raw:
        return []
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(x) for x in parsed]
    except json.JSONDecodeError:
        pass
    return []


@router.get("/student/threads", response_model=list[StudentAssistantThreadSummary])
def list_student_threads(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> list[StudentAssistantThreadSummary]:
    """Lists all saved AI Study Assistant chats for the logged-in student."""
    threads = db.scalars(
        select(AssistantThread)
        .where(AssistantThread.student_id == current_user.id)
        .order_by(AssistantThread.updated_at.desc(), AssistantThread.id.desc())
        .limit(50)
    ).all()

    if not threads:
        return []

    course_ids = {t.course_id for t in threads if t.course_id is not None}
    mat_ids = {t.material_id for t in threads if t.material_id is not None}
    courses = (
        {c.id: c for c in db.scalars(select(Course).where(Course.id.in_(course_ids))).all()}
        if course_ids
        else {}
    )
    materials = (
        {m.id: m for m in db.scalars(select(Material).where(Material.id.in_(mat_ids))).all()}
        if mat_ids
        else {}
    )

    out: list[StudentAssistantThreadSummary] = []
    for t in threads:
        msg_count = int(
            db.scalar(
                select(func.count(AssistantChatMessage.id)).where(
                    AssistantChatMessage.thread_id == t.id
                )
            )
            or 0
        )
        last_msg = db.scalar(
            select(AssistantChatMessage)
            .where(AssistantChatMessage.thread_id == t.id)
            .order_by(AssistantChatMessage.id.desc())
            .limit(1)
        )
        preview_text = re.sub(r"\s+", " ", (last_msg.content if last_msg else "")).strip()
        if len(preview_text) > 85:
            preview_text = preview_text[:85] + "…"
        c = courses.get(t.course_id) if t.course_id else None
        m = materials.get(t.material_id) if t.material_id else None
        out.append(
            StudentAssistantThreadSummary(
                id=t.id,
                title=t.title,
                course_id=t.course_id,
                course_code=c.code if c else None,
                material_id=t.material_id,
                material_title=m.title if m else None,
                message_count=msg_count,
                preview=preview_text,
                updated_at=t.updated_at,
            )
        )
    return out


@router.get("/student/threads/{thread_id}", response_model=StudentAssistantThreadDetailOut)
def get_student_thread(
    thread_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> StudentAssistantThreadDetailOut:
    thread = db.get(AssistantThread, thread_id)
    if not thread or thread.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found")
    msgs = db.scalars(
        select(AssistantChatMessage)
        .where(AssistantChatMessage.thread_id == thread.id)
        .order_by(AssistantChatMessage.id.asc())
    ).all()
    return StudentAssistantThreadDetailOut(
        id=thread.id,
        title=thread.title,
        course_id=thread.course_id,
        material_id=thread.material_id,
        created_at=thread.created_at,
        updated_at=thread.updated_at,
        messages=[
            StudentAssistantMessageOut(
                id=m.id,
                role="assistant" if m.role == "assistant" else "user",
                content=m.content,
                grounded_sources=_safe_json_list(m.grounded_sources_json),
                weak_topics_referenced=_safe_json_list(m.weak_topics_json),
                created_at=m.created_at,
            )
            for m in msgs
        ],
    )


@router.delete("/student/threads/{thread_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_student_thread(
    thread_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> None:
    thread = db.get(AssistantThread, thread_id)
    if not thread or thread.student_id != current_user.id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found")
    db.delete(thread)
    db.commit()


@router.post("/student/chat", response_model=StudentAssistantChatOut)
def student_assistant_chat(
    payload: StudentAssistantChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> StudentAssistantChatOut:
    """Course-grounded AI Study Assistant for students with persistent chat history.
    Exam Integrity Guard: Blocked (403) while student has an active in-progress timed assessment!
    """
    active_attempt = db.scalar(
        select(AssessmentAttempt.id)
        .where(
            AssessmentAttempt.student_id == current_user.id,
            AssessmentAttempt.status == AttemptStatus.IN_PROGRESS,
        )
        .limit(1)
    )
    if active_attempt:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="The AI Study Assistant is disabled while you have an active timed assessment in progress.",
        )

    thread: AssistantThread | None = None
    history_for_ai: list[dict[str, str]] = []
    latest_user_prompt = (payload.message or "").strip()

    if payload.thread_id is not None:
        thread = db.get(AssistantThread, payload.thread_id)
        if not thread or thread.student_id != current_user.id:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found")
        if not latest_user_prompt and payload.messages:
            for item in reversed(payload.messages):
                if item.role == "user" and item.content.strip():
                    latest_user_prompt = item.content.strip()
                    break
        if not latest_user_prompt:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please enter a message to send.",
            )
        prior_msgs = db.scalars(
            select(AssistantChatMessage)
            .where(AssistantChatMessage.thread_id == thread.id)
            .order_by(AssistantChatMessage.id.asc())
        ).all()
        history_for_ai = [{"role": m.role, "content": m.content} for m in prior_msgs]
        history_for_ai.append({"role": "user", "content": latest_user_prompt})
    else:
        if payload.messages:
            history_for_ai = [m.model_dump() for m in payload.messages]
            if not latest_user_prompt:
                for item in reversed(payload.messages):
                    if item.role == "user" and item.content.strip():
                        latest_user_prompt = item.content.strip()
                        break
        elif latest_user_prompt:
            history_for_ai = [{"role": "user", "content": latest_user_prompt}]
        if not latest_user_prompt:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please enter a message to send.",
            )

    effective_course_id = payload.course_id
    effective_material_id = payload.material_id
    grounded_sources: list[str] = []
    context_parts: list[str] = []

    if effective_material_id is not None:
        mat = db.get(Material, effective_material_id)
        if not mat:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Material not found")
        ensure_course_access(db, current_user, mat.course_id)
        effective_course_id = mat.course_id
        grounded_sources.append(f"{mat.title} ({mat.topic})")
        if mat.extracted_text:
            context_parts.append(f"### {mat.title} ({mat.topic})\n{mat.extracted_text[:5500]}")
    elif effective_course_id is not None:
        course = ensure_course_access(db, current_user, effective_course_id)
        mats = db.scalars(
            select(Material)
            .where(Material.course_id == course.id)
            .order_by(Material.created_at.desc())
            .limit(4)
        ).all()
        for m in mats:
            grounded_sources.append(f"{m.title} ({m.topic})")
            if m.extracted_text:
                context_parts.append(f"### {m.title} ({m.topic})\n{m.extracted_text[:1600]}")
    else:
        enrolled_ids = list(
            db.scalars(select(Enrollment.course_id).where(Enrollment.student_id == current_user.id)).all()
        )
        if enrolled_ids:
            mats = db.scalars(
                select(Material)
                .where(Material.course_id.in_(enrolled_ids))
                .order_by(Material.created_at.desc())
                .limit(3)
            ).all()
            for m in mats:
                grounded_sources.append(f"{m.title} ({m.topic})")
                if m.extracted_text:
                    context_parts.append(f"### {m.title} ({m.topic})\n{m.extracted_text[:1400]}")

    # Pull student's visible, deduplicated weak (<50%) topics (never leaks unreleased assessment scores!)
    from app.services.analytics_service import get_visible_student_recommendations

    visible_recs = get_visible_student_recommendations(db, current_user.id, include_dismissed=False)
    if effective_course_id is not None:
        visible_recs = [r for r in visible_recs if r.course_id == effective_course_id]
    weak_topics = list(dict.fromkeys(r.topic for r in visible_recs))[:8]

    try:
        reply = chat_study_assistant(
            student_name=current_user.full_name,
            messages=history_for_ai,
            course_context="\n\n".join(context_parts),
            weak_topics=weak_topics,
        )
    except AIServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))

    now = utcnow()
    if thread is None:
        thread = AssistantThread(
            student_id=current_user.id,
            course_id=effective_course_id,
            material_id=effective_material_id,
            title=_make_thread_title(latest_user_prompt),
            created_at=now,
            updated_at=now,
        )
        db.add(thread)
        db.flush()
    else:
        thread.course_id = effective_course_id
        thread.material_id = effective_material_id
        thread.updated_at = now

    user_msg = AssistantChatMessage(
        thread_id=thread.id,
        role="user",
        content=latest_user_prompt,
        grounded_sources_json="[]",
        weak_topics_json="[]",
        created_at=now,
    )
    ai_msg = AssistantChatMessage(
        thread_id=thread.id,
        role="assistant",
        content=reply,
        grounded_sources_json=json.dumps(grounded_sources),
        weak_topics_json=json.dumps(weak_topics),
        created_at=now,
    )
    db.add(user_msg)
    db.add(ai_msg)
    db.commit()

    return StudentAssistantChatOut(
        thread_id=thread.id,
        thread_title=thread.title,
        reply=reply,
        grounded_sources=grounded_sources,
        weak_topics_referenced=weak_topics,
        created_at=now,
    )
