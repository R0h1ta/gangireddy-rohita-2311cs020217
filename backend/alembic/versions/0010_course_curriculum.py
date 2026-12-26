"""Add structured course curriculum tables (chapters, modules, lessons, progress).

Revision ID: 0010_course_curriculum
Revises: 0009_calendar_events
Create Date: 2026-12-26
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0010_course_curriculum"
down_revision: Union[str, None] = "0009_calendar_events"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "course_chapters",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("course_id", sa.Integer(), sa.ForeignKey("courses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("position", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_course_chapters_id", "course_chapters", ["id"])
    op.create_index("ix_course_chapters_course_id", "course_chapters", ["course_id"])

    op.create_table(
        "course_modules",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("chapter_id", sa.Integer(), sa.ForeignKey("course_chapters.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_course_modules_id", "course_modules", ["id"])
    op.create_index("ix_course_modules_chapter_id", "course_modules", ["chapter_id"])

    op.create_table(
        "course_lessons",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("module_id", sa.Integer(), sa.ForeignKey("course_modules.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(240), nullable=False),
        sa.Column("lesson_type", sa.String(32), nullable=False, server_default="note"),
        sa.Column("content_markdown", sa.Text(), nullable=False, server_default=""),
        sa.Column("resource_url", sa.String(500), nullable=True),
        sa.Column("material_id", sa.Integer(), sa.ForeignKey("materials.id", ondelete="SET NULL"), nullable=True),
        sa.Column("coding_problem_id", sa.Integer(), sa.ForeignKey("coding_problems.id", ondelete="SET NULL"), nullable=True),
        sa.Column("position", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_course_lessons_id", "course_lessons", ["id"])
    op.create_index("ix_course_lessons_module_id", "course_lessons", ["module_id"])

    op.create_table(
        "lesson_progress",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("lesson_id", sa.Integer(), sa.ForeignKey("course_lessons.id", ondelete="CASCADE"), nullable=False),
        sa.Column("student_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("completed", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("lesson_id", "student_id", name="uq_lesson_progress_student"),
    )
    op.create_index("ix_lesson_progress_id", "lesson_progress", ["id"])
    op.create_index("ix_lesson_progress_lesson_id", "lesson_progress", ["lesson_id"])
    op.create_index("ix_lesson_progress_student_id", "lesson_progress", ["student_id"])


def downgrade() -> None:
    op.drop_index("ix_lesson_progress_student_id", table_name="lesson_progress")
    op.drop_index("ix_lesson_progress_lesson_id", table_name="lesson_progress")
    op.drop_index("ix_lesson_progress_id", table_name="lesson_progress")
    op.drop_table("lesson_progress")
    op.drop_index("ix_course_lessons_module_id", table_name="course_lessons")
    op.drop_index("ix_course_lessons_id", table_name="course_lessons")
    op.drop_table("course_lessons")
    op.drop_index("ix_course_modules_chapter_id", table_name="course_modules")
    op.drop_index("ix_course_modules_id", table_name="course_modules")
    op.drop_table("course_modules")
    op.drop_index("ix_course_chapters_course_id", table_name="course_chapters")
    op.drop_index("ix_course_chapters_id", table_name="course_chapters")
    op.drop_table("course_chapters")
