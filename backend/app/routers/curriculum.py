from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import ensure_course_access, ensure_course_manager, get_current_user, require_roles
from app.models import (
    CodingProblem,
    Course,
    CourseChapter,
    CourseLesson,
    CourseModule,
    LessonProgress,
    Material,
    QuestionStatus,
    User,
    UserRole,
    utcnow,
)
from app.schemas import (
    ChapterCreate,
    ChapterOut,
    ChapterUpdate,
    CourseCurriculumOut,
    LessonCreate,
    LessonOut,
    LessonProgressToggle,
    LessonUpdate,
    ModuleCreate,
    ModuleOut,
    ModuleUpdate,
)

router = APIRouter(prefix="/api/curriculum", tags=["Course Curriculum"])


def _safe_lesson_type(raw: str) -> str:
    return raw if raw in {"note", "video", "link", "practice"} else "note"


def _build_curriculum(db: Session, course: Course, user: User) -> CourseCurriculumOut:
    chapters = (
        db.scalars(
            select(CourseChapter)
            .where(CourseChapter.course_id == course.id)
            .options(
                joinedload(CourseChapter.modules)
                .joinedload(CourseModule.lessons)
                .joinedload(CourseLesson.material),
                joinedload(CourseChapter.modules)
                .joinedload(CourseModule.lessons)
                .joinedload(CourseLesson.coding_problem),
            )
            .order_by(CourseChapter.position.asc(), CourseChapter.id.asc())
        )
        .unique()
        .all()
    )

    all_lesson_ids = [
        lesson.id
        for ch in chapters
        for mod in ch.modules
        for lesson in mod.lessons
    ]
    completed_ids: set[int] = set()
    if all_lesson_ids and user.role == UserRole.STUDENT:
        completed_ids = set(
            db.scalars(
                select(LessonProgress.lesson_id).where(
                    LessonProgress.student_id == user.id,
                    LessonProgress.lesson_id.in_(all_lesson_ids),
                    LessonProgress.completed.is_(True),
                )
            ).all()
        )

    chapters_out: list[ChapterOut] = []
    total_lessons = 0
    total_completed = 0

    for ch in chapters:
        modules_out: list[ModuleOut] = []
        ch_total = 0
        ch_done = 0
        for mod in sorted(ch.modules, key=lambda m: (m.position, m.id)):
            lessons_out: list[LessonOut] = []
            m_total = 0
            m_done = 0
            for les in sorted(mod.lessons, key=lambda l: (l.position, l.id)):
                is_done = les.id in completed_ids
                m_total += 1
                if is_done:
                    m_done += 1
                content = les.content_markdown
                if not content and les.material is not None:
                    content = les.material.extracted_text or ""
                lessons_out.append(
                    LessonOut(
                        id=les.id,
                        module_id=les.module_id,
                        title=les.title,
                        lesson_type=_safe_lesson_type(les.lesson_type),  # type: ignore[arg-type]
                        content_markdown=content,
                        resource_url=les.resource_url,
                        material_id=les.material_id,
                        material_title=les.material.title if les.material else None,
                        material_file_name=les.material.file_name if les.material else None,
                        material_topic=les.material.topic if les.material else None,
                        coding_problem_id=les.coding_problem_id,
                        coding_problem_title=les.coding_problem.title if les.coding_problem else None,
                        position=les.position,
                        completed=is_done,
                    )
                )
            ch_total += m_total
            ch_done += m_done
            modules_out.append(
                ModuleOut(
                    id=mod.id,
                    chapter_id=mod.chapter_id,
                    title=mod.title,
                    position=mod.position,
                    completed_count=m_done,
                    total_count=m_total,
                    progress_pct=round((m_done / m_total) * 100.0, 1) if m_total else 0.0,
                    lessons=lessons_out,
                )
            )
        total_lessons += ch_total
        total_completed += ch_done
        chapters_out.append(
            ChapterOut(
                id=ch.id,
                course_id=ch.course_id,
                title=ch.title,
                description=ch.description,
                position=ch.position,
                completed_count=ch_done,
                total_count=ch_total,
                progress_pct=round((ch_done / ch_total) * 100.0, 1) if ch_total else 0.0,
                modules=modules_out,
            )
        )

    instructor = db.get(User, course.instructor_id) if course.instructor_id else None
    return CourseCurriculumOut(
        course_id=course.id,
        course_code=course.code,
        course_title=course.title,
        course_description=course.description,
        instructor_name=instructor.full_name if instructor else None,
        chapters_count=len(chapters_out),
        lessons_count=total_lessons,
        completed_count=total_completed,
        progress_pct=round((total_completed / total_lessons) * 100.0, 1) if total_lessons else 0.0,
        chapters=chapters_out,
    )


