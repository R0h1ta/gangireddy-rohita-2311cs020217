"""Add CodeSpaces tables (coding_problems, coding_test_cases, code_submissions).

Revision ID: 0002_codespaces
Revises: 0001_initial_schema
Create Date: 2026-12-23
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0002_codespaces"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    difficulty_level = postgresql.ENUM(
        "easy", "medium", "hard", name="difficulty_level", create_type=False
    )
    question_source = postgresql.ENUM(
        "ai", "manual", name="question_source", create_type=False
    )
    question_status = postgresql.ENUM(
        "pending_review", "approved", "rejected", name="question_status", create_type=False
    )

    op.create_table(
        "coding_problems",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("course_id", sa.Integer(), sa.ForeignKey("courses.id", ondelete="CASCADE"), nullable=False),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("topic", sa.String(120), nullable=False),
        sa.Column("difficulty", difficulty_level, nullable=False, server_default="medium"),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("constraints", sa.Text(), nullable=False, server_default=""),
        sa.Column("examples_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("language", sa.String(32), nullable=False, server_default="python"),
        sa.Column("function_name", sa.String(80), nullable=False, server_default="solve"),
        sa.Column("starter_code", sa.Text(), nullable=False),
        sa.Column("reference_solution", sa.Text(), nullable=False, server_default=""),
        sa.Column("source", question_source, nullable=False, server_default="ai"),
        sa.Column("status", question_status, nullable=False, server_default="pending_review"),
        sa.Column("created_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("reviewed_by", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_coding_problems_id", "coding_problems", ["id"])
    op.create_index("ix_coding_problems_course_id", "coding_problems", ["course_id"])
    op.create_index("ix_coding_problems_topic", "coding_problems", ["topic"])
    op.create_index("ix_coding_problems_difficulty", "coding_problems", ["difficulty"])
    op.create_index("ix_coding_problems_status", "coding_problems", ["status"])

    op.create_table(
        "coding_test_cases",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("problem_id", sa.Integer(), sa.ForeignKey("coding_problems.id", ondelete="CASCADE"), nullable=False),
        sa.Column("input_json", sa.Text(), nullable=False),
        sa.Column("expected_json", sa.Text(), nullable=False),
        sa.Column("is_hidden", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("position", sa.Integer(), nullable=False, server_default="1"),
    )
    op.create_index("ix_coding_test_cases_id", "coding_test_cases", ["id"])
    op.create_index("ix_coding_test_cases_problem_id", "coding_test_cases", ["problem_id"])

    op.create_table(
        "code_submissions",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("problem_id", sa.Integer(), sa.ForeignKey("coding_problems.id", ondelete="CASCADE"), nullable=False),
        sa.Column("student_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
        sa.Column("language", sa.String(32), nullable=False, server_default="python"),
        sa.Column("source_code", sa.Text(), nullable=False),
        sa.Column("passed_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("score_pct", sa.Float(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("results_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("execution_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_code_submissions_id", "code_submissions", ["id"])
    op.create_index("ix_code_submissions_problem_id", "code_submissions", ["problem_id"])
    op.create_index("ix_code_submissions_student_id", "code_submissions", ["student_id"])
    op.create_index("ix_code_submissions_status", "code_submissions", ["status"])


def downgrade() -> None:
    op.drop_table("code_submissions")
    op.drop_table("coding_test_cases")
    op.drop_table("coding_problems")
