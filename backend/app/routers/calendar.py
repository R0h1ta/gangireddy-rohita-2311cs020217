from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import ensure_course_manager, get_current_user, require_roles
from app.models import (
    Assessment,
    AssessmentStatus,
    CalendarEvent,
    Course,
    Enrollment,
    User,
    UserRole,
)
from app.schemas import CalendarEventCreate, CalendarEventOut, CalendarEventUpdate

router = APIRouter(prefix="/api/calendar", tags=["Academic Calendar"])


def _visible_course_ids(db: Session, user: User) -> set[int] | None:
    """Returns None for Admin (all courses), or the set of course IDs visible to Student/Instructor."""
    if user.role == UserRole.ADMIN:
        return None
    if user.role == UserRole.INSTRUCTOR:
        return set(db.scalars(select(Course.id).where(Course.instructor_id == user.id)).all())
    return set(db.scalars(select(Enrollment.course_id).where(Enrollment.student_id == user.id)).all())


def _month_bounds(month: str) -> tuple[datetime, datetime]:
    try:
        parts = month.split("-")
        year = int(parts[0])
        mon = int(parts[1])
        start = datetime(year, mon, 1, tzinfo=timezone.utc)
        if mon == 12:
            end = datetime(year + 1, 1, 1, tzinfo=timezone.utc)
        else:
            end = datetime(year, mon + 1, 1, tzinfo=timezone.utc)
        return start, end
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="month must be in YYYY-MM format",
        ) from exc


def _event_to_out(
    ev: CalendarEvent,
    course_map: dict[int, Course],
    user_map: dict[int, User],
    current_user: User,
    managed_ids: set[int] | None,
) -> CalendarEventOut:
    c = course_map.get(ev.course_id) if ev.course_id is not None else None
    creator = user_map.get(ev.created_by) if ev.created_by is not None else None
    can_edit = current_user.role == UserRole.ADMIN or (
        current_user.role == UserRole.INSTRUCTOR
        and ev.course_id is not None
        and managed_ids is not None
        and ev.course_id in managed_ids
    )
    return CalendarEventOut(
        id=ev.id,
        key=f"ev-{ev.id}",
        source="event",
        course_id=ev.course_id,
        course_code=c.code if c else None,
        course_title=c.title if c else None,
        title=ev.title,
        description=ev.description,
        event_type=ev.event_type if ev.event_type in {"lecture", "quiz", "deadline", "exam", "event"} else "event",  # type: ignore[arg-type]
        event_date=ev.event_date,
        end_date=ev.end_date,
        all_day=ev.all_day,
        created_by_name=creator.full_name if creator else None,
        can_edit=can_edit,
    )


