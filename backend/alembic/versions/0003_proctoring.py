"""Add exam proctoring fields, attempt statuses, events, and recordings tables.

Revision ID: 0003_proctoring
Revises: 0002_codespaces
Create Date: 2026-12-23
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0003_proctoring"
down_revision: Union[str, None] = "0002_codespaces"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Extend attempt_status enum with 'blocked' and 'revoked' (Postgres requires autocommit block)
    with op.get_context().autocommit_block():
        op.execute("ALTER TYPE attempt_status ADD VALUE IF NOT EXISTS 'blocked'")
        op.execute("ALTER TYPE attempt_status ADD VALUE IF NOT EXISTS 'revoked'")

    op.add_column(
        "assessment_attempts",
        sa.Column("warnings_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "assessment_attempts",
        sa.Column("is_blocked", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column(
        "assessment_attempts",
        sa.Column("blocked_reason", sa.Text(), nullable=True),
    )
    op.add_column(
        "assessment_attempts",
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "assessment_attempts",
        sa.Column("revoked_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
    )
    op.add_column(
        "assessment_attempts",
        sa.Column("revoke_reason", sa.Text(), nullable=True),
    )

    op.create_table(
        "proctor_events",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("attempt_id", sa.Integer(), sa.ForeignKey("assessment_attempts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event_type", sa.String(48), nullable=False),
        sa.Column("severity", sa.String(20), nullable=False, server_default="warning"),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("warning_number", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_proctor_events_id", "proctor_events", ["id"])
    op.create_index("ix_proctor_events_attempt_id", "proctor_events", ["attempt_id"])
    op.create_index("ix_proctor_events_event_type", "proctor_events", ["event_type"])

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
        sa.Column("uploaded_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_proctor_recordings_id", "proctor_recordings", ["id"])
    op.create_index("ix_proctor_recordings_attempt_id", "proctor_recordings", ["attempt_id"])


def downgrade() -> None:
    op.drop_table("proctor_recordings")
    op.drop_table("proctor_events")
    op.drop_column("assessment_attempts", "revoke_reason")
    op.drop_column("assessment_attempts", "revoked_by")
    op.drop_column("assessment_attempts", "revoked_at")
    op.drop_column("assessment_attempts", "blocked_reason")
    op.drop_column("assessment_attempts", "is_blocked")
    op.drop_column("assessment_attempts", "warnings_count")
