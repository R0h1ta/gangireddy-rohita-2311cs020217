# AI Usage Declaration

## 1. AI Inside the Application (Runtime Features)

AIStudyLab integrates the **NVIDIA Hosted API** (`https://integrate.api.nvidia.com/v1`) with model **`nvidia/nemotron-3.5-super-vl-120b-a12b`** (configured via `NVIDIA_MODEL`; replaces `nvidia/nemotron-3-super-120b-a12b`, which returned `HTTP 410 Gone` after its Oct 3, 2026 EOL) strictly for educational content assistance:

1. **Draft MCQ Generation:** Generates multiple-choice questions from an instructor-provided topic/difficulty and/or extracted text from uploaded learning materials (including automatically on upload). Every generated question is saved as `pending_review` and **cannot** be published until an instructor reviews and approves it.
2. **Explanations:** Generates concise explanations for approved/draft MCQs when requested by instructors.
3. **Personalized Study Recommendations:** When a student scores strictly below 50% on a topic (in MCQs or CodeSpaces), AI optionally enriches the study tip linked to relevant course material.
4. **CodeSpaces Coding Problems:** Generates Python problem statements, constraints, worked examples, starter code, visible & hidden test cases, and a reference solution that is auto-verified before instructor approval.
5. **Teacher AI Notes Assistant:** Drafts and refines structured Markdown study notes from instructor instructions for any course topic/chapter.
6. **Student AI Study Assistant:** Course-grounded chat tutor answering questions from enrolled course materials and `<50%` weak topics (strictly blocked during active timed assessments).

**What AI does NOT do:**
- AI does **not** grade student submissions. All grading is 100% deterministic server-side Python logic comparing selected options against the approved answer key stored in PostgreSQL.
- AI does **not** decide pass/fail status, compute analytics statistics, or enforce access permissions.

## 2. AI During Software Development

This project was built with assistance from an AI coding assistant (Google Antigravity) for:
- Scaffolding FastAPI routers, SQLAlchemy 2.0 models, Alembic migrations, and React + TypeScript UI components.
- Designing responsive Tailwind layouts matching the required color palette (`#1F2A5C`, `#F2B632`, `#F4F6FB`) and Lexend typography.
- Drafting documentation (`README.md`, `REQUIREMENTS_CHECKLIST.md`, `KNOWN_LIMITATIONS.md`).

All generated code, database constraints, security rules, and API behaviors are reviewed, verified, and understood by the assignment author.
