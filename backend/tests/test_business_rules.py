"""Automated verification tests for AIStudyLab business rules.

Uses an isolated temporary SQLite database via SQLAlchemy so tests can run cleanly
anywhere (CI or local machine without needing a live Postgres server). PostgreSQL
compatibility is enforced via standard SQLAlchemy constraints, enums, and Alembic migration 0001.
"""
from __future__ import annotations

import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

# Configure isolated test DB BEFORE importing app modules
_tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_tmp_db.close()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp_db.name}"
os.environ["SECRET_KEY"] = "test-secret-key-for-pytest-only-123456"
os.environ["NVIDIA_API_KEY"] = ""
os.environ["SEED_DEMO_DATA"] = "true"

from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import select  # noqa: E402

from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import (  # noqa: E402
    Assessment,
    AssessmentAttempt,
    AssessmentStatus,
    Question,
    QuestionStatus,
    Recommendation,
)
from app.seed import seed_database  # noqa: E402
from app.services.ai_service import _extract_json_array, _normalize_question_item  # noqa: E402


@pytest.fixture(scope="module")
def client():
    Base.metadata.create_all(bind=engine)
    seed_database()
    with TestClient(app) as c:
        yield c
    Base.metadata.drop_all(bind=engine)
    engine.dispose()
    try:
        os.unlink(_tmp_db.name)
    except OSError:
        pass


