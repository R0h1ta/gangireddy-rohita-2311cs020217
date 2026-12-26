from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import ensure_course_access, get_current_user, require_roles
from app.models import Assessment, Course, Enrollment, Material, User, UserRole
from app.schemas import CourseCreate, CourseOut, CourseUpdate, EnrollmentCreate, EnrollmentOut

router = APIRouter(prefix="/api/courses", tags=["Courses"])


def _serialize_course(db: Session, course: Course) -> CourseOut:
    enrolled_count = db.scalar(select(func.count(Enrollment.id)).where(Enrollment.course_id == course.id)) or 0
    material_count = db.scalar(select(func.count(Material.id)).where(Material.course_id == course.id)) or 0
    assessment_count = db.scalar(select(func.count(Assessment.id)).where(Assessment.course_id == course.id)) or 0
    return CourseOut(
        id=course.id,
        code=course.code,
        title=course.title,
        description=course.description,
        department=course.department,
        instructor_id=course.instructor_id,
        instructor_name=course.instructor.full_name if course.instructor else None,
        is_archived=course.is_archived,
        enrolled_count=int(enrolled_count),
        material_count=int(material_count),
        assessment_count=int(assessment_count),
        created_at=course.created_at,
    )


@router.get("", response_model=list[CourseOut])
def list_courses(
    search: str | None = Query(default=None, max_length=120),
    department: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[CourseOut]:
    stmt = select(Course).options(joinedload(Course.instructor)).order_by(Course.code)

    # Business Rule: Students see ONLY enrolled courses
    if current_user.role == UserRole.STUDENT:
        stmt = stmt.join(Enrollment, Enrollment.course_id == Course.id).where(
            Enrollment.student_id == current_user.id,
            Course.is_archived.is_(False),
        )
    elif current_user.role == UserRole.INSTRUCTOR:
        stmt = stmt.where(Course.instructor_id == current_user.id)

    if department and department.strip():
        stmt = stmt.where(Course.department.ilike(department.strip()))
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Course.code.ilike(q),
                Course.title.ilike(q),
                Course.department.ilike(q),
            )
        )

    courses = db.scalars(stmt).unique().all()
    return [_serialize_course(db, c) for c in courses]


@router.get("/{course_id}", response_model=CourseOut)
def get_course(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CourseOut:
    ensure_course_access(db, current_user, course_id)
    course = db.scalar(
        select(Course).options(joinedload(Course.instructor)).where(Course.id == course_id)
    )
    return _serialize_course(db, course)


@router.post("", response_model=CourseOut, status_code=status.HTTP_201_CREATED)
def create_course(
    payload: CourseCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> CourseOut:
    if payload.instructor_id is not None:
        instructor = db.get(User, payload.instructor_id)
        if not instructor or instructor.role != UserRole.INSTRUCTOR:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Assigned user must exist and have the instructor role",
            )
    course = Course(
        code=payload.code.strip().upper(),
        title=payload.title.strip(),
        description=payload.description.strip(),
        department=payload.department.strip(),
        instructor_id=payload.instructor_id,
    )
    db.add(course)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A course with this code already exists",
        )
    course = db.scalar(
        select(Course).options(joinedload(Course.instructor)).where(Course.id == course.id)
    )
    return _serialize_course(db, course)


@router.patch("/{course_id}", response_model=CourseOut)
def update_course(
    course_id: int,
    payload: CourseUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> CourseOut:
    course = db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")

    if payload.instructor_id is not None:
        instructor = db.get(User, payload.instructor_id)
        if not instructor or instructor.role != UserRole.INSTRUCTOR:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Assigned user must exist and have the instructor role",
            )
        course.instructor_id = payload.instructor_id
    if payload.code is not None:
        course.code = payload.code.strip().upper()
    if payload.title is not None:
        course.title = payload.title.strip()
    if payload.description is not None:
        course.description = payload.description.strip()
    if payload.department is not None:
        course.department = payload.department.strip()
    if payload.is_archived is not None:
        course.is_archived = payload.is_archived

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Course code already exists",
        )
    course = db.scalar(
        select(Course).options(joinedload(Course.instructor)).where(Course.id == course_id)
    )
    return _serialize_course(db, course)


@router.delete("/{course_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_course(
    course_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> None:
    course = db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    db.delete(course)
    db.commit()


# ---------- Enrollments ----------
@router.get("/{course_id}/enrollments", response_model=list[EnrollmentOut])
def list_enrollments(
    course_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.ADMIN, UserRole.INSTRUCTOR)),
) -> list[EnrollmentOut]:
    ensure_course_access(db, current_user, course_id)
    rows = db.scalars(
        select(Enrollment)
        .options(joinedload(Enrollment.course), joinedload(Enrollment.student))
        .where(Enrollment.course_id == course_id)
        .order_by(Enrollment.enrolled_at.desc())
    ).all()
    return [
        EnrollmentOut(
            id=e.id,
            course_id=e.course_id,
            course_code=e.course.code,
            course_title=e.course.title,
            student_id=e.student_id,
            student_name=e.student.full_name,
            student_email=e.student.email,
            enrolled_at=e.enrolled_at,
        )
        for e in rows
    ]


@router.post("/{course_id}/enrollments", response_model=EnrollmentOut, status_code=status.HTTP_201_CREATED)
def enroll_student(
    course_id: int,
    payload: EnrollmentCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> EnrollmentOut:
    course = db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Course not found")
    student = db.get(User, payload.student_id)
    if not student or student.role != UserRole.STUDENT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="User must exist and have the student role",
        )
    enrollment = Enrollment(course_id=course_id, student_id=payload.student_id)
    db.add(enrollment)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Student is already enrolled in this course",
        )
    db.refresh(enrollment)
    return EnrollmentOut(
        id=enrollment.id,
        course_id=course.id,
        course_code=course.code,
        course_title=course.title,
        student_id=student.id,
        student_name=student.full_name,
        student_email=student.email,
        enrolled_at=enrollment.enrolled_at,
    )


@router.delete("/{course_id}/enrollments/{student_id}", status_code=status.HTTP_204_NO_CONTENT)
def unenroll_student(
    course_id: int,
    student_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> None:
    enrollment = db.scalar(
        select(Enrollment).where(
            Enrollment.course_id == course_id,
            Enrollment.student_id == student_id,
        )
    )
    if not enrollment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Enrollment not found")
    db.delete(enrollment)
    db.commit()
