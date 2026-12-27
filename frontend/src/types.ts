export type UserRole = 'admin' | 'instructor' | 'student'
export type DifficultyLevel = 'easy' | 'medium' | 'hard'
export type QuestionSource = 'ai' | 'manual'
export type QuestionStatus = 'pending_review' | 'approved' | 'rejected'
export type AssessmentStatus = 'draft' | 'published' | 'closed'
export type AttemptStatus = 'in_progress' | 'submitted' | 'auto_submitted'
export type OptionKey = 'A' | 'B' | 'C' | 'D'

export interface UserProfile {
  gender?: string
  dob?: string
  bio?: string
  phone?: string
  location?: string
  institution?: string
  degree?: string
  roll_number?: string
  graduation_year?: string
  github_url?: string
  linkedin_url?: string
  portfolio_url?: string
  skills?: string[]
  languages?: string[]
  interests?: string[]
}

export interface User {
  id: number
  email: string
  full_name: string
  role: UserRole
  is_active: boolean
  avatar_url?: string | null
  profile?: UserProfile
  created_at: string
  courses_count?: number | null
  tests_taken?: number | null
  avg_score_pct?: number | null
}

export interface TokenResponse {
  access_token: string
  token_type: string
  user: User
}

export interface Course {
  id: number
  code: string
  title: string
  description: string
  department: string
  instructor_id: number | null
  instructor_name: string | null
  is_archived: boolean
  enrolled_count: number
  material_count: number
  assessment_count: number
  created_at: string
}

export interface Enrollment {
  id: number
  course_id: number
  course_code: string
  course_title: string
  student_id: number
  student_name: string
  student_email: string
  enrolled_at: string
}

export interface Material {
  id: number
  course_id: number
  title: string
  topic: string
  description: string
  file_name: string
  file_type: string
  has_text: boolean
  uploaded_by: number | null
  ai_generation_status: string
  ai_generation_error: string | null
  ai_questions_generated: number
  created_at: string
}

export interface Question {
  id: number
  course_id: number
  material_id: number | null
  topic: string
  difficulty: DifficultyLevel
  prompt: string
  option_a: string
  option_b: string
  option_c: string
  option_d: string
  correct_option: OptionKey
  explanation: string
  source: QuestionSource
  status: QuestionStatus
  created_by: number | null
  reviewed_by: number | null
  reviewed_at: string | null
  created_at: string
  updated_at: string
}

export interface StudentAttemptSummary {
  id: number
  status: AttemptStatus
  started_at: string
  expires_at: string
  submitted_at: string | null
  score: number | null
  max_score: number | null
  percentage: number | null
  passed: boolean | null
}

export interface Assessment {
  id: number
  course_id: number
  course_code: string
  course_title: string
  title: string
  description: string
  duration_minutes: number
  total_marks: number
  passing_marks: number
  status: AssessmentStatus
  results_released: boolean
  due_at: string | null
  question_count: number
  mcq_count?: number
  coding_count?: number
  attempt_count: number
  enrolled_count?: number
  flags_count?: number
  average_score_pct?: number | null
  pass_rate_pct?: number | null
  created_at: string
  updated_at: string
  my_attempt: StudentAttemptSummary | null
}

export interface AssessmentCodingDetail {
  coding_problem_id: number
  marks: number
  position: number
  title: string
  topic: string
  difficulty: DifficultyLevel
  function_name: string
  visible_test_count: number
  hidden_test_count: number
  status: QuestionStatus
}

export interface AssessmentQuestionDetail {
  question_id: number
  marks: number
  position: number
  topic: string
  difficulty: DifficultyLevel
  prompt: string
  option_a: string
  option_b: string
  option_c: string
  option_d: string
  correct_option: OptionKey
  explanation: string
  status: QuestionStatus
}

export interface AssessmentDetail extends Assessment {
  questions: AssessmentQuestionDetail[]
  coding_problems?: AssessmentCodingDetail[]
}

export interface StudentCodingProblem {
  coding_problem_id: number
  position: number
  marks: number
  title: string
  topic: string
  difficulty: DifficultyLevel
  description: string
  constraints: string
  examples: CodingExample[]
  function_name: string
  starter_code: string
  visible_test_count: number
  hidden_test_count: number
  source_code: string
}

export interface ResultCodingProblem {
  coding_problem_id: number
  position: number
  marks: number
  title: string
  topic: string
  difficulty: DifficultyLevel
  source_code: string
  passed_count: number | null
  total_count: number | null
  marks_awarded: number | null
  error_message: string | null
  execution_ms: number | null
}

export interface StudentQuestion {
  question_id: number
  position: number
  marks: number
  topic: string
  difficulty: DifficultyLevel
  prompt: string
  option_a: string
  option_b: string
  option_c: string
  option_d: string
  selected_option: OptionKey | null
}