@router.get("/courses/{course_id}", response_model=CourseCurriculumOut)
def get_course_curriculum(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CourseCurriculumOut:
    course = ensure_course_access(db, current_user, course_id)
    return _build_curriculum(db, course, current_user)


@router.post("/courses/{course_id}/chapters", response_model=ChapterOut, status_code=status.HTTP_201_CREATED)
def create_chapter(
    course_id: int,
    payload: ChapterCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> ChapterOut:
    ensure_course_manager(db, current_user, course_id)
    next_pos = payload.position
    if next_pos is None:
        max_pos = db.scalar(
            select(func.coalesce(func.max(CourseChapter.position), 0)).where(
                CourseChapter.course_id == course_id
            )
        )
        next_pos = int(max_pos or 0) + 1
    ch = CourseChapter(
        course_id=course_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        position=next_pos,
    )
    db.add(ch)
    db.commit()
    db.refresh(ch)
    return ChapterOut(
        id=ch.id,
        course_id=ch.course_id,
        title=ch.title,
        description=ch.description,
        position=ch.position,
    )


@router.patch("/chapters/{chapter_id}", response_model=ChapterOut)
def update_chapter(
    chapter_id: int,
    payload: ChapterUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> ChapterOut:
    ch = db.get(CourseChapter, chapter_id)
    if not ch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chapter not found")
    ensure_course_manager(db, current_user, ch.course_id)
    fields = payload.model_fields_set
    if "title" in fields and payload.title is not None:
        ch.title = payload.title.strip()
    if "description" in fields and payload.description is not None:
        ch.description = payload.description.strip()
    if "position" in fields and payload.position is not None:
        ch.position = payload.position
    db.commit()
    db.refresh(ch)
    return ChapterOut(
        id=ch.id,
        course_id=ch.course_id,
        title=ch.title,
        description=ch.description,
        position=ch.position,
    )


@router.delete("/chapters/{chapter_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_chapter(
    chapter_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> None:
    ch = db.get(CourseChapter, chapter_id)
    if not ch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chapter not found")
    ensure_course_manager(db, current_user, ch.course_id)
    db.delete(ch)
    db.commit()


@router.post("/chapters/{chapter_id}/modules", response_model=ModuleOut, status_code=status.HTTP_201_CREATED)
def create_module(
    chapter_id: int,
    payload: ModuleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> ModuleOut:
    ch = db.get(CourseChapter, chapter_id)
    if not ch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chapter not found")
    ensure_course_manager(db, current_user, ch.course_id)
    next_pos = payload.position
    if next_pos is None:
        max_pos = db.scalar(
            select(func.coalesce(func.max(CourseModule.position), 0)).where(
                CourseModule.chapter_id == chapter_id
            )
        )
        next_pos = int(max_pos or 0) + 1
    mod = CourseModule(chapter_id=chapter_id, title=payload.title.strip(), position=next_pos)
    db.add(mod)
    db.commit()
    db.refresh(mod)
    return ModuleOut(id=mod.id, chapter_id=mod.chapter_id, title=mod.title, position=mod.position)


@router.patch("/modules/{module_id}", response_model=ModuleOut)
def update_module(
    module_id: int,
    payload: ModuleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> ModuleOut:
    mod = db.get(CourseModule, module_id)
    if not mod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")
    ch = db.get(CourseChapter, mod.chapter_id)
    if not ch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chapter not found")
    ensure_course_manager(db, current_user, ch.course_id)
    if payload.title is not None:
        mod.title = payload.title.strip()
    if payload.position is not None:
        mod.position = payload.position
    db.commit()
    db.refresh(mod)
    return ModuleOut(id=mod.id, chapter_id=mod.chapter_id, title=mod.title, position=mod.position)


@router.delete("/modules/{module_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_module(
    module_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> None:
    mod = db.get(CourseModule, module_id)
    if not mod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")
    ch = db.get(CourseChapter, mod.chapter_id)
    if not ch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chapter not found")
    ensure_course_manager(db, current_user, ch.course_id)
    db.delete(mod)
    db.commit()


@router.post("/modules/{module_id}/lessons", response_model=LessonOut, status_code=status.HTTP_201_CREATED)
def create_lesson(
    module_id: int,
    payload: LessonCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> LessonOut:
    mod = db.get(CourseModule, module_id)
    if not mod:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Module not found")
    ch = db.get(CourseChapter, mod.chapter_id)
    if not ch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chapter not found")
    ensure_course_manager(db, current_user, ch.course_id)

    mat = None
    if payload.material_id is not None:
        mat = db.get(Material, payload.material_id)
        if not mat or mat.course_id != ch.course_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Material does not belong to this course")

    cp = None
    if payload.coding_problem_id is not None:
        cp = db.get(CodingProblem, payload.coding_problem_id)
        if not cp or cp.course_id != ch.course_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Coding problem does not belong to this course")

    next_pos = payload.position
    if next_pos is None:
        max_pos = db.scalar(
            select(func.coalesce(func.max(CourseLesson.position), 0)).where(
                CourseLesson.module_id == module_id
            )
        )
        next_pos = int(max_pos or 0) + 1

    les = CourseLesson(
        module_id=module_id,
        title=payload.title.strip(),
        lesson_type=payload.lesson_type,
        content_markdown=payload.content_markdown.strip(),
        resource_url=(payload.resource_url or "").strip() or None,
        material_id=payload.material_id,
        coding_problem_id=payload.coding_problem_id,
        position=next_pos,
    )
    db.add(les)
    db.commit()
    db.refresh(les)
    return LessonOut(
        id=les.id,
        module_id=les.module_id,
        title=les.title,
        lesson_type=_safe_lesson_type(les.lesson_type),  # type: ignore[arg-type]
        content_markdown=les.content_markdown or (mat.extracted_text if mat else ""),
        resource_url=les.resource_url,
        material_id=les.material_id,
        material_title=mat.title if mat else None,
        material_file_name=mat.file_name if mat else None,
        material_topic=mat.topic if mat else None,
        coding_problem_id=les.coding_problem_id,
        coding_problem_title=cp.title if cp else None,
        position=les.position,
        completed=False,
    )


@router.patch("/lessons/{lesson_id}", response_model=LessonOut)
def update_lesson(
    lesson_id: int,
    payload: LessonUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> LessonOut:
    les = db.get(CourseLesson, lesson_id)
    if not les:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")
    mod = db.get(CourseModule, les.module_id)
    ch = db.get(CourseChapter, mod.chapter_id) if mod else None
    if not ch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chapter not found")
    ensure_course_manager(db, current_user, ch.course_id)

    fields = payload.model_fields_set
    if "title" in fields and payload.title is not None:
        les.title = payload.title.strip()
    if "lesson_type" in fields and payload.lesson_type is not None:
        les.lesson_type = payload.lesson_type
    if "content_markdown" in fields and payload.content_markdown is not None:
        les.content_markdown = payload.content_markdown.strip()
    if "resource_url" in fields:
        les.resource_url = (payload.resource_url or "").strip() or None
    if "material_id" in fields:
        if payload.material_id is not None:
            mat = db.get(Material, payload.material_id)
            if not mat or mat.course_id != ch.course_id:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Material does not belong to this course")
        les.material_id = payload.material_id
    if "coding_problem_id" in fields:
        if payload.coding_problem_id is not None:
            cp = db.get(CodingProblem, payload.coding_problem_id)
            if not cp or cp.course_id != ch.course_id:
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Coding problem does not belong to this course")
        les.coding_problem_id = payload.coding_problem_id
    if "position" in fields and payload.position is not None:
        les.position = payload.position

    db.commit()
    db.refresh(les)
    mat = db.get(Material, les.material_id) if les.material_id else None
    cp = db.get(CodingProblem, les.coding_problem_id) if les.coding_problem_id else None
    return LessonOut(
        id=les.id,
        module_id=les.module_id,
        title=les.title,
        lesson_type=_safe_lesson_type(les.lesson_type),  # type: ignore[arg-type]
        content_markdown=les.content_markdown or (mat.extracted_text if mat else ""),
        resource_url=les.resource_url,
        material_id=les.material_id,
        material_title=mat.title if mat else None,
        material_file_name=mat.file_name if mat else None,
        material_topic=mat.topic if mat else None,
        coding_problem_id=les.coding_problem_id,
        coding_problem_title=cp.title if cp else None,
        position=les.position,
        completed=False,
    )


@router.delete("/lessons/{lesson_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_lesson(
    lesson_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> None:
    les = db.get(CourseLesson, lesson_id)
    if not les:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")
    mod = db.get(CourseModule, les.module_id)
    ch = db.get(CourseChapter, mod.chapter_id) if mod else None
    if not ch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chapter not found")
    ensure_course_manager(db, current_user, ch.course_id)
    db.delete(les)
    db.commit()


@router.post("/lessons/{lesson_id}/progress")
def toggle_lesson_progress(
    lesson_id: int,
    payload: LessonProgressToggle,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> dict:
    les = db.get(CourseLesson, lesson_id)
    if not les:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lesson not found")
    mod = db.get(CourseModule, les.module_id)
    ch = db.get(CourseChapter, mod.chapter_id) if mod else None
    if not ch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chapter not found")
    ensure_course_access(db, current_user, ch.course_id)

    row = db.scalar(
        select(LessonProgress).where(
            LessonProgress.lesson_id == lesson_id,
            LessonProgress.student_id == current_user.id,
        )
    )
    if row:
        row.completed = payload.completed
        row.completed_at = utcnow()
    else:
        db.add(
            LessonProgress(
                lesson_id=lesson_id,
                student_id=current_user.id,
                completed=payload.completed,
                completed_at=utcnow(),
            )
        )
    db.commit()
    return {"lesson_id": lesson_id, "completed": payload.completed}


@router.post("/courses/{course_id}/auto-organize", response_model=CourseCurriculumOut)
def auto_organize_course_curriculum(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> CourseCurriculumOut:
    """One-click helper that turns existing course materials & approved coding problems into structured chapters."""
    course = ensure_course_manager(db, current_user, course_id)
    existing_count = db.scalar(
        select(func.count(CourseChapter.id)).where(CourseChapter.course_id == course_id)
    )
    if (existing_count or 0) > 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This course already has chapters. Add or edit chapters manually.",
        )

    materials = db.scalars(
        select(Material)
        .where(Material.course_id == course_id)
        .order_by(Material.created_at.asc())
    ).all()
    coding_problems = db.scalars(
        select(CodingProblem)
        .where(CodingProblem.course_id == course_id, CodingProblem.status == QuestionStatus.APPROVED)
        .order_by(CodingProblem.created_at.asc())
    ).all()

    if not materials and not coding_problems:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Upload materials or approve coding problems first, or add chapters manually.",
        )

    grouped_mats: dict[str, list[Material]] = {}
    for m in materials:
        topic_key = (m.topic or "General").strip()
        grouped_mats.setdefault(topic_key, []).append(m)

    grouped_coding: dict[str, list[CodingProblem]] = {}
    for cp in coding_problems:
        topic_key = (cp.topic or "Practice").strip()
        grouped_coding.setdefault(topic_key, []).append(cp)

    all_topics = list(dict.fromkeys([*grouped_mats.keys(), *grouped_coding.keys()]))
    for ch_idx, topic in enumerate(all_topics, start=1):
        ch = CourseChapter(
            course_id=course_id,
            title=topic,
            description=f"Structured learning path for {topic}.",
            position=ch_idx,
        )
        db.add(ch)
        db.flush()

        t_mats = grouped_mats.get(topic, [])
        if t_mats:
            mod_read = CourseModule(chapter_id=ch.id, title="Study Notes & Concepts", position=1)
            db.add(mod_read)
            db.flush()
            for l_idx, m in enumerate(t_mats, start=1):
                db.add(
                    CourseLesson(
                        module_id=mod_read.id,
                        title=m.title,
                        lesson_type="note",
                        content_markdown="",
                        material_id=m.id,
                        position=l_idx,
                    )
                )

        t_coding = grouped_coding.get(topic, [])
        if t_coding:
            mod_prac = CourseModule(
                chapter_id=ch.id,
                title="Practice Sheet",
                position=2 if t_mats else 1,
            )
            db.add(mod_prac)
            db.flush()
            for p_idx, cp in enumerate(t_coding, start=1):
                db.add(
                    CourseLesson(
                        module_id=mod_prac.id,
                        title=cp.title,
                        lesson_type="practice",
                        content_markdown=cp.description,
                        coding_problem_id=cp.id,
                        position=p_idx,
                    )
                )

    db.commit()
    return _build_curriculum(db, course, current_user)
