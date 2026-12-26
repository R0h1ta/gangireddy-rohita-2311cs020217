from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import require_roles
from app.models import User, UserRole
from app.schemas import (
    AdminDashboardOut,
    InstructorDashboardOut,
    StudentDashboardOut,
    StudentOverallReportOut,
)
from app.services.analytics_service import (
    get_admin_dashboard,
    get_instructor_dashboard,
    get_student_dashboard,
    get_student_overall_report,
)

router = APIRouter(prefix="/api/analytics", tags=["Analytics"])


@router.get("/student/dashboard", response_model=StudentDashboardOut)
def student_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> StudentDashboardOut:
    return get_student_dashboard(db, current_user.id)


@router.get("/student/report", response_model=StudentOverallReportOut)
def student_overall_report(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> StudentOverallReportOut:
    return get_student_overall_report(db, current_user)


@router.get("/instructor/dashboard", response_model=InstructorDashboardOut)
def instructor_dashboard(
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> InstructorDashboardOut:
    return get_instructor_dashboard(db, current_user.id)


@router.get("/admin/dashboard", response_model=AdminDashboardOut)
def admin_dashboard(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(UserRole.ADMIN)),
) -> AdminDashboardOut:
    return get_admin_dashboard(db)