export interface AttemptSession {
  attempt_id: number
  assessment_id: number
  assessment_title: string
  course_id: number
  course_code: string
  course_title: string
  status: AttemptStatus
  started_at: string
  expires_at: string
  server_time: string
  duration_minutes: number
  passing_marks: number
  total_marks: number
  questions: StudentQuestion[]
  coding_problems?: StudentCodingProblem[]
}

export interface ResultQuestion {
  question_id: number
  position: number
  marks: number
  topic: string
  difficulty: DifficultyLevel
  prompt: string
  option_a: string
  option_b: string
  option_c: string
  option_d: string
  selected_option: OptionKey | null
  correct_option: OptionKey | null
  is_correct: boolean | null
  marks_awarded: number | null
  explanation: string | null
}

export interface TopicBreakdownItem {
  topic: string
  correct_count: number
  total_questions: number
  marks_awarded: number
  max_marks: number
  percentage: number
  needs_attention: boolean
}

export interface Recommendation {
  id: number
  student_id: number
  course_id: number
  course_code: string | null
  course_title: string | null
  assessment_id: number | null
  attempt_id: number | null
  material_id: number | null
  material_title: string | null
  topic: string
  score_percentage: number
  message: string
  ai_generated: boolean
  is_dismissed: boolean
  created_at: string
}

export interface AttemptResult {
  attempt_id: number
  assessment_id: number
  assessment_title: string
  course_id: number
  course_code: string
  course_title: string
  student_id: number
  student_name: string
  status: AttemptStatus
  started_at: string
  expires_at: string
  submitted_at: string | null
  results_released: boolean
  score: number | null
  max_score: number | null
  percentage: number | null
  passing_marks: number
  passed: boolean | null
  topic_breakdown: TopicBreakdownItem[]
  questions: ResultQuestion[]
  coding_results?: ResultCodingProblem[]
  recommendations: Recommendation[]
}

export interface TopicStat {
  topic: string
  course_id: number | null
  course_code: string | null
  attempts_count: number
  questions_answered: number
  correct_count: number
  accuracy_pct: number
  needs_attention: boolean
}

export interface RecentAttemptRow {
  attempt_id: number
  assessment_id: number
  assessment_title: string
  course_code: string
  student_name: string
  student_email: string
  score: number | null
  max_score: number | null
  percentage: number | null
  passed: boolean | null
  status: AttemptStatus
  submitted_at: string | null
  tab_switch_warnings?: number
  termination_reason?: string | null
}

export interface StudentDashboard {
  enrolled_courses_count: number
  published_assessments_count: number
  completed_assessments_count: number
  pending_assessments_count: number
  average_score_pct: number | null
  pass_rate_pct: number | null
  topic_performance: TopicStat[]
  recent_results: RecentAttemptRow[]
  recommendations: Recommendation[]
}

export interface CoursePerformanceRow {
  course_id: number
  course_code: string
  course_title: string
  enrolled_students: number
  assessments_count: number
  submissions_count: number
  average_score_pct: number | null
  pass_rate_pct: number | null
  pending_questions_count: number
}

export interface AtRiskStudent {
  student_id: number
  student_name: string
  student_email: string
  submissions_count: number
  average_score_pct: number
}

export interface InstructorDashboard {
  courses_count: number
  total_students: number
  materials_count: number
  pending_review_questions: number
  approved_questions: number
  published_assessments: number
  total_submissions: number
  average_score_pct: number | null
  pass_rate_pct: number | null
  course_performance: CoursePerformanceRow[]
  topic_performance: TopicStat[]
  recent_submissions: RecentAttemptRow[]
  at_risk_students: AtRiskStudent[]
}

export interface AdminDashboard {
  total_students: number
  total_instructors: number
  total_admins: number
  total_courses: number
  total_enrollments: number
  total_assessments: number
  total_submissions: number
  average_score_pct: number | null
  pass_rate_pct: number | null
  pending_review_questions: number
  course_performance: CoursePerformanceRow[]
  recent_submissions: RecentAttemptRow[]
}

export interface CodingExample {
  input: string
  output: string
  explanation: string
}

export interface CodingTestCase {
  id: number
  input_json: string | null
  expected_json: string | null
  is_hidden: boolean
  position: number
}

export interface CodingProblemSummary {
  id: number
  course_id: number
  course_code: string
  course_title: string
  title: string
  topic: string
  difficulty: DifficultyLevel
  language: string
  source: QuestionSource
  status: QuestionStatus
  visible_test_count: number
  hidden_test_count: number
  submissions_count: number
  best_score_pct: number | null
  solved: boolean
  created_at: string
}

export interface CodingProblemDetail {
  id: number
  course_id: number
  course_code: string
  course_title: string
  title: string
  topic: string
  difficulty: DifficultyLevel
  description: string
  constraints: string
  examples: CodingExample[]
  language: string
  function_name: string
  starter_code: string
  reference_solution: string | null
  source: QuestionSource
  status: QuestionStatus
  test_cases: CodingTestCase[]
  created_at: string
  updated_at: string
}

export interface CodeTestResultItem {
  test_case_id: number
  position: number
  is_hidden: boolean
  passed: boolean
  input: string | null
  expected: string | null
  actual: string | null
  stdout: string | null
  error: string | null
}

