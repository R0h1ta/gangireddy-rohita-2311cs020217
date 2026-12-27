from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.models import (
    AssessmentStatus,
    AttemptStatus,
    DifficultyLevel,
    QuestionSource,
    QuestionStatus,
    UserRole,
)

OptionKey = Literal["A", "B", "C", "D"]


# ---------- Auth & Users ----------
class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class UserCreate(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=160)
    password: str = Field(min_length=8, max_length=128)
    role: UserRole


class UserUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    role: UserRole | None = None
    is_active: bool | None = None
    password: str | None = Field(default=None, min_length=8, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: EmailStr
    full_name: str
    role: UserRole
    is_active: bool
    avatar_url: str | None = None
    profile: dict = Field(default_factory=dict)
    created_at: datetime


class AdminUserSummaryOut(UserOut):
    courses_count: int | None = None
    tests_taken: int | None = None
    avg_score_pct: float | None = None


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---------- Courses & Enrollments ----------
class CourseCreate(BaseModel):
    code: str = Field(min_length=2, max_length=32)
    title: str = Field(min_length=3, max_length=200)
    description: str = ""
    department: str = "Computer Science"
    instructor_id: int | None = None


class CourseUpdate(BaseModel):
    code: str | None = Field(default=None, min_length=2, max_length=32)
    title: str | None = Field(default=None, min_length=3, max_length=200)
    description: str | None = None
    department: str | None = None
    instructor_id: int | None = None
    is_archived: bool | None = None


class CourseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    title: str
    description: str
    department: str
    instructor_id: int | None
    instructor_name: str | None = None
    is_archived: bool
    enrolled_count: int = 0
    material_count: int = 0
    assessment_count: int = 0
    created_at: datetime


class EnrollmentCreate(BaseModel):
    student_id: int


class EnrollmentOut(BaseModel):
    id: int
    course_id: int
    course_code: str
    course_title: str
    student_id: int
    student_name: str
    student_email: str
    enrolled_at: datetime


# ---------- Materials ----------
class MaterialOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    course_id: int
    title: str
    topic: str
    description: str
    file_name: str
    file_type: str
    has_text: bool = False
    uploaded_by: int | None
    ai_generation_status: str
    ai_generation_error: str | None
    ai_questions_generated: int
    created_at: datetime


# ---------- Questions ----------
class QuestionCreate(BaseModel):
    course_id: int
    material_id: int | None = None
    topic: str = Field(min_length=1, max_length=120)
    difficulty: DifficultyLevel = DifficultyLevel.MEDIUM
    prompt: str = Field(min_length=5)
    option_a: str = Field(min_length=1)
    option_b: str = Field(min_length=1)
    option_c: str = Field(min_length=1)
    option_d: str = Field(min_length=1)
    correct_option: OptionKey
    explanation: str = ""
    auto_approve: bool = False


class QuestionUpdate(BaseModel):
    topic: str | None = Field(default=None, min_length=1, max_length=120)
    difficulty: DifficultyLevel | None = None
    prompt: str | None = Field(default=None, min_length=5)
    option_a: str | None = Field(default=None, min_length=1)
    option_b: str | None = Field(default=None, min_length=1)
    option_c: str | None = Field(default=None, min_length=1)
    option_d: str | None = Field(default=None, min_length=1)
    correct_option: OptionKey | None = None
    explanation: str | None = None
    status: QuestionStatus | None = None


class QuestionBulkStatusUpdate(BaseModel):
    question_ids: list[int] = Field(min_length=1)
    status: QuestionStatus


class QuestionOut(BaseModel):
    """Full question view — ONLY for instructors and admins!"""

    model_config = ConfigDict(from_attributes=True)

    id: int
    course_id: int
    material_id: int | None
    topic: str
    difficulty: DifficultyLevel
    prompt: str
    option_a: str
    option_b: str
    option_c: str
    option_d: str
    correct_option: OptionKey
    explanation: str
    source: QuestionSource
    status: QuestionStatus
    created_by: int | None
    reviewed_by: int | None
    reviewed_at: datetime | None
    created_at: datetime
    updated_at: datetime


class AIGenerateQuestionsRequest(BaseModel):
    course_id: int
    material_id: int | None = None
    topic: str = Field(min_length=2, max_length=120)
    difficulty: DifficultyLevel = DifficultyLevel.MEDIUM
    count: int = Field(default=5, ge=1, le=15)


# ---------- Assessments ----------
class AssessmentQuestionItemIn(BaseModel):
    question_id: int
    marks: float = Field(default=1.0, gt=0)


class AssessmentCodingItemIn(BaseModel):
    coding_problem_id: int
    marks: float = Field(default=10.0, gt=0)


class AssessmentCreate(BaseModel):
    course_id: int
    title: str = Field(min_length=3, max_length=200)
    description: str = ""
    duration_minutes: int = Field(default=20, ge=1, le=300)
    passing_marks: float = Field(default=5.0, ge=0)
    due_at: datetime | None = None
    questions: list[AssessmentQuestionItemIn] = Field(default_factory=list)
    coding_problems: list[AssessmentCodingItemIn] = Field(default_factory=list)


class AssessmentUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    description: str | None = None
    duration_minutes: int | None = Field(default=None, ge=1, le=300)
    passing_marks: float | None = Field(default=None, ge=0)
    due_at: datetime | None = None
    status: AssessmentStatus | None = None
    results_released: bool | None = None
    questions: list[AssessmentQuestionItemIn] | None = None
    coding_problems: list[AssessmentCodingItemIn] | None = None


class AssessmentQuestionDetailOut(BaseModel):
    question_id: int
    marks: float
    position: int
    topic: str
    difficulty: DifficultyLevel
    prompt: str
    option_a: str
    option_b: str
    option_c: str
    option_d: str
    correct_option: OptionKey
    explanation: str
    status: QuestionStatus


class AssessmentCodingDetailOut(BaseModel):
    coding_problem_id: int
    marks: float
    position: int
    title: str
    topic: str
    difficulty: DifficultyLevel
    function_name: str
    visible_test_count: int
    hidden_test_count: int
    status: QuestionStatus


class StudentAttemptSummary(BaseModel):
    id: int
    status: AttemptStatus
    started_at: datetime
    expires_at: datetime
    submitted_at: datetime | None
    score: float | None
    max_score: float | None
    percentage: float | None
    passed: bool | None


class AssessmentOut(BaseModel):
    id: int
    course_id: int
    course_code: str
    course_title: str
    title: str
    description: str
    duration_minutes: int
    total_marks: float
    passing_marks: float
    status: AssessmentStatus
    results_released: bool
    due_at: datetime | None
    question_count: int
    mcq_count: int = 0
    coding_count: int = 0
    attempt_count: int = 0
    enrolled_count: int = 0
    flags_count: int = 0
    average_score_pct: float | None = None
    pass_rate_pct: float | None = None
    created_at: datetime
    updated_at: datetime
    my_attempt: StudentAttemptSummary | None = None


class AssessmentDetailOut(AssessmentOut):
    questions: list[AssessmentQuestionDetailOut] = Field(default_factory=list)
    coding_problems: list[AssessmentCodingDetailOut] = Field(default_factory=list)


# ---------- Timed Attempts & Safe Student Views ----------
class StudentQuestionOut(BaseModel):
    """STRICTLY omits correct_option and explanation while test is active or results unreleased."""

    question_id: int
    position: int
    marks: float
    topic: str
    difficulty: DifficultyLevel
    prompt: str
    option_a: str
    option_b: str
    option_c: str
    option_d: str
    selected_option: OptionKey | None = None


class StudentCodingProblemOut(BaseModel):
    """STRICTLY omits reference_solution and hidden test inputs/expected outputs."""

    coding_problem_id: int
    position: int
    marks: float
    title: str
    topic: str
    difficulty: DifficultyLevel
    description: str
    constraints: str
    examples: list[CodingExample] = Field(default_factory=list)
    function_name: str
    starter_code: str
    visible_test_count: int
    hidden_test_count: int
    source_code: str


class AttemptSessionOut(BaseModel):
    attempt_id: int
    assessment_id: int
    assessment_title: str
    course_id: int
    course_code: str
    course_title: str
    status: AttemptStatus
    started_at: datetime
    expires_at: datetime
    server_time: datetime
    duration_minutes: int
    passing_marks: float
    total_marks: float
    questions: list[StudentQuestionOut]
    coding_problems: list[StudentCodingProblemOut] = Field(default_factory=list)


class SaveAnswerRequest(BaseModel):
    question_id: int
    selected_option: OptionKey | None


class SaveCodeAnswerRequest(BaseModel):
    coding_problem_id: int
    source_code: str = Field(default="", max_length=50_000)


class SubmitAttemptRequest(BaseModel):
    answers: list[SaveAnswerRequest] = Field(default_factory=list)
    code_answers: list[SaveCodeAnswerRequest] = Field(default_factory=list)
    auto_submitted: bool = False
    tab_switch_warnings: int = Field(default=0, ge=0, le=20)
    termination_reason: str | None = Field(default=None, max_length=160)


class ResultCodingProblemOut(BaseModel):
    """If results_released is False, grading details stay hidden for students."""

    coding_problem_id: int
    position: int
    marks: float
    title: str
    topic: str
    difficulty: DifficultyLevel
    source_code: str
    passed_count: int | None = None
    total_count: int | None = None
    marks_awarded: float | None = None
    error_message: str | None = None
    execution_ms: int | None = None


class ResultQuestionOut(BaseModel):
    """If results_released is False, correct_option, is_correct, marks_awarded, and explanation are hidden."""

    question_id: int
    position: int
    marks: float
    topic: str
    difficulty: DifficultyLevel
    prompt: str
    option_a: str
    option_b: str
    option_c: str
    option_d: str
    selected_option: OptionKey | None
    correct_option: OptionKey | None = None
    is_correct: bool | None = None
    marks_awarded: float | None = None
    explanation: str | None = None


class TopicBreakdownItem(BaseModel):
    topic: str
    correct_count: int
    total_questions: int
    marks_awarded: float
    max_marks: float
    percentage: float
    needs_attention: bool


class RecommendationOut(BaseModel):
    id: int
    student_id: int
    course_id: int
    course_code: str | None = None
    course_title: str | None = None
    assessment_id: int | None
    attempt_id: int | None
    material_id: int | None
    material_title: str | None = None
    topic: str
    score_percentage: float
    message: str
    ai_generated: bool
    is_dismissed: bool
    created_at: datetime


class AttemptResultOut(BaseModel):
    attempt_id: int
    assessment_id: int
    assessment_title: str
    course_id: int
    course_code: str
    course_title: str
    student_id: int
    student_name: str
    status: AttemptStatus
    started_at: datetime
    expires_at: datetime
    submitted_at: datetime | None
    results_released: bool
    score: float | None
    max_score: float | None
    percentage: float | None
    passing_marks: float
    passed: bool | None
    topic_breakdown: list[TopicBreakdownItem] = Field(default_factory=list)
    questions: list[ResultQuestionOut] = Field(default_factory=list)
    coding_results: list[ResultCodingProblemOut] = Field(default_factory=list)
    recommendations: list[RecommendationOut] = Field(default_factory=list)


# ---------- Analytics ----------
class TopicStat(BaseModel):
    topic: str
    course_id: int | None = None
    course_code: str | None = None
    attempts_count: int
    questions_answered: int
    correct_count: int
    accuracy_pct: float
    needs_attention: bool


class RecentAttemptRow(BaseModel):
    attempt_id: int
    assessment_id: int
    assessment_title: str
    course_code: str
    student_name: str
    student_email: str
    score: float | None
    max_score: float | None
    percentage: float | None
    passed: bool | None
    status: AttemptStatus
    submitted_at: datetime | None
    tab_switch_warnings: int = 0
    termination_reason: str | None = None


class StudentDashboardOut(BaseModel):
    enrolled_courses_count: int
    published_assessments_count: int
    completed_assessments_count: int
    pending_assessments_count: int
    average_score_pct: float | None
    pass_rate_pct: float | None
    topic_performance: list[TopicStat]
    recent_results: list[RecentAttemptRow]
    recommendations: list[RecommendationOut]


class CoursePerformanceRow(BaseModel):
    course_id: int
    course_code: str
    course_title: str
    enrolled_students: int
    assessments_count: int
    submissions_count: int
    average_score_pct: float | None
    pass_rate_pct: float | None
    pending_questions_count: int


class InstructorDashboardOut(BaseModel):
    courses_count: int
    total_students: int
    materials_count: int
    pending_review_questions: int
    approved_questions: int
    published_assessments: int
    total_submissions: int
    average_score_pct: float | None
    pass_rate_pct: float | None
    course_performance: list[CoursePerformanceRow]
    topic_performance: list[TopicStat]
    recent_submissions: list[RecentAttemptRow]
    at_risk_students: list[dict]


class AdminDashboardOut(BaseModel):
    total_students: int
    total_instructors: int
    total_admins: int
    total_courses: int
    total_enrollments: int
    total_assessments: int
    total_submissions: int
    average_score_pct: float | None
    pass_rate_pct: float | None
    pending_review_questions: int
    course_performance: list[CoursePerformanceRow]
    recent_submissions: list[RecentAttemptRow]


# ---------- CodeSpaces ----------
class CodingExample(BaseModel):
    input: str
    output: str
    explanation: str = ""


class CodingTestCaseIn(BaseModel):
    input_json: str
    expected_json: str
    is_hidden: bool = False


class CodingTestCaseOut(BaseModel):
    id: int
    input_json: str | None = None
    expected_json: str | None = None
    is_hidden: bool
    position: int


class CodingProblemCreate(BaseModel):
    course_id: int
    title: str = Field(min_length=3, max_length=200)
    topic: str = Field(min_length=2, max_length=120)
    difficulty: DifficultyLevel = DifficultyLevel.MEDIUM
    description: str = Field(min_length=10)
    constraints: str = ""
    examples: list[CodingExample] = Field(default_factory=list)
    function_name: str = Field(min_length=1, max_length=80)
    starter_code: str = Field(min_length=5)
    reference_solution: str = ""
    test_cases: list[CodingTestCaseIn] = Field(min_length=1)
    auto_approve: bool = False


class CodingProblemUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=3, max_length=200)
    topic: str | None = None
    difficulty: DifficultyLevel | None = None
    description: str | None = None
    constraints: str | None = None
    examples: list[CodingExample] | None = None
    function_name: str | None = None
    starter_code: str | None = None
    reference_solution: str | None = None
    test_cases: list[CodingTestCaseIn] | None = None
    status: QuestionStatus | None = None


