import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, BookOpen, CheckCircle2, Code2, Lock, Sparkles, XCircle } from 'lucide-react'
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
import { apiFetch } from '../../lib/api'
import type { AttemptResult, OptionKey } from '../../types'
import { Alert, LoadingSpinner, StatusBadge } from '../../components/UI'

export function ResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>()
  const [result, setResult] = useState<AttemptResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!attemptId) return
    const load = async () => {
      try {
        const res = await apiFetch<AttemptResult>(`/api/attempts/${attemptId}/result`)
        setResult(res)
      } catch (err: any) {
        setError(err.message || 'Failed to load result')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [attemptId])

  if (loading) return <LoadingSpinner label="Loading assessment result..." />
  if (error || !result) {
    return (
      <div className="space-y-4">
        <Alert type="error" message={error || 'Result not found'} />
        <Link to="/student/assessments" className="btn-primary">Back to Assessments</Link>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/student/assessments" className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-navy mb-2">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Assessments
          </Link>
          <h1 className="text-2xl font-bold text-navy">{result.assessment_title}</h1>
          <p className="text-sm text-slate-500">
            {result.course_code} · {result.course_title}
          </p>
        </div>
        <StatusBadge status={result.status} />
      </div>

      {/* Results Hidden Banner */}
      {!result.results_released && result.score === null ? (
        <div className="card p-8 text-center space-y-3 border-amberbrand/50 bg-amberbrand-light/30">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-amberbrand text-navy-dark">
            <Lock className="h-6 w-6" />
          </div>
          <h2 className="text-lg font-bold text-navy">Submission Recorded — Results Pending Release</h2>
          <p className="max-w-lg mx-auto text-sm text-slate-600">
            Your answers have been safely saved and graded server-side. Scores, correct answers, and explanations remain hidden until your instructor releases results for this assessment.
          </p>
        </div>
      ) : (
        <>
          {/* Score Hero Card */}
          <div className="card bg-navy text-white p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-amberbrand">Final Score</p>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="text-4xl sm:text-5xl font-bold">{result.percentage}%</span>
                <span className="text-lg text-white/75">
                  {result.score} / {result.max_score} marks
                </span>
              </div>
              <p className="mt-2 text-xs text-white/70">
                Passing mark: {result.passing_marks} · Submitted {result.submitted_at ? new Date(result.submitted_at).toLocaleString() : ''}
              </p>
            </div>
            <div className={`inline-flex items-center gap-2 self-start sm:self-center rounded-2xl px-5 py-3 text-sm font-bold ${
              result.passed ? 'bg-emerald-500 text-white' : 'bg-amberbrand text-navy-dark'
            }`}>
              {result.passed ? <CheckCircle2 className="h-5 w-5" /> : <AlertTriangle className="h-5 w-5" />}
              {result.passed ? 'PASSED' : 'NEEDS REVIEW'}
            </div>
          </div>

          {/* Topic Breakdown & Recommendations */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="card p-5">
              <h2 className="text-base font-semibold text-navy mb-3">Topic Breakdown</h2>
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={result.topic_breakdown} margin={{ top: 8, right: 10, left: -16, bottom: 16 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="topic" tick={{ fontSize: 11, fill: '#475569' }} />
                    <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 11, fill: '#64748b' }} />
                    <Tooltip formatter={(val: any) => [`${val}%`, 'Score']} />
                    <ReferenceLine y={50} stroke="#d97706" strokeDasharray="4 4" />
                    <Bar dataKey="percentage" radius={[6, 6, 0, 0]} maxBarSize={48}>
                      {result.topic_breakdown.map((t, i) => (
                        <Cell key={i} fill={t.needs_attention ? '#F2B632' : '#1F2A5C'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="card p-5">
              <h2 className="text-base font-semibold text-navy mb-3">Triggered Recommendations (&lt;50%)</h2>
              {result.recommendations.length === 0 ? (
                <div className="py-10 text-center">
                  <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
                  <p className="text-sm font-medium text-navy">Great job across all topics!</p>
                  <p className="text-xs text-slate-500 mt-1">You scored at or above 50% in every topic on this test.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {result.recommendations.map((rec) => (
                    <div key={rec.id} className="rounded-xl border border-amberbrand/40 bg-amberbrand-light/40 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-navy">{rec.topic}</span>
                        <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                          {rec.score_percentage.toFixed(0)}%
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-700 leading-relaxed">{rec.message}</p>
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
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
                        {rec.ai_generated && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-navy">
                            <Sparkles className="h-3 w-3 text-amberbrand-dark" /> Personalized by AI
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Question-by-Question Review */}
          {result.questions.length > 0 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-navy">MCQ Answer Review</h2>
            {result.questions.map((q) => {
              const opts: { key: OptionKey; text: string }[] = [
                { key: 'A', text: q.option_a },
                { key: 'B', text: q.option_b },
                { key: 'C', text: q.option_c },
                { key: 'D', text: q.option_d },
              ]
              return (
                <div key={q.question_id} className="card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-navy bg-navy-50 px-2.5 py-0.5 rounded-lg">
                        Q{q.position}
                      </span>
                      <span className="text-xs text-slate-500">{q.topic}</span>
                    </div>
                    {q.is_correct ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                        <CheckCircle2 className="h-4 w-4" /> Correct (+{q.marks_awarded})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600">
                        <XCircle className="h-4 w-4" /> {q.selected_option ? 'Incorrect' : 'Unanswered'} (0/{q.marks})
                      </span>
                    )}
                  </div>
                  <p className="text-sm sm:text-base font-medium text-navy">{q.prompt}</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {opts.map((opt) => {
                      const isCorrect = opt.key === q.correct_option
                      const isSelected = opt.key === q.selected_option
                      const cls = isCorrect
                        ? 'border-emerald-400 bg-emerald-50 text-emerald-900'
                        : isSelected
                        ? 'border-rose-300 bg-rose-50 text-rose-900'
                        : 'border-slate-200 bg-white text-slate-600'
                      return (
                        <div key={opt.key} className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 text-xs sm:text-sm ${cls}`}>
                          <span className="font-bold">{opt.key}.</span>
                          <span>{opt.text}</span>
                        </div>
                      )
                    })}
                  </div>
                  {q.explanation && (
                    <div className="rounded-xl bg-navy-50/70 border border-navy/10 px-4 py-3 text-xs sm:text-sm text-slate-700">
                      <span className="font-semibold text-navy">Explanation: </span>
                      {q.explanation}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          )}

          {/* Coding Problems Review */}
          {result.coding_results && result.coding_results.length > 0 && (
            <div className="space-y-4">
              <h2 className="text-lg font-semibold text-navy flex items-center gap-2">
                <Code2 className="h-5 w-5 text-amberbrand-dark" /> Coding Problem Results
              </h2>
              {result.coding_results.map((cr) => (
                <div key={cr.coding_problem_id} className="card p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-navy-dark bg-amberbrand-light px-2.5 py-0.5 rounded-lg">
                        C{cr.position}
                      </span>
                      <span className="font-bold text-navy">{cr.title}</span>
                      <span className="text-xs text-slate-500">{cr.topic}</span>
                    </div>
                    <span className="text-xs font-bold text-navy">
                      {cr.passed_count !== null && cr.total_count !== null
                        ? `${cr.passed_count}/${cr.total_count} tests · ${cr.marks_awarded ?? 0}/${cr.marks} marks`
                        : `${cr.marks} marks`}
                    </span>
                  </div>
                  {cr.error_message && (
                    <p className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800 font-mono">
                      {cr.error_message}
                    </p>
                  )}
                  <pre className="rounded-xl bg-slate-900 text-emerald-200 p-3.5 text-xs overflow-x-auto font-mono">
                    {cr.source_code || '# No code submitted'}
                  </pre>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