export interface CodeRunResult {
  status: string
  passed_count: number
  total_count: number
  score_pct: number
  execution_ms: number
  error_message: string | null
  results: CodeTestResultItem[]
  submission_id: number | null
}

export interface CodeSubmission {
  id: number
  problem_id: number
  student_id: number
  student_name: string | null
  language: string
  source_code: string
  passed_count: number
  total_count: number
  score_pct: number
  status: string
  error_message: string | null
  execution_ms: number
  submitted_at: string
}

export interface AINotesGenerateResponse {
  title: string
  topic: string
  content_markdown: string
}

export interface AssistantMessage {
  id?: number
  role: 'user' | 'assistant'
  content: string
  grounded_sources?: string[]
  weak_topics_referenced?: string[]
  created_at?: string
}

export interface StudentAssistantChatResponse {
  thread_id: number
  thread_title: string
  reply: string
  grounded_sources: string[]
  weak_topics_referenced: string[]
  created_at: string
}

export interface StudentAssistantThreadSummary {
  id: number
  title: string
  course_id: number | null
  course_code: string | null
  material_id: number | null
  material_title: string | null
  message_count: number
  preview: string
  updated_at: string
}

export interface StudentAssistantThreadDetail {
  id: number
  title: string
  course_id: number | null
  material_id: number | null
  created_at: string
  updated_at: string
  messages: AssistantMessage[]
}

export interface StudentReportCourseRow {
  course_id: number
  course_code: string
  course_title: string
  department: string
  materials_count: number
  assessments_total: number
  assessments_completed: number
  progress_pct: number
  status: string
}

export interface StudentReportAssessmentRow {
  assessment_id: number
  attempt_id: number | null
  assessment_title: string
  course_code: string
  completed_at: string | null
  status: string
  max_marks: number
  marks_obtained: number | null
  score_pct: number | null
  performance_band: string
}

export interface StudentOverallReport {
  student_id: number
  full_name: string
  email: string
  role: string
  avatar_url?: string | null
  member_since: string
  tests_assigned: number
  tests_completed: number
  questions_attempted: number
  average_score_pct: number | null
  pass_rate_pct: number | null
  total_courses: number
  total_materials: number
  courses_completed: number
  overall_progress_pct: number
  overall_band: string
  coding_solved_count: number
  coding_total_count: number
  active_recommendations_count: number
  courses: StudentReportCourseRow[]
  assessments: StudentReportAssessmentRow[]
}

export interface IdeRunResult {
  status: string
  stdout: string
  stderr: string
  execution_ms: number
}

export type CalendarEventType = 'lecture' | 'quiz' | 'deadline' | 'exam' | 'event'

export interface CalendarEventItem {
  id: number | null
  key: string
  source: 'event' | 'assessment'
  assessment_id: number | null
  course_id: number | null
  course_code: string | null
  course_title: string | null
  title: string
  description: string
  event_type: CalendarEventType
  event_date: string
  end_date: string | null
  all_day: boolean
  status: string | null
  created_by_name: string | null
  can_edit: boolean
}

export type LessonType = 'note' | 'video' | 'link' | 'practice'

export interface CurriculumLesson {
  id: number
  module_id: number
  title: string
  lesson_type: LessonType
  content_markdown: string
  resource_url: string | null
  material_id: number | null
  material_title: string | null
  material_file_name: string | null
  material_topic: string | null
  coding_problem_id: number | null
  coding_problem_title: string | null
  position: number
  completed: boolean
}

export interface CurriculumModule {
  id: number
  chapter_id: number
  title: string
  position: number
  completed_count: number
  total_count: number
  progress_pct: number
  lessons: CurriculumLesson[]
}

export interface CurriculumChapter {
  id: number
  course_id: number
  title: string
  description: string
  position: number
  completed_count: number
  total_count: number
  progress_pct: number
  modules: CurriculumModule[]
}

export interface CourseCurriculum {
  course_id: number
  course_code: string
  course_title: string
  course_description: string
  instructor_name: string | null
  chapters_count: number
  lessons_count: number
  completed_count: number
  progress_pct: number
  chapters: CurriculumChapter[]
}

export type LiveClassStatus = 'scheduled' | 'live' | 'ended'
export type LiveMeetingMode = 'jitsi' | 'custom'

export interface LiveClassItem {
  id: number
  course_id: number
  course_code: string
  course_title: string
  instructor_id: number | null
  instructor_name: string | null
  title: string
  description: string
  scheduled_at: string
  duration_minutes: number
  meeting_mode: LiveMeetingMode
  meeting_url: string
  status: LiveClassStatus
  message_count: number
  unanswered_questions_count: number
  can_manage: boolean
  created_at: string
}

export interface LiveClassMessage {
  id: number
  live_class_id: number
  sender_id: number | null
  sender_name: string
  sender_role: string
  content: string
  is_question: boolean
  is_answered: boolean
  created_at: string
}
