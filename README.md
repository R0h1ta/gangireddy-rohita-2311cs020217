# LearnLens — Student Learning & Performance Analytics Platform

> **See learning clearly.**  
> **Author:** Gangireddy Rohita · **Roll Number:** `2311CS020217`

LearnLens is a full-stack, mobile-responsive learning and analytics platform built with **strictly Python (FastAPI)** on the backend, **React + TypeScript** on the frontend, **PostgreSQL (Neon)** for persistence, and **NVIDIA Build AI** for course-grounded assistance.

## Live App & Links

- **Live Web App (Vercel):** https://aistudylab.vercel.app
- **Backend API (Render):** https://gangireddy-rohita-2311cs020217.onrender.com
- **Interactive API Docs (Swagger):** https://gangireddy-rohita-2311cs020217.onrender.com/docs
- **Health Check:** https://gangireddy-rohita-2311cs020217.onrender.com/api/health

*(Evaluators need no API keys — AI features run server-side on Render.)*

---

## Evaluator Test Logins (`@learnlens.demo`)

These clean demo accounts are pre-populated and selectable right on the sign-in screen:

| Role | Name | Email | Password |
| --- | --- | --- | --- |
| **Student** | Aanya Kulkarni | `student@learnlens.demo` | `StudyPass123!` |
| **Instructor** | Aditi Menon | `instructor@learnlens.demo` | `TeachPass123!` |
| **Admin** | Elena Brooks | `admin@learnlens.demo` | `AdminPass123!` |

### What to explore with these logins
- **Student (`Aanya Kulkarni`)**
  - Enrolled strictly in **`LL101 — Python & Algorithmic Thinking`** (attempting `LL202` or other courses returns `403`).
  - **Learning Improvement chart** shows a real chronological upward trend across 3 released quizzes (`25% → 75% → 100%`, **`+75% overall`**).
  - Active `<50%` **Study Alert** for *Arrays & Hashing* links straight to course notes and the **AI Study Tutor**.
  - **`Midterm: Python & Algorithms`** is untaken and has `results_released = false` — take it live in **mandatory fullscreen** (try refreshing to confirm timer continuity, and verify answers stay hidden until released!).
  - **Course Curriculum:** 3 structured chapters with modules, linked notes, coding practice, and saved progress.
  - **AI Study Assistant:** Course-grounded tutor with persistent **Saved Chats** (blocked `403` during active timed exams).
  - **Live Classes:** Join the upcoming `LL101` session with persistent real-time Q&A chat.
- **Instructor (`Aditi Menon`)**
  - Manages **`LL101`** & **`LL202`**: **Course Curriculum Builder**, **AI Notes Creator** (exports styled **PDFs**), unified **Assessments & Exams** hub (MCQs + Python coding problems together, deadlines & **Extend Deadline**), pending AI draft questions ready for approval, **Live Classes** (`Go Live` + Q&A moderation), **Calendar**, and CSV reports.
- **Admin (`Elena Brooks`)**
  - Platform-wide KPIs, **User Management** with **Bulk CSV Import** (and auto-enrollment), **Courses & Enrolment**, clean campus **Calendar**, and **Blocked / Flagged Test Reset** controls.

---

## Mandatory Business Rules Verified (`pytest` 8/8)

| # | Rule | Enforcement |
| --- | --- | --- |
| 1 | Students access only enrolled courses | `ensure_course_access()` returns `403` across courses, materials, curriculum, calendar, live classes, assessments, and AI tutor |
| 2 | Timer survives page refresh | Server-side `expires_at` on `assessment_attempts` resumes exact remaining time & saved answers |
| 3 | No duplicate assessment submissions | Enforced via `409 Conflict` and DB `UNIQUE(assessment_id, student_id)` |
| 4 | Correct answers hidden until release | Active exams omit keys/explanations/hidden tests; unreleased scores, answers, and **recommendations** stay hidden |
| 5 | AI questions require approval | Drafts start as `pending_review`; publishing unapproved MCQs or coding problems returns `400` |
| 6 | Analytics from real DB records | Live SQL aggregations across dashboards, progress trend chart, overall report, and CSV exports |
| 7 | `<50%` topic recommendations | Auto-generated (and deduplicated per course + topic) with direct links to notes and AI Tutor |

---

## Core & Bonus Features

- **Structured Course Curriculum:** Chapters → Modules → Lessons (`Reading`, `Video`, `Resource`, `Practice`) with per-student completion tracking and 1-click **Auto-Organize Existing Notes**.
- **Mixed Assessments (MCQs + Coding):** Combine approved MCQs and Python coding problems inside one timed exam with editable marks, deadlines, and **Extend Deadline**.
- **Fullscreen Exam Mode & Tab-Switch Guard:** Distraction-free exam screen (no sidebar/header), mandatory fullscreen gate, debounced warnings (`3/3` auto-submit), exact block reason saved for Admin review, and Admin **Reset Test** for blocked/flagged attempts.
- **CodeSpaces & Python IDE:** Lazy-loaded Monaco Editor with safe `python -I` AST-validated execution (3s timeout, no Docker).
- **AI Notes & Styled PDFs:** Rich Markdown study handouts rendered in-app and exported as branded LearnLens PDFs via **ReportLab**.
- **Student AI Study Tutor:** Course-grounded chat with persistent **Saved Chats** (`assistant_threads` / `assistant_messages`), blocked during active exams.
- **Live Classes & Q&A Chat:** Built-in Jitsi video room embed (or custom Meet/Zoom/YouTube link) paired with persistent real-time Q&A chat (`Mark as Question` & `Mark Answered`).
- **Academic Calendar:** Role-scoped events synced automatically with assessment due dates (clean campus view by default for Admin).
- **Bulk CSV User Import:** Admin can upload a CSV to create users and auto-enroll students into multiple courses in one step.
- **Graceful Cold-Start Handling:** Silent login pre-warm ping, request timeouts, friendly wake-up status, and session-safe retry handling.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS 3, Recharts, Monaco Editor, Lucide Icons, Lexend font |
| **Backend** | Python, FastAPI (94 REST endpoints across 15 routers), Pydantic v2 |
| **Database** | PostgreSQL 16 (Neon), SQLAlchemy 2.0, Alembic migrations (`0001`–`0012`) |
| **Auth** | PyJWT + bcrypt with RBAC & enrollment guards |
| **AI** | NVIDIA Build API (`nvidia/nemotron-3.5-super-vl-120b-a12b`) via `httpx` |
| **Documents & Video** | pypdf, python-docx, ReportLab (PDF), Jitsi Meet embed |
| **Testing** | pytest (8/8 passing) |
| **Deployment** | Vercel (frontend) + Render (backend) + Neon (PostgreSQL) — no Docker |

---

## Local Setup

### 1. Backend (FastAPI)

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate

pip install -r requirements.txt
copy .env.example .env   # macOS/Linux: cp .env.example .env
```

Set `DATABASE_URL`, `SECRET_KEY`, and `NVIDIA_API_KEY` inside `backend/.env` (never commit `.env`), then run:

```bash
alembic upgrade head
python -m app.seed
python -m app.seed_codespaces
uvicorn app.main:app --reload --port 8000
```

Run automated tests:

```bash
pytest -v
```

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.
