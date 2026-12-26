import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Code2,
  HelpCircle,
  Lock,
  Play,
  Search,
  TrendingUp,
} from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type { Assessment, StudentOverallReport } from '../../types'
import { Alert, Breadcrumb, EmptyState, LoadingSpinner, StatusBadge } from '../../components/UI'

type FilterTab = 'all' | 'upcoming' | 'attempted' | 'unattempted'

export function StudentAssessmentsPage() {
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [report, setReport] = useState<StudentOverallReport | null>(null)
  const [search, setSearch] = useState('')
  const [tab, setTab] = useState<FilterTab>('all')
  const [sortBy, setSortBy] = useState<'date' | 'title'>('date')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([
      apiFetch<Assessment[]>('/api/assessments'),
      apiFetch<StudentOverallReport>('/api/analytics/student/report'),
    ])
      .then(([aList, r]) => {
        setAssessments(aList)
        setReport(r)
      })
      .catch((err: any) => setError(err.message || 'Failed to load assessments'))
      .finally(() => setLoading(false))
  }, [])

  const tabCounts = useMemo(() => {
    let attempted = 0
    let unattempted = 0
    let upcoming = 0
    for (const a of assessments) {
      const done = Boolean(a.my_attempt && a.my_attempt.status !== 'in_progress')
      if (done) attempted += 1
      else {
        unattempted += 1
        if (a.status === 'published') upcoming += 1
      }
    }
    return { all: assessments.length, upcoming, attempted, unattempted }
  }, [assessments])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    let list = assessments.filter((a) => {
      if (q && !a.title.toLowerCase().includes(q) && !a.course_code.toLowerCase().includes(q)) return false
      const attempted = a.my_attempt && a.my_attempt.status !== 'in_progress'
      if (tab === 'attempted') return Boolean(attempted)
      if (tab === 'unattempted') return !attempted
      if (tab === 'upcoming') return !attempted && a.status === 'published'
      return true
    })
    if (sortBy === 'title') {
      list = [...list].sort((a, b) => a.title.localeCompare(b.title))
    } else {
      list = [...list].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    }
    return list
  }, [assessments, search, tab, sortBy])

  if (loading) return <LoadingSpinner label="Loading assessments..." />

  return (
    <div className="space-y-6">
      {/* Breadcrumb & Header */}
      <div>
        <Breadcrumb items={[{ label: 'Dashboard', to: '/student' }, { label: 'Assessments' }]} />
        <div className="flex items-center gap-2.5">
          <div className="rounded-xl bg-navy-50 p-2 text-navy">
            <ClipboardList className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-navy">My Assessments</h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Track assigned tests, completion, and results in one place.
            </p>
          </div>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      {/* 4-Card Assessment Activity Row */}
      {report && (
        <div className="card p-5 space-y-3">
          <h2 className="text-sm font-bold text-navy">Assessment Activity</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              { label: 'Assigned', value: report.tests_assigned, icon: <ClipboardList className="h-4 w-4 text-navy" />, bg: 'bg-navy-50' },
              { label: 'Completed', value: report.tests_completed, icon: <CheckCircle2 className="h-4 w-4 text-emerald-600" />, bg: 'bg-emerald-50' },
              { label: 'Questions', value: report.questions_attempted, icon: <HelpCircle className="h-4 w-4 text-sky-600" />, bg: 'bg-sky-50' },
              { label: 'Avg Score', value: report.average_score_pct !== null ? `${report.average_score_pct}%` : '—', icon: <TrendingUp className="h-4 w-4 text-amber-800" />, bg: 'bg-amberbrand-light' },
            ].map((s) => (
              <div key={s.label} className="rounded-xl border border-slate-200/80 p-3.5">
                <div className="flex items-center gap-2 mb-1">
                  <span className={`rounded-lg p-1.5 ${s.bg}`}>{s.icon}</span>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">{s.label}</span>
                </div>
                <p className="text-2xl font-bold text-navy">{s.value}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Search + Sort + Filter Tabs */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search assessments..."
              className="input-field pl-10"
            />
          </div>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as any)} className="input-field sm:w-44">
            <option value="date">Sort by Date</option>
            <option value="title">Sort by Title</option>
          </select>
        </div>

        <div className="flex flex-wrap justify-center gap-1.5 rounded-2xl bg-slate-200/60 p-1.5">
          {(
            [
              { id: 'upcoming', label: `Upcoming (${tabCounts.upcoming})` },
              { id: 'all', label: `All (${tabCounts.all})` },
              { id: 'attempted', label: `Attempted (${tabCounts.attempted})` },
              { id: 'unattempted', label: `Unattempted (${tabCounts.unattempted})` },
            ] as { id: FilterTab; label: string }[]
          ).map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
                tab === t.id ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title="No assessments found"
          description="No assessments match this filter right now. Try switching tabs or clearing your search."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((a) => {
            const att = a.my_attempt
            const submitted = att && att.status !== 'in_progress'
            const inProgress = att && att.status === 'in_progress'

            return (
              <div key={a.id} className="card card-hover p-5 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <span className="rounded-lg bg-navy-50 px-2.5 py-0.5 text-xs font-semibold text-navy">
                      {a.course_code}
                    </span>
                    <StatusBadge status={submitted ? att.status : inProgress ? 'in_progress' : a.status} />
                  </div>
                  <h2 className="text-lg font-semibold text-navy">{a.title}</h2>
                  {a.description && <p className="mt-1 text-xs text-slate-500 line-clamp-2">{a.description}</p>}

                  <div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1">
                      <Clock className="h-3.5 w-3.5 text-navy" /> {a.duration_minutes} mins
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1">
                      {(a.coding_count ?? 0) > 0 ? (
                        <span className="inline-flex items-center gap-1">
                          {a.mcq_count ?? a.question_count} MCQ{(a.mcq_count ?? a.question_count) === 1 ? '' : 's'} +{' '}
                          <Code2 className="h-3 w-3 text-amberbrand-dark" /> {a.coding_count} Coding · {a.total_marks} marks
                        </span>
                      ) : (
                        `${a.question_count} Qs · ${a.total_marks} marks`
                      )}
                    </span>
                    <span className="rounded-lg bg-slate-100 px-2.5 py-1">
                      Pass: {a.passing_marks}
                    </span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                  {submitted ? (
                    <>
                      <div className="text-xs">
                        {a.results_released && att.percentage !== null ? (
                          <span className={`inline-flex items-center gap-1 font-semibold ${att.passed ? 'text-emerald-700' : 'text-rose-600'}`}>
                            <CheckCircle2 className="h-4 w-4" />
                            {att.score}/{att.max_score} ({att.percentage}%)
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <Lock className="h-3.5 w-3.5" /> Pending release
                          </span>
                        )}
                      </div>
                      <Link to={`/student/results/${att.id}`} className="btn-secondary py-2 text-xs">
                        View Result
                      </Link>
                    </>
                  ) : inProgress ? (
                    <>
                      <span className="text-xs font-medium text-amber-800">Timer running on server</span>
                      <Link to={`/student/test/${a.id}`} className="btn-amber py-2 text-xs">
                        <Play className="h-3.5 w-3.5" /> Resume Test
                      </Link>
                    </>
                  ) : a.status === 'published' ? (
                    <>
                      <span className="text-xs text-slate-500">One attempt allowed</span>
                      <Link to={`/student/test/${a.id}`} className="btn-primary py-2 text-xs">
                        <Play className="h-3.5 w-3.5" /> Start Assessment
                      </Link>
                    </>
                  ) : (
                    <span className="text-xs text-slate-400">Closed</span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
