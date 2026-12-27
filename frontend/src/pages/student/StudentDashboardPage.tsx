import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Bell,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  ClipboardList,
  Code2,
  Edit3,
  GraduationCap,
  HelpCircle,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type { Course, StudentDashboard, StudentOverallReport } from '../../types'
import { useAuth } from '../../contexts/AuthContext'
import { Alert, LoadingSpinner } from '../../components/UI'
import { LearningProgressChart } from '../../components/LearningProgressChart'
import { TopicPerformanceChart } from '../../components/TopicPerformanceChart'

export function StudentDashboardPage() {
  const { user } = useAuth()
  const [data, setData] = useState<StudentDashboard | null>(null)
  const [report, setReport] = useState<StudentOverallReport | null>(null)
  const [courses, setCourses] = useState<Course[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([
      apiFetch<StudentDashboard>('/api/analytics/student/dashboard'),
      apiFetch<StudentOverallReport>('/api/analytics/student/report'),
      apiFetch<Course[]>('/api/courses'),
    ])
      .then(([d, r, c]) => {
        setData(d)
        setReport(r)
        setCourses(c)
      })
      .catch((err: any) => setError(err.message || 'Failed to load dashboard'))
      .finally(() => setLoading(false))
  }, [])

  const handleDismiss = async (id: number) => {
    try {
      await apiFetch(`/api/recommendations/${id}/dismiss`, { method: 'POST' })
      setData((prev) =>
        prev ? { ...prev, recommendations: prev.recommendations.filter((r) => r.id !== id) } : prev
      )
    } catch {
      // noop
    }
  }

  const openEditProfile = () => {
    window.dispatchEvent(new Event('aistudylab:open-edit-profile'))
  }

  if (loading) return <LoadingSpinner label="Loading your dashboard..." />

  const firstName = user?.full_name.split(' ')[0]?.toUpperCase() || 'STUDENT'

  return (
    <div className="space-y-6">
      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      {/* Welcome Hero Banner */}
      <div className="card overflow-hidden relative bg-gradient-to-br from-white via-white to-navy-50/90 px-6 py-7 sm:px-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="absolute right-0 inset-y-0 w-1/2 bg-dot-grid-navy opacity-45 pointer-events-none" />
        <div className="absolute -right-12 -top-12 h-48 w-48 rounded-full bg-amberbrand/15 blur-3xl pointer-events-none" />
        <div className="space-y-2.5 max-w-xl relative z-10">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-navy-50 border border-navy/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.14em] text-navy">
            Student Workspace
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-navy tracking-tight">
            Welcome back, {firstName}!
          </h1>
          <p className="text-sm text-slate-500">
            Pick up courses, assessments, CodeSpaces practice, and AI tutoring right where you stopped.
          </p>
          <div className="pt-2 flex flex-wrap gap-2.5">
            <button onClick={openEditProfile} className="btn-primary py-2 px-4 text-xs sm:text-sm">
              <Edit3 className="h-3.5 w-3.5" /> Edit Profile
            </button>
            <Link to="/student/report" className="btn-secondary py-2 px-4 text-xs sm:text-sm">
              Overall Report
            </Link>
          </div>
        </div>

        {/* Clean Vector Illustration */}
        <div className="hidden md:flex items-center justify-center relative shrink-0 w-56 h-36">
          <div className="absolute inset-0 rounded-3xl bg-amberbrand/15 blur-2xl" />
          <div className="relative grid grid-cols-2 gap-2.5">
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3 flex items-center justify-center">
              <GraduationCap className="h-8 w-8 text-navy" />
            </div>
            <div className="rounded-2xl bg-navy shadow-md p-3 flex items-center justify-center translate-y-3">
              <Sparkles className="h-8 w-8 text-amberbrand" />
            </div>
            <div className="rounded-2xl bg-amberbrand-light border border-amberbrand/40 shadow-sm p-3 flex items-center justify-center -translate-y-1">
              <BookOpen className="h-7 w-7 text-navy" />
            </div>
            <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-3 flex items-center justify-center translate-y-2">
              <TrendingUp className="h-7 w-7 text-emerald-600" />
            </div>
          </div>
        </div>
      </div>

      {data && report && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT MAIN COLUMN (8 cols) */}
          <div className="lg:col-span-8 space-y-6">
            {/* Assessment Activity 2x2 Grid */}
            <div className="card p-5 sm:p-6 space-y-4">
              <h2 className="text-base font-bold text-navy">Assessment Activity</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-navy-50 text-navy">
                    <ClipboardList className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Tests Assigned</p>
                    <p className="text-2xl font-bold text-navy">{report.tests_assigned}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Tests Completed</p>
                    <p className="text-2xl font-bold text-navy">{report.tests_completed}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-50 text-sky-600">
                    <HelpCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Questions Attempted</p>
                    <p className="text-2xl font-bold text-navy">{report.questions_attempted}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/40 p-4">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amberbrand-light text-amber-800">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Average Score</p>
                    <p className="text-2xl font-bold text-navy">
                      {report.average_score_pct !== null ? `${report.average_score_pct}%` : '—'}
                    </p>
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-500">
                Please visit the{' '}
                <Link to="/student/assessments" className="font-semibold text-navy underline hover:text-navy-light">
                  Assessments page
                </Link>{' '}
                for all active timed exams and quizzes.
              </p>
            </div>

            {/* Learning Progress Visualization (real released assessment scores over time) */}
            <LearningProgressChart assessments={report.assessments} />

            {/* Topic-wise Performance Bar Chart (from released results, dashed 50% threshold) */}
            <TopicPerformanceChart topics={data.topic_performance} />

            {/* Courses in Progress */}
            <div className="card p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold text-navy">Courses in Progress</h2>
                <Link to="/student/courses" className="btn-secondary py-1.5 px-3 text-xs">
                  View All
                </Link>
              </div>

              {courses.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">
                  No enrolled courses yet. Contact your administrator.
                </p>
              ) : (
                <div className="space-y-3">
                  {report.courses.slice(0, 3).map((c) => (
                    <div
                      key={c.course_id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border border-slate-200/90 p-3.5 hover:border-navy/30 transition"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="flex h-12 w-16 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-navy to-navy-light text-xs font-bold text-amberbrand shadow-sm">
                          {c.course_code}
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-semibold text-navy text-sm truncate">{c.course_title}</h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            {c.materials_count} materials · {c.assessments_completed}/{c.assessments_total} assessments done
                          </p>
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="h-1.5 w-28 rounded-full bg-slate-200 overflow-hidden">
                              <div className="h-full rounded-full bg-amberbrand" style={{ width: `${c.progress_pct}%` }} />
                            </div>
                            <span className="text-[11px] font-medium text-slate-500">{c.progress_pct}%</span>
                          </div>
                        </div>
                      </div>
                      <Link
                        to={`/student/courses?course=${c.course_id}`}
                        className="btn-primary py-2 px-4 text-xs shrink-0 self-start sm:self-center"
                      >
                        View Course <ChevronRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* RIGHT SIDEBAR COLUMN (4 cols) */}
          <div className="lg:col-span-4 space-y-6">
            {/* Featured AI Study Assistant Card */}
            <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-navy-dark via-navy to-[#2a3975] p-6 text-white shadow-[0_12px_30px_rgba(31,42,92,0.22)] space-y-4">
              <div className="absolute inset-0 bg-dot-grid opacity-25 pointer-events-none" />
              <div className="absolute -right-10 -bottom-10 h-36 w-36 rounded-full bg-amberbrand/20 blur-2xl pointer-events-none" />
              <div className="relative z-10 space-y-4">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[10px] font-bold uppercase tracking-wider text-amberbrand">
                <Sparkles className="h-3 w-3" /> AI Study Tutor
              </span>
              <div>
                <h2 className="text-xl font-bold leading-snug">
                  Stuck on a topic or weak chapter?
                </h2>
                <p className="mt-2 text-xs sm:text-sm text-white/75 leading-relaxed">
                  Ask your course-grounded AI assistant for explanations, summaries, and practice problems from your notes.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <Link to="/student/assistant" className="btn-amber py-2 px-4 text-xs">
                  Ask AI Tutor <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  to="/student/codespace"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/25 transition"
                >
                  <Code2 className="h-3.5 w-3.5" /> CodeSpaces
                </Link>
              </div>
              </div>
            </div>

            {/* Study Alerts / Announcements Card */}
            <div className="card p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-navy">Study Alerts</h2>
                <Bell className="h-4 w-4 text-slate-400" />
              </div>

              {data.recommendations.length === 0 ? (
                <div className="py-8 text-center">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 mb-2">
                    <CheckCircle2 className="h-5 w-5" />
                  </div>
                  <p className="text-sm font-medium text-navy">All caught up!</p>
                  <p className="text-xs text-slate-500 mt-0.5">No topics currently below 50%.</p>
                </div>
              ) : (
                <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
                  {data.recommendations.map((rec) => (
                    <div
                      key={rec.id}
                      className="rounded-xl border border-amberbrand/40 bg-amberbrand-light/40 p-3.5 space-y-1.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-xs font-semibold text-navy">
                            {rec.course_code ? `${rec.course_code} · ` : ''}{rec.topic}
                          </span>
                          <span className="ml-2 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                            {rec.score_percentage.toFixed(0)}%
                          </span>
                        </div>
                        <button
                          onClick={() => handleDismiss(rec.id)}
                          className="text-[11px] text-slate-500 hover:text-navy shrink-0"
                        >
                          Dismiss
                        </button>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">{rec.message}</p>
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Link
                          to={`/student/courses?course=${rec.course_id}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-semibold text-navy hover:bg-slate-50 transition"
                        >
                          <BookOpen className="h-3 w-3" /> Open Notes
                        </Link>
                        <Link
                          to={`/student/assistant?course_id=${rec.course_id}${rec.material_id ? `&material_id=${rec.material_id}` : ''}&topic=${encodeURIComponent(rec.topic)}`}
                          className="inline-flex items-center gap-1 rounded-lg bg-navy px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-navy-light transition"
                        >
                          <Sparkles className="h-3 w-3 text-amberbrand" /> Ask AI Tutor
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