@router.get("", response_model=list[CalendarEventOut])
def list_calendar_items(
    month: str | None = Query(default=None, description="Optional YYYY-MM filter"),
    course_id: int | None = None,
    event_type: str | None = None,
    include_assessments: bool = Query(default=True),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[CalendarEventOut]:
    """Returns custom calendar events merged with existing assessment due dates, scoped by role."""
    visible_ids = _visible_course_ids(db, current_user)
    start_dt, end_dt = _month_bounds(month) if month else (None, None)

    ev_stmt = select(CalendarEvent)
    if visible_ids is not None:
        if visible_ids:
            ev_stmt = ev_stmt.where(
                or_(CalendarEvent.course_id.is_(None), CalendarEvent.course_id.in_(visible_ids))
            )
        else:
            ev_stmt = ev_stmt.where(CalendarEvent.course_id.is_(None))
    if course_id is not None:
        if visible_ids is not None and course_id not in visible_ids:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No access to this course")
        ev_stmt = ev_stmt.where(CalendarEvent.course_id == course_id)
    if start_dt and end_dt:
        ev_stmt = ev_stmt.where(CalendarEvent.event_date >= start_dt, CalendarEvent.event_date < end_dt)
    if event_type and event_type != "all":
        ev_stmt = ev_stmt.where(CalendarEvent.event_type == event_type)
    events = db.scalars(ev_stmt.order_by(CalendarEvent.event_date.asc())).all()

    # Auto-merge existing Assessment due dates (zero duplicate entry for teachers!)
    assessments: list[Assessment] = []
    should_include_assessments = include_assessments and ((not event_type) or event_type in {"all", "quiz"})
    if should_include_assessments:
        a_stmt = select(Assessment).where(Assessment.due_at.is_not(None))
        if visible_ids is not None:
            if not visible_ids:
                a_stmt = None
            else:
                a_stmt = a_stmt.where(Assessment.course_id.in_(visible_ids))
        if a_stmt is not None:
            if current_user.role == UserRole.STUDENT:
                a_stmt = a_stmt.where(Assessment.status == AssessmentStatus.PUBLISHED)
            if course_id is not None:
                a_stmt = a_stmt.where(Assessment.course_id == course_id)
            if start_dt and end_dt:
                a_stmt = a_stmt.where(Assessment.due_at >= start_dt, Assessment.due_at < end_dt)
            assessments = list(db.scalars(a_stmt.order_by(Assessment.due_at.asc())).all())

    all_course_ids = {
        *(ev.course_id for ev in events if ev.course_id is not None),
        *(a.course_id for a in assessments),
    }
    course_map = (
        {c.id: c for c in db.scalars(select(Course).where(Course.id.in_(all_course_ids))).all()}
        if all_course_ids
        else {}
    )
    creator_ids = {ev.created_by for ev in events if ev.created_by is not None}
    user_map = (
        {u.id: u for u in db.scalars(select(User).where(User.id.in_(creator_ids))).all()}
        if creator_ids
        else {}
    )

    items: list[CalendarEventOut] = [
        _event_to_out(ev, course_map, user_map, current_user, visible_ids) for ev in events
    ]
    for a in assessments:
        if not a.due_at:
            continue
        c = course_map.get(a.course_id)
        items.append(
            CalendarEventOut(
                id=None,
                key=f"as-{a.id}",
                source="assessment",
                assessment_id=a.id,
                course_id=a.course_id,
                course_code=c.code if c else None,
                course_title=c.title if c else None,
                title=f"Due: {a.title}",
                description=a.description or f"Timed assessment ({a.duration_minutes} mins · {a.total_marks:g} marks).",
                event_type="quiz",
                event_date=a.due_at,
                all_day=False,
                status=a.status.value,
                created_by_name="Auto-synced from Assessments",
                can_edit=False,
            )
        )

    items.sort(key=lambda x: x.event_date)
    return items


@router.post("", response_model=CalendarEventOut, status_code=status.HTTP_201_CREATED)
def create_calendar_event(
    payload: CalendarEventCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> CalendarEventOut:
    if payload.course_id is None:
        if current_user.role != UserRole.ADMIN:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Instructors must assign calendar events to one of their courses.",
            )
    else:
        ensure_course_manager(db, current_user, payload.course_id)

    ev = CalendarEvent(
        course_id=payload.course_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        event_type=payload.event_type,
        event_date=payload.event_date,
        end_date=payload.end_date,
        all_day=payload.all_day,
        created_by=current_user.id,
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)

    course_map: dict[int, Course] = {}
    if ev.course_id is not None:
        c = db.get(Course, ev.course_id)
        if c:
            course_map[c.id] = c
    managed_ids = _visible_course_ids(db, current_user)
    return _event_to_out(ev, course_map, {current_user.id: current_user}, current_user, managed_ids)


@router.patch("/{event_id}", response_model=CalendarEventOut)
def update_calendar_event(
    event_id: int,
    payload: CalendarEventUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> CalendarEventOut:
    ev = db.get(CalendarEvent, event_id)
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")

    if current_user.role != UserRole.ADMIN:
        if ev.course_id is None:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot edit campus-wide event")
        ensure_course_manager(db, current_user, ev.course_id)

    fields = payload.model_fields_set
    if "course_id" in fields:
        if payload.course_id is None:
            if current_user.role != UserRole.ADMIN:
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="Instructors must keep events linked to a course.",
                )
            ev.course_id = None
        else:
            ensure_course_manager(db, current_user, payload.course_id)
            ev.course_id = payload.course_id
    if "title" in fields and payload.title is not None:
        ev.title = payload.title.strip()
    if "description" in fields and payload.description is not None:
        ev.description = payload.description.strip()
    if "event_type" in fields and payload.event_type is not None:
        ev.event_type = payload.event_type
    if "event_date" in fields and payload.event_date is not None:
        ev.event_date = payload.event_date
    if "end_date" in fields:
        ev.end_date = payload.end_date
    if "all_day" in fields and payload.all_day is not None:
        ev.all_day = payload.all_day

    db.commit()
    db.refresh(ev)

    course_map: dict[int, Course] = {}
    if ev.course_id is not None:
        c = db.get(Course, ev.course_id)
        if c:
            course_map[c.id] = c
    user_map: dict[int, User] = {}
    if ev.created_by is not None:
        u = db.get(User, ev.created_by)
        if u:
            user_map[u.id] = u
    managed_ids = _visible_course_ids(db, current_user)
    return _event_to_out(ev, course_map, user_map, current_user, managed_ids)


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_calendar_event(
    event_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> None:
    ev = db.get(CalendarEvent, event_id)
    if not ev:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Event not found")
    if current_user.role != UserRole.ADMIN:
        if ev.course_id is None:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Cannot delete campus-wide event")
        ensure_course_manager(db, current_user, ev.course_id)
    db.delete(ev)
    db.commit()
