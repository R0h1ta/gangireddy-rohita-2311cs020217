"""Add live_classes and live_class_messages tables for live sessions and Q&A chat.

Revision ID: 0012_live_classes
Revises: 0011_attempt_termination_reason
Create Date: 2026-12-26
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0012_live_classes"
down_revision: Union[str, None] = "0011_attempt_termination_reason"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "live_classes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("course_id", sa.Integer(), sa.ForeignKey("courses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("instructor_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("scheduled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False, server_default="60"),
        sa.Column("meeting_mode", sa.String(16), nullable=False, server_default="jitsi"),
        sa.Column("meeting_url", sa.String(500), nullable=False),
        sa.Column("status", sa.String(20), nullable=False, server_default="scheduled"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_live_classes_id", "live_classes", ["id"])
    op.create_index("ix_live_classes_course_id", "live_classes", ["course_id"])
    op.create_index("ix_live_classes_scheduled_at", "live_classes", ["scheduled_at"])
    op.create_index("ix_live_classes_status", "live_classes", ["status"])

    op.create_table(
        "live_class_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("live_class_id", sa.Integer(), sa.ForeignKey("live_classes.id", ondelete="CASCADE"), nullable=False),
        sa.Column("sender_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("sender_name", sa.String(160), nullable=False),
        sa.Column("sender_role", sa.String(20), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("is_question", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("is_answered", sa.Boolean(), nullable=False, server_default="false"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_live_class_messages_id", "live_class_messages", ["id"])
    op.create_index("ix_live_class_messages_live_class_id", "live_class_messages", ["live_class_id"])


def downgrade() -> None:
    op.drop_index("ix_live_class_messages_live_class_id", table_name="live_class_messages")
    op.drop_index("ix_live_class_messages_id", table_name="live_class_messages")
    op.drop_table("live_class_messages")
    op.drop_index("ix_live_classes_status", table_name="live_classes")
    op.drop_index("ix_live_classes_scheduled_at", table_name="live_classes")
    op.drop_index("ix_live_classes_course_id", table_name="live_classes")
    op.drop_index("ix_live_classes_id", table_name="live_classes")
    op.drop_table("live_classes")
