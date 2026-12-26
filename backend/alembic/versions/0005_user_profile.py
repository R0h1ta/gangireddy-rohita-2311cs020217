"""Add avatar_url and profile_json columns on users table.

Revision ID: 0005_user_profile
Revises: 0004_assessment_proctor_toggle
Create Date: 2026-12-25
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0005_user_profile"
down_revision: Union[str, None] = "0004_assessment_proctor_toggle"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("avatar_url", sa.Text(), nullable=True))
    op.add_column(
        "users",
        sa.Column("profile_json", sa.Text(), nullable=False, server_default="{}"),
    )


def downgrade() -> None:
    op.drop_column("users", "profile_json")
    op.drop_column("users", "avatar_url")