class AIGenerateCodingRequest(BaseModel):
    course_id: int
    topic: str = Field(min_length=2, max_length=120)
    difficulty: DifficultyLevel = DifficultyLevel.MEDIUM


class CodingProblemSummaryOut(BaseModel):
    id: int
    course_id: int
    course_code: str
    course_title: str
    title: str
    topic: str
    difficulty: DifficultyLevel
    language: str
    source: QuestionSource
    status: QuestionStatus
    visible_test_count: int
    hidden_test_count: int
    submissions_count: int = 0
    best_score_pct: float | None = None
    solved: bool = False
    created_at: datetime


class CodingProblemDetailOut(BaseModel):
    id: int
    course_id: int
    course_code: str
    course_title: str
    title: str
    topic: str
    difficulty: DifficultyLevel
    description: str
    constraints: str
    examples: list[CodingExample]
    language: str
    function_name: str
    starter_code: str
    reference_solution: str | None = None  # ONLY for instructor/admin
    source: QuestionSource
    status: QuestionStatus
    test_cases: list[CodingTestCaseOut]
    created_at: datetime
    updated_at: datetime


class CodeRunRequest(BaseModel):
    source_code: str = Field(min_length=1)


class CodeTestResultItem(BaseModel):
    test_case_id: int
    position: int
    is_hidden: bool
    passed: bool
    input: str | None = None
    expected: str | None = None
    actual: str | None = None
    stdout: str | None = None
    error: str | None = None


