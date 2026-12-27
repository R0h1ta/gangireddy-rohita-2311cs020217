"""Idempotent demo seeder for AIStudyLab CodeSpaces."""
from __future__ import annotations

import json
from datetime import datetime, timezone

from sqlalchemy import select

from app.database import SessionLocal
from app.models import (
    CodingProblem,
    CodingTestCase,
    Course,
    DifficultyLevel,
    QuestionSource,
    QuestionStatus,
)


def seed_codespaces() -> None:
    db = SessionLocal()
    try:
        cs201 = db.scalar(select(Course).where(Course.code == "CS201"))
        ds210 = db.scalar(select(Course).where(Course.code == "DS210"))
        if not cs201:
            print("Courses not seeded yet; run `python -m app.seed` first.")
            return

        if db.scalar(select(CodingProblem).where(CodingProblem.course_id == cs201.id).limit(1)):
            print("CodeSpaces demo problems already present; skipping.")
            return

        now = datetime.now(timezone.utc)

        # 1. Two Sum (CS201 - Approved)
        p1 = CodingProblem(
            course_id=cs201.id,
            title="Two Sum Indices",
            topic="Arrays & Hash Maps",
            difficulty=DifficultyLevel.EASY,
            description=(
                "Given a list of integers `nums` and an integer `target`, return the indices `[i, j]` "
                "(with `i < j`) of the two numbers such that they add up to `target`.\n\n"
                "You may assume each input has exactly one valid solution and you may not use the same element twice."
            ),
            constraints="- 2 <= len(nums) <= 10^4\n- -10^9 <= nums[i], target <= 10^9\n- Return indices in ascending order [i, j].",
            examples_json=json.dumps([
                {
                    "input": "nums = [2, 7, 11, 15], target = 9",
                    "output": "[0, 1]",
                    "explanation": "nums[0] + nums[1] = 2 + 7 = 9.",
                },
                {
                    "input": "nums = [3, 2, 4], target = 6",
                    "output": "[1, 2]",
                    "explanation": "nums[1] + nums[2] = 2 + 4 = 6.",
                },
            ]),
            language="python",
            function_name="two_sum",
            starter_code=(
                "def two_sum(nums: list[int], target: int) -> list[int]:\n"
                "    \"\"\"Return ascending indices [i, j] such that nums[i] + nums[j] == target.\"\"\"\n"
                "    # Write your solution here\n"
                "    pass\n"
            ),
            reference_solution=(
                "def two_sum(nums: list[int], target: int) -> list[int]:\n"
                "    seen = {}\n"
                "    for i, val in enumerate(nums):\n"
                "        need = target - val\n"
                "        if need in seen:\n"
                "            return [seen[need], i]\n"
                "        seen[val] = i\n"
                "    return []\n"
            ),
            source=QuestionSource.AI,
            status=QuestionStatus.APPROVED,
            created_by=cs201.instructor_id,
            reviewed_by=cs201.instructor_id,
            reviewed_at=now,
        )
        db.add(p1)
        db.flush()
        for idx, (inp, exp, hid) in enumerate([
            ([[2, 7, 11, 15], 9], [0, 1], False),
            ([[3, 2, 4], 6], [1, 2], False),
            ([[3, 3], 6], [0, 1], True),
            ([[-1, -2, -3, -4, -5], -8], [2, 4], True),
            ([[0, 4, 3, 0], 0], [0, 3], True),
            ([[10, 20, 30, 50, 70], 80], [2, 3], True),
        ], start=1):
            db.add(CodingTestCase(problem_id=p1.id, input_json=json.dumps(inp), expected_json=json.dumps(exp), is_hidden=hid, position=idx))

        # 2. Valid Parentheses (CS201 - Approved)
        p2 = CodingProblem(
            course_id=cs201.id,
            title="Balanced Brackets Checker",
            topic="Stacks & Strings",
            difficulty=DifficultyLevel.MEDIUM,
            description=(
                "Given a string `s` containing only the characters `'('`, `')'`, `'{'`, `'}'`, `'['`, and `']'`, "
                "return `True` if the input string has valid, properly nested brackets, and `False` otherwise."
            ),
            constraints="- 0 <= len(s) <= 10^4\n- An empty string is considered balanced (True).",
            examples_json=json.dumps([
                {
                    "input": 's = "({[]})"',
                    "output": "True",
                    "explanation": "Every opening bracket is closed in the exact reverse order.",
                },
                {
                    "input": 's = "([)]"',
                    "output": "False",
                    "explanation": "Brackets cross over each other and are improperly nested.",
                },
            ]),
            language="python",
            function_name="is_valid_brackets",
            starter_code=(
                "def is_valid_brackets(s: str) -> bool:\n"
                "    \"\"\"Return True if brackets in s are balanced and properly nested.\"\"\"\n"
                "    # Write your solution here\n"
                "    pass\n"
            ),
            reference_solution=(
                "def is_valid_brackets(s: str) -> bool:\n"
                "    pairs = {')': '(', ']': '[', '}': '{'}\n"
                "    stack = []\n"
                "    for ch in s:\n"
                "        if ch in pairs:\n"
                "            if not stack or stack.pop() != pairs[ch]:\n"
                "                return False\n"
                "        elif ch in ('(', '[', '{'):\n"
                "            stack.append(ch)\n"
                "    return len(stack) == 0\n"
            ),
            source=QuestionSource.AI,
            status=QuestionStatus.APPROVED,
            created_by=cs201.instructor_id,
            reviewed_by=cs201.instructor_id,
            reviewed_at=now,
        )
        db.add(p2)
        db.flush()
        for idx, (inp, exp, hid) in enumerate([
            (["({[]})"], True, False),
            (["([)]"], False, False),
            ([""], True, True),
            (["((("], False, True),
            (["()[]{}"], True, True),
            (["]"], False, True),
        ], start=1):
            db.add(CodingTestCase(problem_id=p2.id, input_json=json.dumps(inp), expected_json=json.dumps(exp), is_hidden=hid, position=idx))

        # 3. F1 Score Calculator (DS210 - Pending Review for Instructor Demo!)
        if ds210:
            p3 = CodingProblem(
                course_id=ds210.id,
                title="Binary Classification F1 Score",
                topic="Model Evaluation",
                difficulty=DifficultyLevel.EASY,
                description=(
                    "Given integers `tp` (true positives), `fp` (false positives), and `fn` (false negatives), "
                    "compute the F1 score rounded to 4 decimal places.\n\n"
                    "If both precision + recall are 0 (i.e., `tp == 0`), return `0.0`."
                ),
                constraints="- tp, fp, fn >= 0\n- Return a float rounded to 4 decimal places.",
                examples_json=json.dumps([
                    {
                        "input": "tp = 8, fp = 2, fn = 4",
                        "output": "0.7273",
                        "explanation": "Precision = 0.8, Recall = 0.6667, F1 = 2*P*R/(P+R) = 0.7273.",
                    },
                    {
                        "input": "tp = 0, fp = 5, fn = 3",
                        "output": "0.0",
                        "explanation": "No true positives means F1 score is 0.0.",
                    },
                ]),
                language="python",
                function_name="f1_score",
                starter_code=(
                    "def f1_score(tp: int, fp: int, fn: int) -> float:\n"
                    "    \"\"\"Compute F1 score rounded to 4 decimal places.\"\"\"\n"
                    "    # Write your solution here\n"
                    "    pass\n"
                ),
                reference_solution=(
                    "def f1_score(tp: int, fp: int, fn: int) -> float:\n"
                    "    denom = 2 * tp + fp + fn\n"
                    "    if denom == 0 or tp == 0:\n"
                    "        return 0.0\n"
                    "    return round((2 * tp) / denom, 4)\n"
                ),
                source=QuestionSource.AI,
                status=QuestionStatus.PENDING_REVIEW,
                created_by=ds210.instructor_id,
            )
            db.add(p3)
            db.flush()
            for idx, (inp, exp, hid) in enumerate([
                ([8, 2, 4], 0.7273, False),
                ([0, 5, 3], 0.0, False),
                ([10, 0, 0], 1.0, True),
                ([0, 0, 0], 0.0, True),
                ([5, 5, 5], 0.5, True),
            ], start=1):
                db.add(CodingTestCase(problem_id=p3.id, input_json=json.dumps(inp), expected_json=json.dumps(exp), is_hidden=hid, position=idx))

        db.commit()
        print("CodeSpaces demo problems seeded successfully!")
    finally:
        db.close()


if __name__ == "__main__":
    seed_codespaces()
