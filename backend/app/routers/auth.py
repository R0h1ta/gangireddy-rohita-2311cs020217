from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import User
from app.schemas import LoginRequest, ProfileUpdateRequest, TokenResponse, UserOut
from app.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


def _serialize_user(user: User) -> UserOut:
    try:
        profile = json.loads(user.profile_json or "{}")
        if not isinstance(profile, dict):
            profile = {}
    except json.JSONDecodeError:
        profile = {}
    return UserOut(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        is_active=user.is_active,
        avatar_url=user.avatar_url,
        profile=profile,
        created_at=user.created_at,
    )


@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    email = payload.email.strip().lower()
    user = db.scalar(select(User).where(User.email == email))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Contact an administrator.",
        )

    token = create_access_token(user.id, user.role.value, user.email)
    return TokenResponse(access_token=token, user=_serialize_user(user))


@router.get("/me", response_model=UserOut)
def me(current_user: User = Depends(get_current_user)) -> UserOut:
    return _serialize_user(current_user)


@router.patch("/profile", response_model=UserOut)
def update_own_profile(
    payload: ProfileUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> UserOut:
    """Allows any signed-in user to update their profile details, avatar photo, and/or password."""
    if payload.full_name is not None and payload.full_name.strip():
        current_user.full_name = payload.full_name.strip()

    if payload.clear_avatar:
        current_user.avatar_url = None
    elif payload.avatar_url is not None:
        if payload.avatar_url and not payload.avatar_url.startswith("data:image/"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Avatar must be a valid image upload.",
            )
        current_user.avatar_url = payload.avatar_url or None

    if payload.profile is not None:
        try:
            existing = json.loads(current_user.profile_json or "{}")
            if not isinstance(existing, dict):
                existing = {}
        except json.JSONDecodeError:
            existing = {}

        allowed_str = {
            "gender",
            "dob",
            "bio",
            "phone",
            "location",
            "institution",
            "degree",
            "roll_number",
            "graduation_year",
            "github_url",
            "linkedin_url",
            "portfolio_url",
        }
        allowed_list = {"skills", "languages", "interests"}

        for k, v in payload.profile.items():
            if k in allowed_str:
                s = str(v or "").strip()
                existing[k] = s[:160] if k == "bio" else s[:300]
            elif k in allowed_list and isinstance(v, list):
                existing[k] = [str(item).strip()[:60] for item in v if str(item).strip()][:30]

        current_user.profile_json = json.dumps(existing)

    if payload.new_password is not None:
        if not payload.current_password:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is required to set a new password.",
            )
        if not verify_password(payload.current_password, current_user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Current password is incorrect.",
            )
        current_user.password_hash = hash_password(payload.new_password)

    db.commit()
    db.refresh(current_user)
    return _serialize_user(current_user)
