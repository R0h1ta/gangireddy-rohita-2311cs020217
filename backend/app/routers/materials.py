from __future__ import annotations

import logging
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import FileResponse, Response
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.dependencies import ensure_course_access, ensure_course_manager, get_current_user, require_roles
from app.models import Course, DifficultyLevel, Material, Question, QuestionSource, QuestionStatus, User, UserRole
from app.schemas import MaterialOut
from app.services.ai_service import AIServiceError, generate_mcqs
from app.services.file_parser import save_and_extract_material
from app.services.pdf_service import build_material_pdf

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/materials", tags=["Learning Materials"])


def _to_out(m: Material) -> MaterialOut:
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


@router.get("", response_model=list[MaterialOut])
def list_materials(
    course_id: int | None = None,
    topic: str | None = None,
    search: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[MaterialOut]:
    stmt = select(Material).order_by(Material.created_at.desc())

    if course_id is not None:
        ensure_course_access(db, current_user, course_id)
        stmt = stmt.where(Material.course_id == course_id)
    else:
        from app.models import Course, Enrollment

        if current_user.role == UserRole.STUDENT:
            stmt = stmt.join(Enrollment, Enrollment.course_id == Material.course_id).where(
                Enrollment.student_id == current_user.id
            )
        elif current_user.role == UserRole.INSTRUCTOR:
            stmt = stmt.join(Course, Course.id == Material.course_id).where(
                Course.instructor_id == current_user.id
            )

    if topic and topic.strip():
        stmt = stmt.where(Material.topic.ilike(f"%{topic.strip()}%"))
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(or_(Material.title.ilike(q), Material.topic.ilike(q), Material.file_name.ilike(q)))

    return [_to_out(m) for m in db.scalars(stmt).all()]


@router.post("/upload", response_model=MaterialOut, status_code=status.HTTP_201_CREATED)
async def upload_material(
    course_id: int = Form(...),
    title: str = Form(...),
    topic: str = Form(...),
    description: str = Form(""),
    auto_generate_mcqs: bool = Form(True),
    difficulty: DifficultyLevel = Form(DifficultyLevel.MEDIUM),
    mcq_count: int = Form(4),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> MaterialOut:
    """Uploads a learning material (PDF/DOCX/TXT/MD), extracts text, and automatically generates
    draft AI MCQs (status=pending_review) for instructor approval.
    """
    course = ensure_course_manager(db, current_user, course_id)
    original_name, file_type, storage_path, extracted_text = await save_and_extract_material(file)

    material = Material(
        course_id=course.id,
        title=title.strip(),
        topic=topic.strip(),
        description=description.strip(),
        file_name=original_name,
        file_type=file_type,
        storage_path=storage_path,
        extracted_text=extracted_text,
        uploaded_by=current_user.id,
        ai_generation_status="pending",
    )
    db.add(material)
    db.commit()
    db.refresh(material)

    # Automatically generate draft AI MCQs on upload if requested
    if auto_generate_mcqs:
        settings = get_settings()
        if not settings.ai_configured:
            material.ai_generation_status = "skipped_unconfigured"
            material.ai_generation_error = (
                "NVIDIA_API_KEY is not configured; upload succeeded without automatic MCQ generation."
            )
        elif len(extracted_text.strip()) < 30:
            material.ai_generation_status = "skipped_no_text"
            material.ai_generation_error = "Insufficient text extracted from file to generate MCQs."
        else:
            try:
                generated = generate_mcqs(
                    course_title=course.title,
                    topic=material.topic,
                    difficulty=difficulty.value,
                    count=max(1, min(mcq_count, 10)),
                    material_text=extracted_text,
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
                            status=QuestionStatus.PENDING_REVIEW,  # MUST be reviewed before publishing
                            created_by=current_user.id,
                        )
                    )
                material.ai_generation_status = "completed"
                material.ai_questions_generated = len(generated)
                material.ai_generation_error = None
            except AIServiceError as exc:
                logger.warning("Auto AI generation failed for material %s: %s", material.id, exc)
                material.ai_generation_status = "failed"
                material.ai_generation_error = str(exc)
    else:
        material.ai_generation_status = "skipped"

    db.commit()
    db.refresh(material)
    return _to_out(material)


@router.get("/{material_id}/download")
def download_material(
    material_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    material = db.get(Material, material_id)
    if not material:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Material not found")
    ensure_course_access(db, current_user, material.course_id)

    # If the instructor uploaded a real binary PDF or DOCX file that exists on disk, serve it directly
    if (
        material.storage_path
        and Path(material.storage_path).exists()
        and (material.file_type or "").lower() in {"pdf", "docx", "doc"}
    ):
        return FileResponse(path=material.storage_path, filename=material.file_name)

    # For AI-generated notes, Markdown/TXT notes, or seeded demo materials: generate a styled PDF handout!
    course = db.get(Course, material.course_id)
    stem = Path(material.file_name or "study_notes").stem or "study_notes"
    pdf_filename = f"{stem}.pdf"
    pdf_bytes = build_material_pdf(
        title=material.title,
        topic=material.topic,
        course_code=course.code if course else "COURSE",
        course_title=course.title if course else "LearnLens",
        description=material.description or "",
        markdown_content=material.extracted_text or material.description or material.title,
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{pdf_filename}"'},
    )


@router.get("/{material_id}/content")
def get_material_content(
    material_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> dict:
    material = db.get(Material, material_id)
    if not material:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Material not found")
    ensure_course_access(db, current_user, material.course_id)
    return {
        "id": material.id,
        "title": material.title,
        "topic": material.topic,
        "description": material.description,
        "file_name": material.file_name,
        "extracted_text": material.extracted_text,
    }


@router.delete("/{material_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_material(
    material_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> None:
    material = db.get(Material, material_id)
    if not material:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Material not found")
    ensure_course_manager(db, current_user, material.course_id)
    if material.storage_path and Path(material.storage_path).exists():
        try:
            Path(material.storage_path).unlink()
        except OSError:
            pass
    db.delete(material)
    db.commit()
