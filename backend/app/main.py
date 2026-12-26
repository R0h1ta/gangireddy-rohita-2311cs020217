from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from app.config import get_settings
from app.database import engine
from app.routers import (
    admin,
    analytics,
    assessments,
    assistant,
    attempts,
    auth,
    calendar,
    codespace,
    courses,
    curriculum,
    live_classes,
    materials,
    questions,
    recommendations,
    reports,
)

settings = get_settings()

app = FastAPI(
    title="AIStudyLab API",
    description="Student Learning and Performance Analytics Platform (FastAPI + PostgreSQL + NVIDIA Nemotron AI)",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition"],
)

app.include_router(auth.router)
app.include_router(admin.router)
app.include_router(courses.router)
app.include_router(materials.router)
app.include_router(questions.router)
app.include_router(assessments.router)
app.include_router(attempts.router)
app.include_router(analytics.router)
app.include_router(recommendations.router)
app.include_router(reports.router)
app.include_router(codespace.router)
app.include_router(assistant.router)
app.include_router(calendar.router)
app.include_router(curriculum.router)
app.include_router(live_classes.router)


@app.get("/")
def root() -> dict:
    return {
        "name": "AIStudyLab API",
        "status": "running",
        "docs": "/docs",
    }


@app.get("/api/health")
def health_check() -> dict:
    db_ok = False
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
            db_ok = True
    except Exception:
        db_ok = False

    return {
        "status": "ok" if db_ok else "degraded",
        "database": "connected" if db_ok else "unreachable",
        "ai_configured": settings.ai_configured,
        "ai_model": settings.nvidia_model,
    }