class CodeRunOut(BaseModel):
    status: str
    passed_count: int
    total_count: int
    score_pct: float
    execution_ms: int
    error_message: str | None = None
    results: list[CodeTestResultItem] = Field(default_factory=list)
    submission_id: int | None = None


class CodeSubmissionOut(BaseModel):
    id: int
    problem_id: int
    student_id: int
    student_name: str | None = None
    language: str
    source_code: str
    passed_count: int
    total_count: int
    score_pct: float
    status: str
    error_message: str | None = None
    execution_ms: int
    submitted_at: datetime


# ---------- AI Assistants (Teacher Notes & Student Tutor) ----------
class AINotesGenerateRequest(BaseModel):
    course_id: int
    title: str = Field(min_length=2, max_length=200)
    topic: str = Field(min_length=2, max_length=120)
    instructions: str = Field(default="", max_length=3000)
    level: Literal["beginner", "undergraduate", "advanced"] = "undergraduate"
    existing_draft: str | None = None
    refine_instruction: str | None = Field(default=None, max_length=1500)


class AINotesGenerateOut(BaseModel):
    title: str
    topic: str
    content_markdown: str


class AINotesPublishRequest(BaseModel):
    course_id: int
    title: str = Field(min_length=2, max_length=200)
    topic: str = Field(min_length=2, max_length=120)
    description: str = ""
    content_markdown: str = Field(min_length=20)
    auto_generate_mcqs: bool = True
    difficulty: DifficultyLevel = DifficultyLevel.MEDIUM
    mcq_count: int = Field(default=4, ge=1, le=10)


class AssistantMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=20_000)


class StudentAssistantChatRequest(BaseModel):
    thread_id: int | None = None
    course_id: int | None = None
    material_id: int | None = None
    message: str | None = Field(default=None, max_length=6000)
    messages: list[AssistantMessage] | None = None


class StudentAssistantChatOut(BaseModel):
    thread_id: int
    thread_title: str
    reply: str
    grounded_sources: list[str] = Field(default_factory=list)
    weak_topics_referenced: list[str] = Field(default_factory=list)
    created_at: datetime


class StudentAssistantThreadSummary(BaseModel):
    id: int
    title: str
    course_id: int | None = None
    course_code: str | None = None
    material_id: int | None = None
    material_title: str | None = None
    message_count: int
    preview: str
    updated_at: datetime


class StudentAssistantMessageOut(BaseModel):
    id: int
    role: Literal["user", "assistant"]
    content: str
    grounded_sources: list[str] = Field(default_factory=list)
    weak_topics_referenced: list[str] = Field(default_factory=list)
    created_at: datetime


class StudentAssistantThreadDetailOut(BaseModel):
    id: int
    title: str
    course_id: int | None = None
    material_id: int | None = None
    created_at: datetime
    updated_at: datetime
    messages: list[StudentAssistantMessageOut] = Field(default_factory=list)


