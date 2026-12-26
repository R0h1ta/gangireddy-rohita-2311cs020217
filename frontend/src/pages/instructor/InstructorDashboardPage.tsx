import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  BookOpen,
  ClipboardCheck,
  Download,
  FileUp,
  Sparkles,
  TrendingUp,
  Users,
} from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { apiFetch, downloadWithAuth } from '../../lib/api'
import type { InstructorDashboard } from '../../types'
import { Alert, Breadcrumb, LoadingSpinner, StatCard, StatusBadge } from '../../components/UI'

export function InstructorDashboardPage() {
  const [data, setData] = useState<InstructorDashboard | null>(null)
  const [tab, setTab] = useState<'overview' | 'courses' | 'submissions'>('overview')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const load = async () => {
      try {
        const res = await apiFetch<InstructorDashboard>('/api/analytics/instructor/dashboard')
        setData(res)
      } catch (err: any) {
        setError(err.message || 'Failed to load instructor analytics')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  if (loading) return <LoadingSpinner label="Aggregating live class performance..." />

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Instructor Portal' }, { label: 'Analytics' }]} />
          <h1 className="text-2xl font-bold text-navy">Instructor Analytics</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time statistics computed directly from student submissions and question reviews.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link to="/instructor/materials" className="btn-secondary">
            <FileUp className="h-4 w-4" /> Upload Material
          </Link>
          <button
            onClick={() => downloadWithAuth('/api/reports/attempts.csv', 'learnlens-performance-report.csv')}
            className="btn-amber"
          >
            <Download className="h-4 w-4" /> Export CSV
          </button>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard
              label="Courses / Students"
              value={`${data.courses_count} / ${data.total_students}`}
              sub={`${data.materials_count} uploaded materials`}
              icon={<Users className="h-5 w-5" />}
              accent="navy"
            />
            <StatCard
              label="Pending AI Review"
              value={data.pending_review_questions}
              sub={`${data.approved_questions} approved questions`}
              icon={<Sparkles className="h-5 w-5" />}
              accent={data.pending_review_questions > 0 ? 'amber' : 'emerald'}
            />
            <StatCard
              label="Submissions"
              value={data.total_submissions}
              sub={`${data.published_assessments} published tests`}
              icon={<ClipboardCheck className="h-5 w-5" />}
              accent="navy"
            />
            <StatCard
              label="Class Avg / Pass Rate"
              value={data.average_score_pct !== null ? `${data.average_score_pct}%` : '—'}
              sub={data.pass_rate_pct !== null ? `Pass rate: ${data.pass_rate_pct}%` : 'No submissions yet'}
              icon={<TrendingUp className="h-5 w-5" />}
              accent="emerald"
            />
          </div>

          {data.pending_review_questions > 0 && (
            <div className="card border-amberbrand/50 bg-amberbrand-light/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Sparkles className="h-5 w-5 text-amberbrand-dark shrink-0" />
                <p className="text-sm text-navy">
                  You have <span className="font-bold">{data.pending_review_questions}</span> AI/draft question(s) waiting for review before they can be published.
                </p>
              </div>
              <Link to="/instructor/assessments?tab=mcq-bank" className="btn-primary text-xs py-2 self-start sm:self-auto">
                Review Questions →
              </Link>
            </div>
          )}

          {/* Clean Tab Switcher */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
            {[
              { id: 'overview', label: 'Overview & Charts' },
              { id: 'courses', label: `Courses (${data.course_performance.length})` },
              { id: 'submissions', label: `Recent Submissions (${data.recent_submissions.length})` },
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id as any)}
                className={`rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
                  tab === t.id
                    ? 'bg-navy text-white shadow-sm'
                    : 'text-slate-600 hover:bg-white hover:text-navy'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {tab === 'overview' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card p-5">
              <h2 className="text-base font-semibold text-navy mb-1">Topic Accuracy Across Classes</h2>
              <p className="text-xs text-slate-500 mb-4">Amber bars indicate topics averaging below 50%.</p>
              {data.topic_performance.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">No graded attempts yet.</p>
              ) : (
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.topic_performance} margin={{ top: 8, right: 12, left: -16, bottom: 24 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="topic" tick={{ fontSize: 11, fill: '#475569' }} interval={0} angle={-12} textAnchor="end" />
                      <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                      <Tooltip formatter={(val: any) => [`${val}%`, 'Avg Accuracy']} />
                      <ReferenceLine y={50} stroke="#d97706" strokeDasharray="4 4" />
                      <Bar dataKey="accuracy_pct" radius={[6, 6, 0, 0]} maxBarSize={48}>
                        {data.topic_performance.map((t, idx) => (
                          <Cell key={idx} fill={t.needs_attention ? '#F2B632' : '#1F2A5C'} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* At-Risk Students */}
            <div className="card p-5">
              <div className="flex items-center gap-2 mb-3">
                <AlertTriangle className="h-4 w-4 text-amberbrand-dark" />
                <h2 className="text-base font-semibold text-navy">Students Needing Support (&lt;50% Avg)</h2>
              </div>
              {data.at_risk_students.length === 0 ? (
                <p className="py-12 text-center text-sm text-slate-500">
                  No students are currently averaging below 50%.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {data.at_risk_students.map((st) => (
                    <div key={st.student_id} className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50/50 p-3.5">
                      <div className="min-w-0">
                        <p className="font-semibold text-navy text-sm truncate">{st.student_name}</p>
                        <p className="text-xs text-slate-500 truncate">{st.student_email} · {st.submissions_count} attempt(s)</p>
                      </div>
                      <span className="shrink-0 rounded-full bg-rose-100 px-3 py-1 text-xs font-bold text-rose-700">
                        {st.average_score_pct}%
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          )}

          {tab === 'courses' && (
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-navy" />
              <h2 className="text-base font-semibold text-navy">Course Summary</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Course</th>
                    <th className="px-4 py-3">Students</th>
                    <th className="px-4 py-3">Assessments</th>
                    <th className="px-4 py-3">Submissions</th>
                    <th className="px-4 py-3">Avg Score</th>
                    <th className="px-4 py-3">Pass Rate</th>
                    <th className="px-4 py-3">Pending Qs</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.course_performance.map((c) => (
                    <tr key={c.course_id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-navy">{c.course_code}</p>
                        <p className="text-xs text-slate-500">{c.course_title}</p>
                      </td>
                      <td className="px-4 py-3">{c.enrolled_students}</td>
                      <td className="px-4 py-3">{c.assessments_count}</td>
                      <td className="px-4 py-3">{c.submissions_count}</td>
                      <td className="px-4 py-3 font-medium">
                        {c.average_score_pct !== null ? `${c.average_score_pct}%` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {c.pass_rate_pct !== null ? `${c.pass_rate_pct}%` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        {c.pending_questions_count > 0 ? (
                          <span className="rounded-full bg-amberbrand-light px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                            {c.pending_questions_count}
                          </span>
                        ) : (
                          <span className="text-slate-400">0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          )}

          {tab === 'submissions' && (
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="text-base font-semibold text-navy">Recent Student Submissions</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Student</th>
                    <th className="px-4 py-3">Course / Assessment</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Score</th>
                    <th className="px-4 py-3 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recent_submissions.length === 0 ? (
                    <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500">No submissions yet.</td></tr>
                  ) : (
                    data.recent_submissions.map((r) => (
                      <tr key={r.attempt_id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3">
                          <p className="font-medium text-navy">{r.student_name}</p>
                          <p className="text-xs text-slate-500">{r.student_email}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-800">{r.assessment_title}</p>
                          <p className="text-xs text-slate-500">{r.course_code}</p>
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                        <td className="px-4 py-3 font-semibold">
                          <span className={r.passed ? 'text-emerald-700' : 'text-rose-600'}>
                            {r.score}/{r.max_score} ({r.percentage}%)
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Link to={`/student/results/${r.attempt_id}`} className="text-xs font-semibold text-navy hover:underline">
                            Inspect →
                          </Link>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
          )}
        </>
      )}
    </div>
  )
}
