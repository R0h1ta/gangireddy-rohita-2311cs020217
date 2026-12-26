from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import require_roles
from app.models import Assessment, Recommendation, User, UserRole
from app.schemas import RecommendationOut
from app.services.analytics_service import (
    _to_recommendation_out,
    get_visible_student_recommendations,
)

router = APIRouter(prefix="/api/recommendations", tags=["Recommendations"])


@router.get("", response_model=list[RecommendationOut])
def list_my_recommendations(
    include_dismissed: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> list[RecommendationOut]:
    recs = get_visible_student_recommendations(
        db,
        current_user.id,
        include_dismissed=include_dismissed,
    )
    return [_to_recommendation_out(r) for r in recs]


@router.post("/{recommendation_id}/dismiss", response_model=RecommendationOut)
def dismiss_recommendation(
    recommendation_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> RecommendationOut:
    rec = db.scalar(
        select(Recommendation)
        .outerjoin(Assessment, Recommendation.assessment_id == Assessment.id)
        .options(joinedload(Recommendation.course), joinedload(Recommendation.material))
        .where(
            Recommendation.id == recommendation_id,
            Recommendation.student_id == current_user.id,
            or_(
                Recommendation.assessment_id.is_(None),
                Assessment.results_released.is_(True),
            ),
        )
    )
    if not rec:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Recommendation not found")

    # Dismiss this recommendation and any older active released duplicates for the same course + topic
    norm_topic = (rec.topic or "").strip().lower()
    siblings = db.scalars(
        select(Recommendation)
        .outerjoin(Assessment, Recommendation.assessment_id == Assessment.id)
        .where(
            Recommendation.student_id == current_user.id,
            Recommendation.course_id == rec.course_id,
            Recommendation.is_dismissed.is_(False),
            func.lower(func.trim(Recommendation.topic)) == norm_topic,
            or_(
                Recommendation.assessment_id.is_(None),
                Assessment.results_released.is_(True),
            ),
        )
    ).all()
    for s in siblings:
        s.is_dismissed = True
    rec.is_dismissed = True
    db.commit()
    db.refresh(rec)
    return _to_recommendation_out(rec)
