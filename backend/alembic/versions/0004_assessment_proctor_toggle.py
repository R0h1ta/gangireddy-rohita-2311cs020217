"""Add is_proctored toggle column on assessments.

Revision ID: 0004_assessment_proctor_toggle
Revises: 0003_proctoring
Create Date: 2026-12-23
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0004_assessment_proctor_toggle"
down_revision: Union[str, None] = "0003_proctoring"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "assessments",
        sa.Column("is_proctored", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )


def downgrade() -> None:
    op.drop_column("assessments", "is_proctored")
