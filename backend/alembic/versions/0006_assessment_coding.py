"""Add assessment_coding_problems and attempt_code_answers tables for mixed MCQ + coding assessments.

Revision ID: 0006_assessment_coding
Revises: 0005_user_profile
Create Date: 2026-12-25
"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0006_assessment_coding"
down_revision: Union[str, None] = "0005_user_profile"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "assessment_coding_problems",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "assessment_id",
            sa.Integer(),
            sa.ForeignKey("assessments.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "coding_problem_id",
            sa.Integer(),
            sa.ForeignKey("coding_problems.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("marks", sa.Float(), nullable=False, server_default="10"),
        sa.Column("position", sa.Integer(), nullable=False, server_default="1"),
        sa.UniqueConstraint("assessment_id", "coding_problem_id", name="uq_assessment_coding_problem"),
        sa.CheckConstraint("marks > 0", name="ck_assessment_coding_marks_pos"),
    )
    op.create_index(
        "ix_assessment_coding_problems_assessment_id",
        "assessment_coding_problems",
        ["assessment_id"],
    )
    op.create_index(
        "ix_assessment_coding_problems_coding_problem_id",
        "assessment_coding_problems",
        ["coding_problem_id"],
    )

    op.create_table(
        "attempt_code_answers",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "attempt_id",
            sa.Integer(),
            sa.ForeignKey("assessment_attempts.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "coding_problem_id",
            sa.Integer(),
            sa.ForeignKey("coding_problems.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("source_code", sa.Text(), nullable=False, server_default=""),
        sa.Column("passed_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("total_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("marks_awarded", sa.Float(), nullable=True),
        sa.Column("results_json", sa.Text(), nullable=False, server_default="[]"),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("execution_ms", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("attempt_id", "coding_problem_id", name="uq_attempt_code_problem"),
    )
    op.create_index(
        "ix_attempt_code_answers_attempt_id",
        "attempt_code_answers",
        ["attempt_id"],
    )
    op.create_index(
        "ix_attempt_code_answers_coding_problem_id",
        "attempt_code_answers",
        ["coding_problem_id"],
    )


def downgrade() -> None:
    op.drop_table("attempt_code_answers")
    op.drop_table("assessment_coding_problems")