def login_token(client: TestClient, email: str, password: str) -> dict[str, str]:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_health_endpoint(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    body = res.json()
    assert body["database"] == "connected"
    assert body["ai_model"] == "nvidia/nemotron-3.5-super-vl-120b-a12b"


def test_rbac_blocks_unauthorized_roles(client: TestClient):
    student_hdr = login_token(client, "aarav.mehta@learnlens.demo", "StudyPass123!")
    assert client.get("/api/admin/users", headers=student_hdr).status_code == 403
    assert client.get("/api/questions", headers=student_hdr).status_code == 403
    assert client.get("/api/analytics/instructor/dashboard", headers=student_hdr).status_code == 403
    assert client.get("/api/reports/attempts.csv", headers=student_hdr).status_code == 403


def test_students_see_only_enrolled_courses(client: TestClient):
    # Meera is enrolled ONLY in CS304, NOT DS210 or CS201
    meera_hdr = login_token(client, "meera.iyer@learnlens.demo", "StudyPass123!")
    res = client.get("/api/courses", headers=meera_hdr)
    assert res.status_code == 200
    codes = [c["code"] for c in res.json()]
    assert codes == ["CS304"]

    # Trying to access DS210 directly returns 403
    admin_hdr = login_token(client, "riya.kapoor@learnlens.demo", "AdminPass123!")
    all_courses = client.get("/api/courses", headers=admin_hdr).json()
    ds210 = next(c for c in all_courses if c["code"] == "DS210")
    assert client.get(f"/api/courses/{ds210['id']}", headers=meera_hdr).status_code == 403
    assert client.get(f"/api/materials?course_id={ds210['id']}", headers=meera_hdr).status_code == 403


def test_only_approved_questions_can_be_published(client: TestClient):
    inst_hdr = login_token(client, "ananya.rao@learnlens.demo", "TeachPass123!")
    pending_qs = client.get("/api/questions?status=pending_review", headers=inst_hdr).json()
    assert len(pending_qs) > 0
    pq = pending_qs[0]

    # Attempting to attach a pending_review question to an assessment MUST fail with 400
    res = client.post(
        "/api/assessments",
        headers=inst_hdr,
        json={
            "course_id": pq["course_id"],
            "title": "Illegal Draft Test",
            "duration_minutes": 10,
            "passing_marks": 1,
            "questions": [{"question_id": pq["id"], "marks": 1}],
        },
    )
    assert res.status_code == 400
    assert "not approved" in res.json()["detail"].lower()


def test_timer_persists_no_duplicates_answers_hidden_and_recommendations(client: TestClient):
    aarav_hdr = login_token(client, "aarav.mehta@learnlens.demo", "StudyPass123!")
    assessments = client.get("/api/assessments", headers=aarav_hdr).json()

    # DS210 checkpoint has results_released=False and Aarav hasn't taken it yet
    ds_test = next(a for a in assessments if a["course_code"] == "DS210")
    assert ds_test["results_released"] is False

    # 1. Start attempt
    s1 = client.post(f"/api/attempts/assessments/{ds_test['id']}/start", headers=aarav_hdr)
    assert s1.status_code == 200, s1.text
    session1 = s1.json()
    assert len(session1["questions"]) == 3

    # Correct answers & explanations MUST NOT be present in active test payload
    for q in session1["questions"]:
        assert "correct_option" not in q
        assert "explanation" not in q

    # 2. Save one answer and verify refresh resumes same attempt & server timer
    first_q = session1["questions"][0]
    save_res = client.put(
        f"/api/attempts/{session1['attempt_id']}/answers",
        headers=aarav_hdr,
        json={"question_id": first_q["question_id"], "selected_option": "A"},  # Wrong on purpose (B is right)
    )
    assert save_res.status_code == 200

    s2 = client.post(f"/api/attempts/assessments/{ds_test['id']}/start", headers=aarav_hdr)
    assert s2.status_code == 200
    session2 = s2.json()
    assert session2["attempt_id"] == session1["attempt_id"]
    assert session2["started_at"] == session1["started_at"]
    assert session2["expires_at"] == session1["expires_at"]
    assert session2["questions"][0]["selected_option"] == "A"

    # 3. Submit attempt (all wrong/blank -> 0% < 50% triggers recommendation!)
    sub_res = client.post(
        f"/api/attempts/{session1['attempt_id']}/submit",
        headers=aarav_hdr,
        json={"answers": [{"question_id": first_q["question_id"], "selected_option": "A"}]},
    )
    assert sub_res.status_code == 200, sub_res.text
    unreleased = sub_res.json()

    # Correct answers, explanations, and scores MUST remain hidden because results_released=False
    assert unreleased["results_released"] is False
    assert unreleased["score"] is None
    assert unreleased["percentage"] is None
    assert unreleased["recommendations"] == []
    for q in unreleased["questions"]:
        assert q["correct_option"] is None
        assert q["explanation"] is None
        assert q["is_correct"] is None

    # Unreleased assessment recommendations MUST NOT leak via /api/recommendations, dashboard, or report count
    recs_before = client.get("/api/recommendations", headers=aarav_hdr)
    assert recs_before.status_code == 200
    assert all(r["assessment_id"] != ds_test["id"] for r in recs_before.json())
    assert all(r["topic"].lower() != "model evaluation" for r in recs_before.json())

    dash_before = client.get("/api/analytics/student/dashboard", headers=aarav_hdr).json()
    assert all(r["assessment_id"] != ds_test["id"] for r in dash_before["recommendations"])

    report_before = client.get("/api/analytics/student/report", headers=aarav_hdr).json()
    assert report_before["active_recommendations_count"] == len(recs_before.json())

    # Attempting to dismiss an unreleased recommendation by ID must return 404
    with SessionLocal() as db:
        hidden_rec = db.scalar(
            select(Recommendation).where(Recommendation.assessment_id == ds_test["id"]).limit(1)
        )
        assert hidden_rec is not None
        hidden_rec_id = hidden_rec.id
    assert (
        client.post(f"/api/recommendations/{hidden_rec_id}/dismiss", headers=aarav_hdr).status_code
        == 404
    )

    # 4. Duplicate submission MUST be blocked with 409 Conflict
    dup = client.post(
        f"/api/attempts/{session1['attempt_id']}/submit",
        headers=aarav_hdr,
        json={"answers": []},
    )
    assert dup.status_code == 409

    # Restarting after submission MUST also return 409
    restart = client.post(f"/api/attempts/assessments/{ds_test['id']}/start", headers=aarav_hdr)
    assert restart.status_code == 409

    # 5. Once instructor/admin releases results, score, answers & <50% recommendation appear!
    admin_hdr = login_token(client, "riya.kapoor@learnlens.demo", "AdminPass123!")
    rel = client.patch(
        f"/api/assessments/{ds_test['id']}",
        headers=admin_hdr,
        json={"results_released": True},
    )
    assert rel.status_code == 200

    res_after = client.get(f"/api/attempts/{session1['attempt_id']}/result", headers=aarav_hdr)
    assert res_after.status_code == 200
    released = res_after.json()
    assert released["results_released"] is True
    assert released["percentage"] == 0.0
    assert released["passed"] is False
    assert released["questions"][0]["correct_option"] in {"A", "B", "C", "D"}
    assert len(released["recommendations"]) >= 1
    assert released["recommendations"][0]["score_percentage"] < 50.0


def test_duplicate_recommendations_are_deduplicated_and_dismissed_together(client: TestClient):
    aarav_hdr = login_token(client, "aarav.mehta@learnlens.demo", "StudyPass123!")
    aarav_id = client.get("/api/auth/me", headers=aarav_hdr).json()["id"]
    with SessionLocal() as db:
        existing = db.scalar(
            select(Recommendation)
            .where(
                Recommendation.student_id == aarav_id,
                Recommendation.assessment_id.is_not(None),
                Recommendation.is_dismissed.is_(False),
            )
            .limit(1)
        )
        assert existing is not None
        # Insert a duplicate row with different casing/whitespace for the exact same student, course & topic
        dup_rec = Recommendation(
            student_id=existing.student_id,
            course_id=existing.course_id,
            assessment_id=existing.assessment_id,
            attempt_id=existing.attempt_id,
            material_id=existing.material_id,
            topic=f"  {existing.topic.lower()}  ",
            score_percentage=existing.score_percentage,
            message="Duplicate recommendation message that should be deduplicated.",
            ai_generated=False,
            is_dismissed=False,
        )
        db.add(dup_rec)
        db.commit()
        student_id = existing.student_id
        course_id = existing.course_id
        norm_topic = existing.topic.strip().lower()

    recs = client.get("/api/recommendations", headers=aarav_hdr).json()
    matching = [
        r for r in recs if r["course_id"] == course_id and r["topic"].strip().lower() == norm_topic
    ]
    assert len(matching) == 1, f"Expected deduplicated single recommendation, got {matching}"

    dash = client.get("/api/analytics/student/dashboard", headers=aarav_hdr).json()
    dash_matching = [
        r
        for r in dash["recommendations"]
        if r["course_id"] == course_id and r["topic"].strip().lower() == norm_topic
    ]
    assert len(dash_matching) == 1

    # Dismissing the visible card should also clear older duplicates for that same topic
    dis = client.post(f"/api/recommendations/{matching[0]['id']}/dismiss", headers=aarav_hdr)
    assert dis.status_code == 200
    after_recs = client.get("/api/recommendations", headers=aarav_hdr).json()
    assert all(
        not (r["course_id"] == course_id and r["topic"].strip().lower() == norm_topic)
        for r in after_recs
    )


def test_real_analytics_and_csv_exports(client: TestClient):
    inst_hdr = login_token(client, "ananya.rao@learnlens.demo", "TeachPass123!")
    dash = client.get("/api/analytics/instructor/dashboard", headers=inst_hdr)
    assert dash.status_code == 200
    body = dash.json()
    assert body["total_submissions"] >= 4
    assert body["pending_review_questions"] >= 2

    csv_att = client.get("/api/reports/attempts.csv", headers=inst_hdr)
    assert csv_att.status_code == 200
    assert "text/csv" in csv_att.headers["content-type"]
    assert "Aarav Mehta" in csv_att.text

    csv_top = client.get("/api/reports/topics.csv", headers=inst_hdr)
    assert csv_top.status_code == 200
    assert "Needs Attention (<50%)" in csv_top.text


def test_nemotron_json_parser_strips_think_blocks_and_fences():
    raw = """<think>Let me craft a clear BST question.</think>
```json
[
  {
    "prompt": "Average lookup in a balanced BST?",
    "option_a": "O(1)",
    "option_b": "O(log n)",
    "option_c": "O(n)",
    "option_d": "O(n^2)",
    "correct_option": "b",
    "explanation": "Balanced BST height is logarithmic.",
    "topic": "Trees",
    "difficulty": "easy"
  }
]
```"""
    items = _extract_json_array(raw)
    assert len(items) == 1
    norm = _normalize_question_item(items[0], "Trees", "easy")
    assert norm is not None
    assert norm["correct_option"] == "B"
    assert norm["difficulty"] == "easy"


def test_learnlens_demo_seed_matches_docs_and_is_idempotent(client: TestClient):
    from app.models import Assessment, Course, Enrollment, LessonProgress, User
    from app.seed import seed_database

    # 1. All 3 @learnlens.demo evaluator accounts work on a fresh install
    admin_hdr = login_token(client, "admin@learnlens.demo", "AdminPass123!")
    inst_hdr = login_token(client, "instructor@learnlens.demo", "TeachPass123!")
    stu_hdr = login_token(client, "student@learnlens.demo", "StudyPass123!")

    assert client.get("/api/auth/me", headers=admin_hdr).json()["full_name"] == "Elena Brooks"
    assert client.get("/api/auth/me", headers=inst_hdr).json()["full_name"] == "Aditi Menon"
    assert client.get("/api/auth/me", headers=stu_hdr).json()["full_name"] == "Aanya Kulkarni"

    # 2. Enrollment isolation: Aanya sees ONLY LL101 and gets 403 on LL202
    courses = client.get("/api/courses", headers=stu_hdr).json()
    assert [c["code"] for c in courses] == ["LL101"]
    ll101_id = courses[0]["id"]
    with SessionLocal() as db:
        ll202 = db.scalar(select(Course).where(Course.code == "LL202"))
        assert ll202 is not None
        ll202_id = ll202.id
    assert client.get(f"/api/courses/{ll202_id}", headers=stu_hdr).status_code == 403

    # 3. Real analytics trend (25% -> 75% -> 100%) and single <50% Arrays & Hashing recommendation
    dash = client.get("/api/analytics/student/dashboard", headers=stu_hdr).json()
    trend_scores = [p["percentage"] for p in sorted(dash["recent_results"], key=lambda x: x["submitted_at"])]
    assert trend_scores == [25.0, 75.0, 100.0], f"Unexpected trend scores: {trend_scores}"
    recs = client.get("/api/recommendations", headers=stu_hdr).json()
    assert len(recs) == 1
    assert recs[0]["topic"] == "Arrays & Hashing"
    assert recs[0]["score_percentage"] == 25.0

    # 4. Curriculum: 3 chapters, 5 lessons, 2 completed
    curr = client.get(f"/api/curriculum/courses/{ll101_id}", headers=stu_hdr).json()
    assert len(curr["chapters"]) == 3
    assert curr["lessons_count"] == 5
    assert curr["completed_count"] == 2
    with SessionLocal() as db:
        user_count_before = len(db.scalars(select(User)).all())
        course_count_before = len(db.scalars(select(Course)).all())
        enrollment_count_before = len(db.scalars(select(Enrollment)).all())
        assessment_count_before = len(db.scalars(select(Assessment)).all())
        progress_count_before = len(db.scalars(select(LessonProgress)).all())

    # 5. Midterm is untaken and results_released is False
    assessments = client.get(f"/api/assessments?course_id={ll101_id}", headers=stu_hdr).json()
    midterm = next(a for a in assessments if a["title"] == "Midterm: Python & Algorithms")
    assert midterm["results_released"] is False
    assert midterm["my_attempt"] is None

    # 6. Pending AI draft MCQs exist for Aditi Menon to review
    pending = client.get(
        f"/api/questions?course_id={ll101_id}&status=pending_review", headers=inst_hdr
    ).json()
    assert len(pending) == 2

    # 7. Re-running seed_database() is strictly idempotent (zero duplicates!)
    seed_database()
    with SessionLocal() as db:
        assert len(db.scalars(select(User)).all()) == user_count_before
        assert len(db.scalars(select(Course)).all()) == course_count_before
        assert len(db.scalars(select(Enrollment)).all()) == enrollment_count_before
        assert len(db.scalars(select(Assessment)).all()) == assessment_count_before
        assert len(db.scalars(select(LessonProgress)).all()) == progress_count_before
