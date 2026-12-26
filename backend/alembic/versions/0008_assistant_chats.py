"""Add persistent student AI assistant chat threads and messages.

Revision ID: 0008_assistant_chats
Revises: 0007_remove_proctoring
Create Date: 2026-12-26
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0008_assistant_chats"
down_revision: Union[str, None] = "0007_remove_proctoring"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "assistant_threads",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("student_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("course_id", sa.Integer(), sa.ForeignKey("courses.id", ondelete="SET NULL"), nullable=True),
        sa.Column("material_id", sa.Integer(), sa.ForeignKey("materials.id", ondelete="SET NULL"), nullable=True),
        sa.Column("title", sa.String(160), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_assistant_threads_id", "assistant_threads", ["id"])
    op.create_index("ix_assistant_threads_student_id", "assistant_threads", ["student_id"])
    op.create_index("ix_assistant_threads_updated_at", "assistant_threads", ["updated_at"])

    op.create_table(
        "assistant_messages",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("thread_id", sa.Integer(), sa.ForeignKey("assistant_threads.id", ondelete="CASCADE"), nullable=False),
        sa.Column("role", sa.String(16), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("grounded_sources_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("weak_topics_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_assistant_messages_id", "assistant_messages", ["id"])
    op.create_index("ix_assistant_messages_thread_id", "assistant_messages", ["thread_id"])


def downgrade() -> None:
    op.drop_index("ix_assistant_messages_thread_id", table_name="assistant_messages")
    op.drop_index("ix_assistant_messages_id", table_name="assistant_messages")
    op.drop_table("assistant_messages")
    op.drop_index("ix_assistant_threads_updated_at", table_name="assistant_threads")
    op.drop_index("ix_assistant_threads_student_id", table_name="assistant_threads")
    op.drop_index("ix_assistant_threads_id", table_name="assistant_threads")
    op.drop_table("assistant_threads")