# ---------- Profile, Overall Report & Standalone IDE ----------
class ProfileUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    avatar_url: str | None = Field(default=None, max_length=450_000)
    clear_avatar: bool = False
    profile: dict | None = None
    current_password: str | None = None
    new_password: str | None = Field(default=None, min_length=8, max_length=128)


class StudentReportCourseRow(BaseModel):
    course_id: int
    course_code: str
    course_title: str
    department: str
    materials_count: int
    assessments_total: int
    assessments_completed: int
    progress_pct: float
    status: str


class StudentReportAssessmentRow(BaseModel):
    assessment_id: int
    attempt_id: int | None = None
    assessment_title: str
    course_code: str
    completed_at: datetime | None = None
    status: str
    max_marks: float
    marks_obtained: float | None = None
    score_pct: float | None = None
    performance_band: str


class StudentOverallReportOut(BaseModel):
    student_id: int
    full_name: str
    email: str
    role: str
    avatar_url: str | None = None
    member_since: datetime
    tests_assigned: int
    tests_completed: int
    questions_attempted: int
    average_score_pct: float | None
    pass_rate_pct: float | None
    total_courses: int
    total_materials: int
    courses_completed: int
    overall_progress_pct: float
    overall_band: str
    coding_solved_count: int
    coding_total_count: int
    active_recommendations_count: int
    courses: list[StudentReportCourseRow]
    assessments: list[StudentReportAssessmentRow]


class IdeRunRequest(BaseModel):
    source_code: str = Field(min_length=1)
    stdin_text: str = ""


class IdeRunOut(BaseModel):
    status: str
    stdout: str
    stderr: str
    execution_ms: int


# ---------- Academic Calendar Events ----------
CalendarEventType = Literal["lecture", "quiz", "deadline", "exam", "event"]


class CalendarEventCreate(BaseModel):
    course_id: int | None = None
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=2000)
    event_type: CalendarEventType = "event"
    event_date: datetime
    end_date: datetime | None = None
    all_day: bool = False


class CalendarEventUpdate(BaseModel):
    course_id: int | None = None
    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    event_type: CalendarEventType | None = None
    event_date: datetime | None = None
    end_date: datetime | None = None
    all_day: bool | None = None


