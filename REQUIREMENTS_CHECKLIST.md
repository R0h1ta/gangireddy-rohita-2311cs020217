# AIStudyLab — Requirement Checklist

| # | Requirement | Status | Implementation Notes |
| --- | --- | --- | --- |
| 1 | React + TypeScript frontend | Done | Vite + React 18 + TypeScript + Tailwind CSS (`frontend/`) |
| 2 | Python FastAPI backend (no other backend) | Done | Sole backend in `backend/app/main.py` |
| 3 | PostgreSQL database | Done | SQLAlchemy 2.0 + Alembic migrations `0001`–`0007` + `psycopg` v3 |
| 4 | NVIDIA hosted API (via env vars) | Done | `backend/app/services/ai_service.py` reads `NVIDIA_API_KEY`, `NVIDIA_BASE_URL`, `NVIDIA_MODEL` (`nvidia/nemotron-3.5-super-vl-120b-a12b`, replacing EOL `nemotron-3-super-120b-a12b`) |
| 5 | Role-based access (Admin, Instructor, Student) | Done | JWT auth + `require_roles()` + `ensure_course_access()` on backend & protected React routes |
| 6 | Admin manages students, instructors, courses, enrolments | Done | `/api/admin/users`, `/api/courses`, `/api/courses/{id}/enrollments`, Admin UI pages |
| 7 | Instructor uploads materials, creates assessments, reviews AI Qs, views performance | Done | Materials upload, Question Bank review queue, Assessment Setup, Instructor Analytics |
| 8 | Student accesses materials, takes timed tests, tracks progress | Done | Enrolled courses/materials viewer, Timed Test screen, Result screen, Student Dashboard |
| 9 | AI MCQs from topic, difficulty, or uploaded material | Done | `POST /api/questions/generate` |
| 10 | Automatic AI MCQ generation on material upload | Done | `POST /api/materials/upload` extracts PDF/DOCX/TXT/MD text and saves `pending_review` drafts |
| 11 | Instructor selects, edits, approves before publishing | Done | Edit modal, single & bulk approve/reject; publishing enforces `status == approved` |
| 12 | MCQ tests with configurable duration & passing marks | Done | Duration (minutes) & passing marks validated in backend & DB `CHECK` constraints |
| 13 | Deterministic server-side grading against approved key | Done | `backend/app/services/grading_service.py`; AI never grades tests |
| 14 | AI-assisted learning and assessment generation | Done | NVIDIA NIM APIs support question generation, explanations, study notes, coding problems, tutoring and personalized recommendations. Official grading is deterministic and does not use AI. || 15 | Student & instructor dashboards + topic-wise analysis | Done | Real SQL aggregations in `analytics_service.py` + Recharts visualizations |
| 16 | Search, filtering & CSV export | Done | Search/filters across users, courses, materials, questions, assessments; CSV export routes |
| 17 | **Rule:** Students see only enrolled courses | Done | Backend filters & blocks non-enrolled course/material/assessment access (`403`) |
| 18 | **Rule:** Timer based on server start time (survives refresh) | Done | `started_at` & `expires_at` stored in DB; client syncs using `server_time`; auto-save answers |
| 19 | **Rule:** No duplicate submissions (DB constraint) | Done | `UNIQUE(assessment_id, student_id)` on `assessment_attempts` + `409 Conflict` |
| 20 | **Rule:** Correct answers hidden until results released | Done | Safe student Pydantic schemas omit `correct_option`, `explanation`, scores until `results_released = true` |
| 21 | **Rule:** Only instructor-approved questions published | Done | Checked on create/update/publish in `assessments.py` and filtered on attempt fetch |
| 22 | **Rule:** All statistics from real DB records | Done | Zero hardcoded mock metrics; SQL `COUNT/AVG/SUM` aggregations |
| 23 | **Rule:** Topic score < 50% triggers recommendation | Done | Automatically generated in `finalize_and_grade_attempt()` linked to course materials |
| 24 | Responsive UI (desktop & mobile) + Navy `#1F2A5C`, Amber `#F2B632`, `#F4F6FB`, Lexend | Done | Tailwind theme + Google Font Lexend + mobile drawer + thumb-friendly timed test UI |
| 25 | Fictional demo data & logins for all 3 roles | Done | `backend/app/seed.py` (idempotent) |
| 26 | Never commit keys or passwords | Done | `.gitignore`, `.env.example`, env-only secrets |
| 27 | Deployment configs (Vercel + Render + Postgres) | Done | `render.yaml`, `frontend/vercel.json` |
| 28 | Docs (README, checklist, AI declaration, known limitations) | Done | All four markdown docs included in repo root |
| 29 | **Bonus:** Unified Assessments & Exams (MCQs + Coding together) + CodeSpaces | Done | `backend/app/routers/assessments.py`, `attempts.py`, `codespace.py`, `code_runner.py`, Monaco Editor IDE |
| 30 | **Bonus:** Teacher AI Notes Assistant & Student AI Study Tutor | Done | `backend/app/routers/assistant.py`, `MaterialsPage.tsx`, `StudentAssistantPage.tsx` (blocked `403` during active timed assessments) |
| 31 | **Bonus:** Dedicated Edit Profile page (`/profile`) & Overall Report | Done | Photo upload stored in Postgres (`avatar_url`), personal/education/skills fields, printable Overall Report |
