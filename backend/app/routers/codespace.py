from __future__ import annotations

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.dependencies import ensure_course_access, ensure_course_manager, get_current_user, require_roles
from app.models import (
    CodeSubmission,
    CodingProblem,
    CodingTestCase,
    Course,
    DifficultyLevel,
    Enrollment,
    Material,
    QuestionSource,
    QuestionStatus,
    Recommendation,
    User,
    UserRole,
)
from app.schemas import (
    AIGenerateCodingRequest,
    CodeRunOut,
    CodeRunRequest,
    CodeSubmissionOut,
    CodeTestResultItem,
    CodingExample,
    CodingProblemCreate,
    CodingProblemDetailOut,
    CodingProblemSummaryOut,
    CodingProblemUpdate,
    CodingTestCaseOut,
    IdeRunOut,
    IdeRunRequest,
)
from app.services.ai_service import AIServiceError, generate_coding_problem, generate_recommendation_text
from app.services.code_runner import execute_python_scratchpad, execute_python_tests

router = APIRouter(prefix="/api/codespace", tags=["CodeSpaces"])


def _safe_examples(raw: str) -> list[CodingExample]:
    try:
        items = json.loads(raw or "[]")
        if isinstance(items, list):
            return [
                CodingExample(
                    input=str(x.get("input", "")),
                    output=str(x.get("output", "")),
                    explanation=str(x.get("explanation", "")),
                )
                for x in items
                if isinstance(x, dict)
            ]
    except json.JSONDecodeError:
        pass
    return []


def _serialize_summary(
    db: Session,
    p: CodingProblem,
    current_user: User,
) -> CodingProblemSummaryOut:
    visible_cnt = sum(1 for tc in p.test_cases if not tc.is_hidden)
    hidden_cnt = sum(1 for tc in p.test_cases if tc.is_hidden)

    if current_user.role == UserRole.STUDENT:
        sub_cnt = (
            db.scalar(
                select(func.count(CodeSubmission.id)).where(
                    CodeSubmission.problem_id == p.id,
                    CodeSubmission.student_id == current_user.id,
                )
            )
            or 0
        )
        best = db.scalar(
            select(func.max(CodeSubmission.score_pct)).where(
                CodeSubmission.problem_id == p.id,
                CodeSubmission.student_id == current_user.id,
            )
        )
    else:
        sub_cnt = (
            db.scalar(
                select(func.count(CodeSubmission.id)).where(CodeSubmission.problem_id == p.id)
            )
            or 0
        )
        best = db.scalar(
            select(func.avg(CodeSubmission.score_pct)).where(CodeSubmission.problem_id == p.id)
        )

    best_val = round(float(best), 1) if best is not None else None
    return CodingProblemSummaryOut(
        id=p.id,
        course_id=p.course_id,
        course_code=p.course.code,
        course_title=p.course.title,
        title=p.title,
        topic=p.topic,
        difficulty=p.difficulty,
        language=p.language,
        source=p.source,
        status=p.status,
        visible_test_count=visible_cnt,
        hidden_test_count=hidden_cnt,
        submissions_count=int(sub_cnt),
        best_score_pct=best_val,
        solved=bool(current_user.role == UserRole.STUDENT and best_val is not None and best_val >= 100.0),
        created_at=p.created_at,
    )


def _serialize_detail(p: CodingProblem, current_user: User) -> CodingProblemDetailOut:
    is_staff = current_user.role in {UserRole.INSTRUCTOR, UserRole.ADMIN}
    tc_out: list[CodingTestCaseOut] = []
    for tc in p.test_cases:
        if tc.is_hidden and not is_staff:
            # NEVER leak hidden test inputs/expected outputs to students!
            tc_out.append(
                CodingTestCaseOut(
                    id=tc.id,
                    input_json=None,
                    expected_json=None,
                    is_hidden=True,
                    position=tc.position,
                )
            )
        else:
            tc_out.append(
                CodingTestCaseOut(
                    id=tc.id,
                    input_json=tc.input_json,
                    expected_json=tc.expected_json,
                    is_hidden=tc.is_hidden,
                    position=tc.position,
                )
            )

    return CodingProblemDetailOut(
        id=p.id,
        course_id=p.course_id,
        course_code=p.course.code,
        course_title=p.course.title,
        title=p.title,
        topic=p.topic,
        difficulty=p.difficulty,
        description=p.description,
        constraints=p.constraints,
        examples=_safe_examples(p.examples_json),
        language=p.language,
        function_name=p.function_name,
        starter_code=p.starter_code,
        reference_solution=p.reference_solution if is_staff else None,
        source=p.source,
        status=p.status,
        test_cases=tc_out,
        created_at=p.created_at,
        updated_at=p.updated_at,
    )