class CalendarEventOut(BaseModel):
    id: int | None = None
    key: str
    source: Literal["event", "assessment"]
    assessment_id: int | None = None
    course_id: int | None = None
    course_code: str | None = None
    course_title: str | None = None
    title: str
    description: str
    event_type: CalendarEventType
    event_date: datetime
    end_date: datetime | None = None
    all_day: bool = False
    status: str | None = None
    created_by_name: str | None = None
    can_edit: bool = False


# ---------- Structured Course Curriculum ----------
LessonType = Literal["note", "video", "link", "practice"]


class ChapterCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=1500)
    position: int | None = None


class ChapterUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=1500)
    position: int | None = None


class ModuleCreate(BaseModel):
    title: str = Field(min_length=2, max_length=200)
    position: int | None = None


class ModuleUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    position: int | None = None


class LessonCreate(BaseModel):
    title: str = Field(min_length=2, max_length=240)
    lesson_type: LessonType = "note"
    content_markdown: str = ""
    resource_url: str | None = Field(default=None, max_length=500)
    material_id: int | None = None
    coding_problem_id: int | None = None
    position: int | None = None


class LessonUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=240)
    lesson_type: LessonType | None = None
    content_markdown: str | None = None
    resource_url: str | None = Field(default=None, max_length=500)
    material_id: int | None = None
    coding_problem_id: int | None = None
    position: int | None = None


class LessonProgressToggle(BaseModel):
    completed: bool


class LessonOut(BaseModel):
    id: int
    module_id: int
    title: str
    lesson_type: LessonType
    content_markdown: str
    resource_url: str | None = None
    material_id: int | None = None
    material_title: str | None = None
    material_file_name: str | None = None
    material_topic: str | None = None
    coding_problem_id: int | None = None
    coding_problem_title: str | None = None
    position: int
    completed: bool = False


class ModuleOut(BaseModel):
    id: int
    chapter_id: int
    title: str
    position: int
    completed_count: int = 0
    total_count: int = 0
    progress_pct: float = 0.0
    lessons: list[LessonOut] = Field(default_factory=list)


class ChapterOut(BaseModel):
    id: int
    course_id: int
    title: str
    description: str
    position: int
    completed_count: int = 0
    total_count: int = 0
    progress_pct: float = 0.0
    modules: list[ModuleOut] = Field(default_factory=list)


class CourseCurriculumOut(BaseModel):
    course_id: int
    course_code: str
    course_title: str
    course_description: str
    instructor_name: str | None = None
    chapters_count: int
    lessons_count: int
    completed_count: int
    progress_pct: float
    chapters: list[ChapterOut] = Field(default_factory=list)


# ---------- Live Classes & Q&A Chat ----------
LiveClassStatus = Literal["scheduled", "live", "ended"]
LiveMeetingMode = Literal["jitsi", "custom"]


class LiveClassCreate(BaseModel):
    course_id: int
    title: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=2000)
    scheduled_at: datetime
    duration_minutes: int = Field(default=60, ge=5, le=480)
    meeting_mode: LiveMeetingMode = "jitsi"
    meeting_url: str | None = Field(default=None, max_length=500)


class LiveClassUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=2000)
    scheduled_at: datetime | None = None
    duration_minutes: int | None = Field(default=None, ge=5, le=480)
    meeting_mode: LiveMeetingMode | None = None
    meeting_url: str | None = Field(default=None, max_length=500)
    status: LiveClassStatus | None = None


class LiveClassOut(BaseModel):
    id: int
    course_id: int
    course_code: str
    course_title: str
    instructor_id: int | None = None
    instructor_name: str | None = None
    title: str
    description: str
    scheduled_at: datetime
    duration_minutes: int
    meeting_mode: LiveMeetingMode
    meeting_url: str
    status: LiveClassStatus
    message_count: int = 0
    unanswered_questions_count: int = 0
    can_manage: bool = False
    created_at: datetime


class LiveClassMessageCreate(BaseModel):
    content: str = Field(min_length=1, max_length=2000)
    is_question: bool = False


class LiveClassMessageOut(BaseModel):
    id: int
    live_class_id: int
    sender_id: int | None = None
    sender_name: str
    sender_role: str
    content: str
    is_question: bool
    is_answered: bool
    created_at: datetime
