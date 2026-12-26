"""Remove exam proctoring tables and columns.

Revision ID: 0007_remove_proctoring
Revises: 0006_assessment_coding
Create Date: 2026-12-25
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0007_remove_proctoring"
down_revision: Union[str, None] = "0006_assessment_coding"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_table("proctor_recordings")
    op.drop_table("proctor_events")
    op.drop_column("assessments", "is_proctored")
    op.drop_column("assessment_attempts", "revoke_reason")
    op.drop_column("assessment_attempts", "revoked_by")
    op.drop_column("assessment_attempts", "revoked_at")
    op.drop_column("assessment_attempts", "blocked_reason")
    op.drop_column("assessment_attempts", "is_blocked")
    op.drop_column("assessment_attempts", "warnings_count")


def downgrade() -> None:
    op.add_column("assessment_attempts", sa.Column("warnings_count", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("assessment_attempts", sa.Column("is_blocked", sa.Boolean(), nullable=False, server_default="false"))
    op.add_column("assessment_attempts", sa.Column("blocked_reason", sa.Text(), nullable=True))
    op.add_column("assessment_attempts", sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("assessment_attempts", sa.Column("revoked_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True))
    op.add_column("assessment_attempts", sa.Column("revoke_reason", sa.Text(), nullable=True))
    op.add_column("assessments", sa.Column("is_proctored", sa.Boolean(), nullable=False, server_default="false"))
    op.create_table(
        "proctor_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("attempt_id", sa.Integer(), sa.ForeignKey("assessment_attempts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event_type", sa.String(48), nullable=False),
        sa.Column("severity", sa.String(20), nullable=False, server_default="warning"),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("warning_number", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_table(
        "proctor_recordings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("attempt_id", sa.Integer(), sa.ForeignKey("assessment_attempts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("recording_type", sa.String(20), nullable=False),
        sa.Column("file_name", sa.String(255), nullable=False),
        sa.Column("mime_type", sa.String(100), nullable=False, server_default="video/webm"),
        sa.Column("storage_path", sa.String(500), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("duration_seconds", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False),
    )
