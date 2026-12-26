import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, ClipboardCheck, GraduationCap, RotateCcw, Search, ShieldAlert, Sparkles, TrendingUp, Users } from 'lucide-react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { apiFetch } from '../../lib/api'
import type { AdminDashboard } from '../../types'
import { Alert, Breadcrumb, LoadingSpinner, Modal, StatCard, StatusBadge } from '../../components/UI'

interface AdminAttemptRow {
  attempt_id: number
  student_name: string
  student_email: string
  assessment_title: string
  course_code: string
  status: string
  score: number | null
  max_score: number | null
  percentage: number | null
  passed: boolean | null
  tab_switch_warnings?: number
  termination_reason?: string | null
  is_flagged?: boolean
}

export function AdminDashboardPage() {
  const [data, setData] = useState<AdminDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [resettingId, setResettingId] = useState<number | null>(null)
  const [attemptsModalOpen, setAttemptsModalOpen] = useState(false)
  const [allAttempts, setAllAttempts] = useState<AdminAttemptRow[]>([])
  const [attemptSearch, setAttemptSearch] = useState('')
  const [flaggedOnly, setFlaggedOnly] = useState(false)
  const [attemptsLoading, setAttemptsLoading] = useState(false)

  const loadDashboard = () => {
    apiFetch<AdminDashboard>('/api/analytics/admin/dashboard')
      .then(setData)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }

  useEffect(() => {
    loadDashboard()
  }, [])

  const openAttemptsModal = async (q = '', onlyFlagged = flaggedOnly) => {
    setAttemptsModalOpen(true)
    setAttemptsLoading(true)
    try {
      const params = new URLSearchParams()
      if (q.trim()) params.set('search', q.trim())
      if (onlyFlagged) params.set('flagged_only', 'true')
      const qs = params.toString() ? `?${params}` : ''
      setAllAttempts(await apiFetch<AdminAttemptRow[]>(`/api/admin/attempts${qs}`))
    } catch (e: any) {
      setError(e.message || 'Could not load attempts')
    } finally {
      setAttemptsLoading(false)
    }
  }

  const handleResetAttempt = async (attemptId: number, studentName: string, title: string) => {
    if (!confirm(`Reset "${title}" for ${studentName}? Their previous answers/score will be cleared so they can retake the test.`)) {
      return
    }
    setResettingId(attemptId)
    setError('')
    setSuccess('')
    try {
      const res = await apiFetch<{ message: string }>(`/api/admin/attempts/${attemptId}/reset`, {
        method: 'DELETE',
      })
      setSuccess(res.message)
      setAllAttempts((prev) => prev.filter((a) => a.attempt_id !== attemptId))
      loadDashboard()
    } catch (e: any) {
      setError(e.message || 'Could not reset attempt')
    } finally {
      setResettingId(null)
    }
  }

  if (loading) return <LoadingSpinner label="Loading platform overview..." />

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Admin Portal' }, { label: 'Dashboard' }]} />
          <h1 className="text-2xl font-bold text-navy">Platform Overview</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Institution-wide metrics computed live from submitted records.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/admin/users" className="btn-secondary">Manage Users</Link>
          <Link to="/admin/courses" className="btn-primary">Manage Courses</Link>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}
      {success && <Alert type="success" message={success} onDismiss={() => setSuccess('')} />}

      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Students / Instructors"
              value={`${data.total_students} / ${data.total_instructors}`}
              sub={`${data.total_admins} admin account(s)`}
              icon={<Users className="h-5 w-5" />}
              accent="navy"
            />
            <StatCard
              label="Courses / Enrolments"
              value={`${data.total_courses} / ${data.total_enrollments}`}
              sub={`${data.total_assessments} total assessments`}
              icon={<BookOpen className="h-5 w-5" />}
              accent="amber"
            />
            <StatCard
              label="Submissions"
              value={data.total_submissions}
              sub={`${data.pending_review_questions} pending Q reviews`}
              icon={<ClipboardCheck className="h-5 w-5" />}
              accent="navy"
            />
            <StatCard
              label="Avg Score / Pass Rate"
              value={data.average_score_pct !== null ? `${data.average_score_pct}%` : '—'}
              sub={data.pass_rate_pct !== null ? `Pass rate: ${data.pass_rate_pct}%` : 'No submissions yet'}
              icon={<TrendingUp className="h-5 w-5" />}
              accent="emerald"
            />
          </div>

          {/* Quick Actions Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Link to="/admin/users" className="card card-hover p-4 flex items-center gap-3.5">
              <div className="rounded-xl bg-navy-50 p-2.5 text-navy shrink-0">
                <Users className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-navy">Users</p>
                <p className="text-xs text-slate-500 truncate">Create & manage accounts</p>
              </div>
            </Link>
            <Link to="/admin/courses" className="card card-hover p-4 flex items-center gap-3.5">
              <div className="rounded-xl bg-navy-50 p-2.5 text-navy shrink-0">
                <BookOpen className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-navy">Courses & Enrolment</p>
                <p className="text-xs text-slate-500 truncate">Assign teachers & students</p>
              </div>
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card p-5">
              <h2 className="text-base font-semibold text-navy mb-4">Average Score by Course</h2>
              {data.course_performance.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-500">No courses yet.</p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart
                      data={data.course_performance.map((c) => ({
                        code: c.course_code,
                        avg: c.average_score_pct ?? 0,
                      }))}
                      margin={{ top: 8, right: 12, left: -16, bottom: 8 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="code" tick={{ fontSize: 12, fill: '#475569' }} />
                      <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip formatter={(val: any) => [`${val}%`, 'Avg Score']} />
                      <Bar dataKey="avg" fill="#1F2A5C" radius={[6, 6, 0, 0]} maxBarSize={52} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            <div className="card p-5 flex flex-col justify-between">
              <div>
                <h2 className="text-base font-semibold text-navy mb-3">Quick Governance Summary</h2>
                <div className="space-y-3 text-sm">
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3.5">
                    <span className="flex items-center gap-2 text-slate-700"><GraduationCap className="h-4 w-4 text-navy" /> Active Enrolments</span>
                    <span className="font-bold text-navy">{data.total_enrollments}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-amberbrand-light/50 p-3.5">
                    <span className="flex items-center gap-2 text-slate-700"><Sparkles className="h-4 w-4 text-amberbrand-dark" /> AI Questions Awaiting Review</span>
                    <span className="font-bold text-navy">{data.pending_review_questions}</span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl bg-slate-50 p-3.5">
                    <span className="flex items-center gap-2 text-slate-700"><ClipboardCheck className="h-4 w-4 text-navy" /> Completed Graded Attempts</span>
                    <span className="font-bold text-navy">{data.total_submissions}</span>
                  </div>
                </div>
              </div>
              <Link to="/admin/reports" className="btn-amber mt-4 self-start text-xs">
                Export Platform CSV Reports
              </Link>
            </div>
          </div>

          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-navy">Recent Activity Across Platform</h2>
              <button
                type="button"
                onClick={() => openAttemptsModal(attemptSearch)}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Reset / Manage Attempts
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Course</th>
                    <th className="px-4 py-3">Assessment</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recent_submissions.map((r) => {
                    const warnings = r.tab_switch_warnings || 0
                    const isBlocked =
                      r.status === 'auto_submitted' &&
                      Boolean(r.termination_reason?.toLowerCase().includes('blocked'))
                    const isFlagged = isBlocked || r.status === 'auto_submitted' || warnings > 0
                    return (
                      <tr key={r.attempt_id} className={isBlocked ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50/70'}>
                        <td className="px-4 py-3 font-medium text-navy">{r.student_name}</td>
                        <td className="px-4 py-3 text-slate-600">{r.course_code}</td>
                        <td className="px-4 py-3 text-slate-700">{r.assessment_title}</td>
                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            {isBlocked ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 border border-rose-200 px-2.5 py-0.5 text-[11px] font-bold text-rose-700">
                                <ShieldAlert className="h-3 w-3" /> Blocked (Tab Switch)
                              </span>
                            ) : (
                              <StatusBadge status={r.status} />
                            )}
                            {r.termination_reason ? (
                              <span className="text-[11px] text-rose-700 leading-tight max-w-[220px]">
                                {r.termination_reason}
                              </span>
                            ) : warnings > 0 ? (
                              <span className="text-[11px] text-amber-800">
                                {warnings} warning{warnings === 1 ? '' : 's'}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold">
                          <span className={r.passed ? 'text-emerald-700' : 'text-rose-600'}>
                            {r.score}/{r.max_score} ({r.percentage}%)
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isFlagged ? (
                            <button
                              type="button"
                              disabled={resettingId === r.attempt_id}
                              onClick={() => handleResetAttempt(r.attempt_id, r.student_name, r.assessment_title)}
                              className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                              title="Reset blocked/flagged test so student can retake it"
                            >
                              <RotateCcw className="h-3 w-3" />
                              {resettingId === r.attempt_id ? 'Resetting...' : 'Reset Test'}
                            </button>
                          ) : (
                            <span className="text-xs text-slate-300" title="Normally submitted">—</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Search & Reset Any Attempt Modal */}
          <Modal
            open={attemptsModalOpen}
            title="Manage & Reset Student Test Attempts"
            onClose={() => setAttemptsModalOpen(false)}
            maxWidth="max-w-3xl"
          >
            <div className="space-y-4">
              <p className="text-xs text-slate-500">
                Resetting an attempt clears that student's previous submission (e.g., after a tab-switch auto-submit) so they can retake the assessment cleanly.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  openAttemptsModal(attemptSearch, flaggedOnly)
                }}
                className="flex flex-wrap gap-2"
              >
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={attemptSearch}
                    onChange={(e) => setAttemptSearch(e.target.value)}
                    placeholder="Search student name, email, course, or assessment..."
                    className="input-field pl-9 py-2 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !flaggedOnly
                    setFlaggedOnly(next)
                    openAttemptsModal(attemptSearch, next)
                  }}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                    flaggedOnly
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-rose-700 border-rose-200 hover:bg-rose-50'
                  }`}
                >
                  <ShieldAlert className="h-3.5 w-3.5 inline mr-1" />
                  Blocked / Flagged Only
                </button>
                <button type="submit" className="btn-primary py-2 px-4 text-xs">Search</button>
              </form>
              {attemptsLoading ? (
                <LoadingSpinner label="Loading attempts..." />
              ) : allAttempts.length === 0 ? (
                <p className="py-6 text-center text-xs text-slate-500">
                  {flaggedOnly ? 'No blocked or flagged test attempts found.' : 'No matching test attempts found.'}
                </p>
              ) : (
                <div className="max-h-80 overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
                  {allAttempts.map((a) => {
                    const warnings = a.tab_switch_warnings || 0
                    const isBlocked = Boolean(a.termination_reason?.toLowerCase().includes('blocked'))
                    const isFlagged = Boolean(a.is_flagged || isBlocked || a.status === 'auto_submitted' || warnings > 0)
                    return (
                      <div key={a.attempt_id} className={`p-3 flex flex-wrap items-center justify-between gap-2 text-xs ${isFlagged ? 'bg-rose-50/40' : 'hover:bg-slate-50'}`}>
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-semibold text-navy truncate">
                            {a.student_name} <span className="font-normal text-slate-400">({a.student_email})</span>
                          </p>
                          <p className="text-slate-600 truncate">
                            {a.course_code} · {a.assessment_title} ·{' '}
                            <span className={`font-semibold capitalize ${isBlocked ? 'text-rose-700' : ''}`}>
                              {isBlocked ? 'Blocked (Tab Switch)' : a.status.replace('_', ' ')}
                            </span>
                            {a.score !== null && a.max_score !== null ? ` · ${a.score}/${a.max_score} (${a.percentage}%)` : ''}
                          </p>
                          {a.termination_reason ? (
                            <p className="text-[11px] text-rose-700 font-medium">{a.termination_reason}</p>
                          ) : warnings > 0 ? (
                            <p className="text-[11px] text-amber-800">{warnings} integrity warning(s)</p>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          disabled={resettingId === a.attempt_id}
                          onClick={() => handleResetAttempt(a.attempt_id, a.student_name, a.assessment_title)}
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50 shrink-0 ${
                            isFlagged
                              ? 'border-rose-300 bg-rose-600 text-white hover:bg-rose-700'
                              : 'border-amberbrand/60 bg-amberbrand-light text-navy hover:bg-amberbrand'
                          }`}
                        >
                          <RotateCcw className="h-3 w-3" />
                          {resettingId === a.attempt_id ? 'Resetting...' : 'Reset'}
                        </button>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </Modal>
        </>
      )}
    </div>
  )
}
