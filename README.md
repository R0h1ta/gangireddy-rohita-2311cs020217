# LearnLens — Student Learning & Performance Analytics Platform
> **See learning clearly.**
> 
> **Author:** Gangireddy Rohita
> **Roll Number:** 2311CS020217 
> **Submission:** DIGIT IT Internship Technical Assignment

LearnLens is a responsive full-stack learning and performance analytics platform that enables administrators to manage academic operations, instructors to create and review AI-assisted assessments, and students to learn, attempt assessments, track their progress and receive personalized recommendations.

The application uses a **Python (FastAPI) backend**, **React + TypeScript frontend**, **PostgreSQL (Neon)** for persistence, and **NVIDIA NIM APIs** for AI-assisted learning.


## Live App & Links

- **Live Web App (Vercel):** https://aistudylab.vercel.app
- **Backend API (Render):** https://gangireddy-rohita-2311cs020217.onrender.com
- **Interactive API Docs (Swagger):** https://gangireddy-rohita-2311cs020217.onrender.com/docs
- **Health Check:** https://gangireddy-rohita-2311cs020217.onrender.com/api/health



---

## Evaluator Test Logins 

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
| **Backend** | Python, FastAPI , Pydantic v2, REST APIs |
| **Database** | PostgreSQL 16 (Neon), SQLAlchemy 2.0, Alembic migrations (`0001`–`0012`) |
| **Auth** | PyJWT + bcrypt with RBAC & enrollment guards |
| **AI** | NVIDIA NIM (NVIDIA Inference Microservices) APIs via NVIDIA API Catalog, `httpx` |
| **Documents & Video** | pypdf, python-docx, ReportLab (PDF), Jitsi Meet embed |
| **Testing** | pytest |
| **Deployment** | Vercel (frontend) + Render (backend) + Neon (PostgreSQL) — no Docker |

---

## System Architecture

```mermaid
flowchart LR
    U["Admin / Instructor / Student"] --> F["React + TypeScript frontend"]
    F -->|"REST API and JWT"| B["FastAPI backend"]
    B --> A["Authentication and access control"]
    B --> C["Courses and materials"]
    B --> Q["Question bank and assessments"]
    B --> P["Grading and analytics"]
    B --> T["AI tutor and generation"]
    B --> D[("PostgreSQL / Neon")]
    T --> N["NVIDIA NIM APIs"]
    Q --> D
    P --> D
```

The React client handles role-specific navigation, forms, interactive dashboards and assessment presentation. The FastAPI backend owns authentication, authorization, enrolment checks, question approval, attempt timing, grading, result release and analytics. PostgreSQL stores persistent academic records. AI inference requests are issued server-side, keeping the model API key out of the browser.

### Database Design

Core logical relationships:

| Entity | Purpose |
| --- | --- |
| Users | Stores users, role, authentication and account status |
| Courses and enrolments | Connect instructors and enrolled students to courses |
| Chapters, modules, lessons, materials | Organizes course content and learning resources |
| Questions / coding problems | Stores assessment items, answer keys, test cases and review status |
| Assessments | Stores course, selected questions, marks, duration, publication and release settings |
| Assessment attempts and answers | Records per-student attempt, expiry time, responses, marks and status |
| Recommendations | Stores targeted study guidance derived from topic performance |
| Lesson progress | Records student completion of learning content |
| Assistant threads and messages | Stores persistent study conversations |
| Live classes and Q&A | Stores scheduled classes and related interactions |

Each assessment attempt is associated with a student and assessment. A database-level uniqueness constraint on `(assessment_id, student_id)` prevents multiple simultaneous or completed attempts for the same assessment. The administrator reset workflow provides controlled retakes.

## Local Installation and Execution

### Prerequisites

- Python and pip.
- Node.js and npm.
- A PostgreSQL database (local or hosted, such as Neon or Supabase).
- An NVIDIA API Catalog key for locally running AI features.

Clone this repository using the GitHub **Code** button and open its root directory. Use a **separate development database**, not the deployed evaluation database.

### 1. Backend (FastAPI)

**Windows PowerShell**

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

**macOS/Linux**

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
cp .env.example .env
```

Configure the following environment variables in `backend/.env` using your own development values:

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string |
| `SECRET_KEY` | Secret used for JWT signing and verification |
| `NVIDIA_API_KEY` | Server-side NVIDIA API authentication |

Refer to the repository's `.env.example` for any other required settings. Do not commit `.env` to version control.

Initialize the database and seed demonstration records:

```bash
alembic upgrade head
python -m app.seed
python -m app.seed_codespaces
```

Run these seed commands only against a development or disposable demonstration database.

Start the backend:

```bash
uvicorn app.main:app --reload --port 8000
```

Local API: `http://localhost:8000`  
Swagger UI: `http://localhost:8000/docs`

### 2. Frontend (React + Vite)

Open a second terminal from the repository root:

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. If your local frontend requires an API base URL configuration, use the frontend environment template and point it to `http://localhost:8000`.

To use the live deployed application, no local installation or personal API key is necessary.

