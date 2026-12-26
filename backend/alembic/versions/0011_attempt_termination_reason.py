"""Track tab-switch warning count and termination reason on assessment attempts.

Revision ID: 0011_attempt_termination_reason
Revises: 0010_course_curriculum
Create Date: 2026-12-26
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0011_attempt_termination_reason"
down_revision: Union[str, None] = "0010_course_curriculum"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "assessment_attempts",
        sa.Column("tab_switch_warnings", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "assessment_attempts",
        sa.Column("termination_reason", sa.String(160), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("assessment_attempts", "termination_reason")
    op.drop_column("assessment_attempts", "tab_switch_warnings")