def _load_problem(db: Session, problem_id: int) -> CodingProblem:
    p = db.scalar(
        select(CodingProblem)
        .options(joinedload(CodingProblem.course), joinedload(CodingProblem.test_cases))
        .where(CodingProblem.id == problem_id)
    )
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coding problem not found")
    return p


@router.get("/problems", response_model=list[CodingProblemSummaryOut])
def list_coding_problems(
    course_id: int | None = None,
    difficulty: DifficultyLevel | None = None,
    status_filter: QuestionStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[CodingProblemSummaryOut]:
    stmt = (
        select(CodingProblem)
        .options(joinedload(CodingProblem.course), joinedload(CodingProblem.test_cases))
        .order_by(CodingProblem.created_at.desc())
    )

    if course_id is not None:
        ensure_course_access(db, current_user, course_id)
        stmt = stmt.where(CodingProblem.course_id == course_id)
    elif current_user.role == UserRole.STUDENT:
        stmt = stmt.join(Enrollment, Enrollment.course_id == CodingProblem.course_id).where(
            Enrollment.student_id == current_user.id
        )
    elif current_user.role == UserRole.INSTRUCTOR:
        stmt = stmt.join(Course, Course.id == CodingProblem.course_id).where(
            Course.instructor_id == current_user.id
        )

    # Students ONLY see instructor-approved coding problems
    if current_user.role == UserRole.STUDENT:
        stmt = stmt.where(CodingProblem.status == QuestionStatus.APPROVED)
    elif status_filter is not None:
        stmt = stmt.where(CodingProblem.status == status_filter)

    if difficulty is not None:
        stmt = stmt.where(CodingProblem.difficulty == difficulty)
    if search and search.strip():
        q = f"%{search.strip()}%"
        stmt = stmt.where(or_(CodingProblem.title.ilike(q), CodingProblem.topic.ilike(q)))

    problems = db.scalars(stmt).unique().all()
    return [_serialize_summary(db, p, current_user) for p in problems]


@router.get("/problems/{problem_id}", response_model=CodingProblemDetailOut)
def get_coding_problem(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CodingProblemDetailOut:
    p = _load_problem(db, problem_id)
    ensure_course_access(db, current_user, p.course_id)
    if current_user.role == UserRole.STUDENT and p.status != QuestionStatus.APPROVED:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coding problem not available")
    return _serialize_detail(p, current_user)


@router.post("/problems", response_model=CodingProblemDetailOut, status_code=status.HTTP_201_CREATED)
def create_coding_problem(
    payload: CodingProblemCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> CodingProblemDetailOut:
    ensure_course_manager(db, current_user, payload.course_id)
    now = datetime.now(timezone.utc)
    p = CodingProblem(
        course_id=payload.course_id,
        title=payload.title.strip(),
        topic=payload.topic.strip(),
        difficulty=payload.difficulty,
        description=payload.description.strip(),
        constraints=payload.constraints.strip(),
        examples_json=json.dumps([e.model_dump() for e in payload.examples]),
        language="python",
        function_name=payload.function_name.strip(),
        starter_code=payload.starter_code.strip(),
        reference_solution=payload.reference_solution.strip(),
        source=QuestionSource.MANUAL,
        status=QuestionStatus.APPROVED if payload.auto_approve else QuestionStatus.PENDING_REVIEW,
        created_by=current_user.id,
        reviewed_by=current_user.id if payload.auto_approve else None,
        reviewed_at=now if payload.auto_approve else None,
    )
    db.add(p)
    db.flush()
    for idx, tc in enumerate(payload.test_cases, start=1):
        db.add(
            CodingTestCase(
                problem_id=p.id,
                input_json=tc.input_json.strip(),
                expected_json=tc.expected_json.strip(),
                is_hidden=tc.is_hidden,
                position=idx,
            )
        )
    db.commit()
    return _serialize_detail(_load_problem(db, p.id), current_user)


@router.post("/problems/generate", response_model=dict, status_code=status.HTTP_201_CREATED)
def ai_generate_coding_problem(
    payload: AIGenerateCodingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> dict:
    """Generates a complete coding problem + worked examples + starter code + visible/hidden
    test cases + reference solution via NVIDIA Nemotron 3.5, saves it as PENDING_REVIEW,
    and automatically self-verifies the reference solution against the generated test cases!
    """
    course = ensure_course_manager(db, current_user, payload.course_id)
    try:
        gen = generate_coding_problem(
            course_title=course.title,
            topic=payload.topic.strip(),
            difficulty=payload.difficulty.value,
        )
    except AIServiceError as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc))

    p = CodingProblem(
        course_id=course.id,
        title=gen["title"],
        topic=gen["topic"],
        difficulty=DifficultyLevel(gen["difficulty"]),
        description=gen["description"],
        constraints=gen["constraints"],
        examples_json=json.dumps(gen["examples"]),
        language="python",
        function_name=gen["function_name"],
        starter_code=gen["starter_code"],
        reference_solution=gen["reference_solution"],
        source=QuestionSource.AI,
        status=QuestionStatus.PENDING_REVIEW,
        created_by=current_user.id,
    )
    db.add(p)
    db.flush()
    created_tcs = []
    for tc in gen["test_cases"]:
        row = CodingTestCase(
            problem_id=p.id,
            input_json=tc["input_json"],
            expected_json=tc["expected_json"],
            is_hidden=tc["is_hidden"],
            position=tc["position"],
        )
        db.add(row)
        created_tcs.append(row)
    db.commit()

    # Auto-verify the AI reference solution against its own generated test cases!
    loaded = _load_problem(db, p.id)
    tc_dicts = [
        {
            "id": tc.id,
            "input_json": tc.input_json,
            "expected_json": tc.expected_json,
            "is_hidden": tc.is_hidden,
            "position": tc.position,
        }
        for tc in loaded.test_cases
    ]
    verification = execute_python_tests(
        source_code=loaded.reference_solution,
        function_name=loaded.function_name,
        test_cases=tc_dicts,
        mask_hidden=False,
    )

    return {
        "problem": _serialize_detail(loaded, current_user).model_dump(mode="json"),
        "verification": verification,
    }


@router.post("/problems/{problem_id}/verify", response_model=CodeRunOut)
def verify_reference_solution(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> CodeRunOut:
    p = _load_problem(db, problem_id)
    ensure_course_manager(db, current_user, p.course_id)
    if not p.reference_solution.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No reference solution saved for this problem.",
        )
    tc_dicts = [
        {
            "id": tc.id,
            "input_json": tc.input_json,
            "expected_json": tc.expected_json,
            "is_hidden": tc.is_hidden,
            "position": tc.position,
        }
        for tc in p.test_cases
    ]
    res = execute_python_tests(
        source_code=p.reference_solution,
        function_name=p.function_name,
        test_cases=tc_dicts,
        mask_hidden=False,
    )
    return CodeRunOut(**res)


@router.patch("/problems/{problem_id}", response_model=CodingProblemDetailOut)
def update_coding_problem(
    problem_id: int,
    payload: CodingProblemUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> CodingProblemDetailOut:
    p = _load_problem(db, problem_id)
    ensure_course_manager(db, current_user, p.course_id)

    for field in ("title", "topic", "difficulty", "description", "constraints", "function_name", "starter_code", "reference_solution"):
        val = getattr(payload, field)
        if val is not None:
            setattr(p, field, val.strip() if isinstance(val, str) else val)

    if payload.examples is not None:
        p.examples_json = json.dumps([e.model_dump() for e in payload.examples])

    if payload.test_cases is not None:
        db.query(CodingTestCase).filter(CodingTestCase.problem_id == p.id).delete()
        for idx, tc in enumerate(payload.test_cases, start=1):
            db.add(
                CodingTestCase(
                    problem_id=p.id,
                    input_json=tc.input_json.strip(),
                    expected_json=tc.expected_json.strip(),
                    is_hidden=tc.is_hidden,
                    position=idx,
                )
            )

    if payload.status is not None:
        p.status = payload.status
        p.reviewed_by = current_user.id
        p.reviewed_at = datetime.now(timezone.utc)

    db.commit()
    return _serialize_detail(_load_problem(db, problem_id), current_user)


@router.delete("/problems/{problem_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_coding_problem(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.INSTRUCTOR, UserRole.ADMIN)),
) -> None:
    p = db.get(CodingProblem, problem_id)
    if not p:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coding problem not found")
    ensure_course_manager(db, current_user, p.course_id)
    db.delete(p)
    db.commit()


@router.post("/problems/{problem_id}/run", response_model=CodeRunOut)
def run_sample_tests(
    problem_id: int,
    payload: CodeRunRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> CodeRunOut:
    """Runs code against VISIBLE sample test cases only without recording a graded submission."""
    p = _load_problem(db, problem_id)
    ensure_course_access(db, current_user, p.course_id)
    if current_user.role == UserRole.STUDENT and p.status != QuestionStatus.APPROVED:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coding problem not available")

    visible_cases = [
        {
            "id": tc.id,
            "input_json": tc.input_json,
            "expected_json": tc.expected_json,
            "is_hidden": False,
            "position": tc.position,
        }
        for tc in p.test_cases
        if not tc.is_hidden
    ]
    res = execute_python_tests(
        source_code=payload.source_code,
        function_name=p.function_name,
        test_cases=visible_cases,
        mask_hidden=True,
    )
    return CodeRunOut(**res)


@router.post("/problems/{problem_id}/submit", response_model=CodeRunOut)
def submit_code_solution(
    problem_id: int,
    payload: CodeRunRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(require_roles(UserRole.STUDENT)),
) -> CodeRunOut:
    """Grades student code server-side against ALL visible + hidden test cases.
    Hidden test inputs/expected outputs stay masked. Scores < 50% trigger a study recommendation.
    """
    p = _load_problem(db, problem_id)
    ensure_course_access(db, current_user, p.course_id)
    if p.status != QuestionStatus.APPROVED:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Coding problem not available")

    all_cases = [
        {
            "id": tc.id,
            "input_json": tc.input_json,
            "expected_json": tc.expected_json,
            "is_hidden": tc.is_hidden,
            "position": tc.position,
        }
        for tc in p.test_cases
    ]
    res = execute_python_tests(
        source_code=payload.source_code,
        function_name=p.function_name,
        test_cases=all_cases,
        mask_hidden=True,
    )

    sub = CodeSubmission(
        problem_id=p.id,
        student_id=current_user.id,
        language="python",
        source_code=payload.source_code,
        passed_count=res["passed_count"],
        total_count=res["total_count"],
        score_pct=res["score_pct"],
        status=res["status"],
        results_json=json.dumps(res["results"]),
        error_message=res["error_message"],
        execution_ms=res["execution_ms"],
    )
    db.add(sub)
    db.flush()

    # Business Rule: Topic score below 50% triggers a relevant, deduplicated recommendation
    if res["score_pct"] < 50.0:
        t_clean = (p.topic or "General").strip()
        t_key = t_clean.lower()
        mat = db.scalar(
            select(Material)
            .where(Material.course_id == p.course_id, func.lower(func.trim(Material.topic)) == t_key)
            .order_by(Material.created_at.desc())
            .limit(1)
        )
        msg, ai_gen = generate_recommendation_text(
            course_title=p.course.title,
            topic=t_clean,
            score_percentage=res["score_pct"],
            material_title=mat.title if mat else None,
        )
        existing_rec = db.scalar(
            select(Recommendation)
            .where(
                Recommendation.student_id == current_user.id,
                Recommendation.course_id == p.course_id,
                Recommendation.assessment_id.is_(None),
                func.lower(func.trim(Recommendation.topic)) == t_key,
            )
            .order_by(Recommendation.id.desc())
            .limit(1)
        )
        if existing_rec:
            existing_rec.material_id = mat.id if mat else None
            existing_rec.topic = t_clean
            existing_rec.score_percentage = res["score_pct"]
            existing_rec.message = msg
            existing_rec.ai_generated = ai_gen
            existing_rec.is_dismissed = False
            existing_rec.created_at = datetime.now(timezone.utc)
        else:
            db.add(
                Recommendation(
                    student_id=current_user.id,
                    course_id=p.course_id,
                    material_id=mat.id if mat else None,
                    topic=t_clean,
                    score_percentage=res["score_pct"],
                    message=msg,
                    ai_generated=ai_gen,
                    is_dismissed=False,
                )
            )

    db.commit()
    db.refresh(sub)
    return CodeRunOut(**res, submission_id=sub.id)


@router.get("/problems/{problem_id}/submissions", response_model=list[CodeSubmissionOut])
def list_problem_submissions(
    problem_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[CodeSubmissionOut]:
    p = _load_problem(db, problem_id)
    ensure_course_access(db, current_user, p.course_id)
    stmt = (
        select(CodeSubmission)
        .options(joinedload(CodeSubmission.student))
        .where(CodeSubmission.problem_id == p.id)
        .order_by(CodeSubmission.submitted_at.desc())
        .limit(30)
    )
    if current_user.role == UserRole.STUDENT:
        stmt = stmt.where(CodeSubmission.student_id == current_user.id)

    rows = db.scalars(stmt).all()
    return [
        CodeSubmissionOut(
            id=s.id,
            problem_id=s.problem_id,
            student_id=s.student_id,
            student_name=s.student.full_name if s.student else None,
            language=s.language,
            source_code=s.source_code,
            passed_count=s.passed_count,
            total_count=s.total_count,
            score_pct=s.score_pct,
            status=s.status,
            error_message=s.error_message,
            execution_ms=s.execution_ms,
            submitted_at=s.submitted_at,
        )
        for s in rows
    ]


@router.post("/ide/run", response_model=IdeRunOut)
def run_standalone_ide(
    payload: IdeRunRequest,
    current_user: User = Depends(get_current_user),
) -> IdeRunOut:
    """Standalone Python 3 scratchpad IDE runner."""
    res = execute_python_scratchpad(
        source_code=payload.source_code,
        stdin_text=payload.stdin_text,
    )
    return IdeRunOut(**res)
