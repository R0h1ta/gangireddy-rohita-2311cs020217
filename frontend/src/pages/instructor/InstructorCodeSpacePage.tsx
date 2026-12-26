import React, { useEffect, useState } from 'react'
import { Check, CheckCircle2, Code2, Eye, Lock, Play, Sparkles, Trash2, Users, X } from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type {
  CodeRunResult,
  CodeSubmission,
  CodingProblemDetail,
  CodingProblemSummary,
  Course,
  DifficultyLevel,
  QuestionStatus,
} from '../../types'
import { Alert, DifficultyBadge, EmptyState, LoadingSpinner, Modal, SourceBadge, StatusBadge } from '../../components/UI'

export function InstructorCodeSpacePage({
  embedded = false,
  onChanged,
}: {
  embedded?: boolean
  onChanged?: () => void
}) {
  const [courses, setCourses] = useState<Course[]>([])
  const [problems, setProblems] = useState<CodingProblemSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Generate AI modal
  const [genOpen, setGenOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [genCourseId, setGenCourseId] = useState('')
  const [genTopic, setGenTopic] = useState('')
  const [genDiff, setGenDiff] = useState<DifficultyLevel>('medium')

  // Inspect / review modal
  const [inspect, setInspect] = useState<CodingProblemDetail | null>(null)
  const [verifyResult, setVerifyResult] = useState<CodeRunResult | null>(null)
  const [verifying, setVerifying] = useState(false)

  // Student submissions modal
  const [subsProblem, setSubsProblem] = useState<CodingProblemSummary | null>(null)
  const [subsList, setSubsList] = useState<CodeSubmission[]>([])
  const [subsLoading, setSubsLoading] = useState(false)
  const [expandedSubId, setExpandedSubId] = useState<number | null>(null)

  const loadAll = async () => {
    try {
      const [cList, pList] = await Promise.all([
        apiFetch<Course[]>('/api/courses'),
        apiFetch<CodingProblemSummary[]>('/api/codespace/problems'),
      ])
      setCourses(cList)
      setProblems(pList)
      if (!genCourseId && cList.length > 0) setGenCourseId(String(cList[0].id))
      onChanged?.()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault()
    setGenerating(true)
    setError('')
    setSuccess('')
    try {
      const res = await apiFetch<{ problem: CodingProblemDetail; verification: CodeRunResult }>(
        '/api/codespace/problems/generate',
        {
          method: 'POST',
          body: JSON.stringify({
            course_id: Number(genCourseId),
            topic: genTopic.trim(),
            difficulty: genDiff,
          }),
        }
      )
      setGenOpen(false)
      setGenTopic('')
      setInspect(res.problem)
      setVerifyResult(res.verification)
      setSuccess(
        `AI generated "${res.problem.title}"! Auto-verification: ${res.verification.passed_count}/${res.verification.total_count} test cases passed.`
      )
      await loadAll()
    } catch (err: any) {
      setError(err.message || 'AI coding generation failed')
    } finally {
      setGenerating(false)
    }
  }

  const openInspect = async (id: number) => {
    setVerifyResult(null)
    try {
      const p = await apiFetch<CodingProblemDetail>(`/api/codespace/problems/${id}`)
      setInspect(p)
    } catch (err: any) {
      setError(err.message)
    }
  }

  const openSubmissions = async (problem: CodingProblemSummary) => {
    setSubsProblem(problem)
    setSubsLoading(true)
    setExpandedSubId(null)
    try {
      const rows = await apiFetch<CodeSubmission[]>(`/api/codespace/problems/${problem.id}/submissions`)
      setSubsList(rows)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSubsLoading(false)
    }
  }

  const handleVerify = async (id: number) => {
    setVerifying(true)
    try {
      setVerifyResult(await apiFetch<CodeRunResult>(`/api/codespace/problems/${id}/verify`, { method: 'POST' }))
    } catch (err: any) {
      setError(err.message)
    } finally {
      setVerifying(false)
    }
  }

  const handleStatus = async (id: number, status: QuestionStatus) => {
    try {
      const updated = await apiFetch<CodingProblemDetail>(`/api/codespace/problems/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      if (inspect?.id === id) setInspect(updated)
      setSuccess(`Problem marked as ${status.replace('_', ' ')}.`)
      await loadAll()
    } catch (err: any) {
      setError(err.message)
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this coding problem and its submissions?')) return
    try {
      await apiFetch(`/api/codespace/problems/${id}`, { method: 'DELETE' })
      if (inspect?.id === id) setInspect(null)
      setProblems((prev) => prev.filter((p) => p.id !== id))
    } catch (err: any) {
      setError(err.message)
    }
  }

  if (loading) return <LoadingSpinner label="Loading CodeSpaces Studio..." />

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          {embedded ? (
            <p className="text-sm text-slate-500">
              Generate Python coding problems with AI examples, visible &amp; hidden test cases, and auto-verified solutions. Only <span className="font-semibold text-navy">approved</span> problems can be added to assessments.
            </p>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-navy flex items-center gap-2">
                <Code2 className="h-6 w-6 text-amberbrand-dark" /> CodeSpaces Studio
              </h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Generate complete Python coding problems with AI examples, visible &amp; hidden test cases, and auto-verified reference solutions.
              </p>
            </>
          )}
        </div>
        <button onClick={() => setGenOpen(true)} className="btn-amber self-start sm:self-auto shrink-0">
          <Sparkles className="h-4 w-4" /> Generate AI Problem
        </button>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}
      {success && <Alert type="success" message={success} onDismiss={() => setSuccess('')} />}

      {problems.length === 0 ? (
        <EmptyState
          icon={<Code2 className="h-6 w-6" />}
          title="No coding problems yet"
          description="Generate a Python coding challenge with worked examples and test cases."
          action={<button onClick={() => setGenOpen(true)} className="btn-amber">Generate AI Problem</button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4">
          {problems.map((p) => (
            <div key={p.id} className="card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1.5">
                  <span className="rounded-md bg-navy px-2 py-0.5 text-[11px] font-semibold text-white">{p.course_code}</span>
                  <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">{p.topic}</span>
                  <DifficultyBadge level={p.difficulty} />
                  <SourceBadge source={p.source} />
                  <StatusBadge status={p.status} />
                </div>
                <h2 className="text-lg font-semibold text-navy">{p.title}</h2>
                <p className="text-xs text-slate-500 mt-1">
                  {p.visible_test_count} visible + {p.hidden_test_count} hidden test cases · {p.submissions_count} student submission(s)
                  {p.best_score_pct !== null ? ` · Avg score: ${p.best_score_pct}%` : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button onClick={() => openSubmissions(p)} className="btn-secondary py-1.5 px-3 text-xs border-navy/25 text-navy">
                  <Users className="h-3.5 w-3.5" /> Submissions ({p.submissions_count})
                </button>
                <button onClick={() => openInspect(p.id)} className="btn-secondary py-1.5 px-3 text-xs">
                  <Eye className="h-3.5 w-3.5" /> Inspect & Verify
                </button>
                {p.status !== 'approved' && (
                  <button onClick={() => handleStatus(p.id, 'approved')} className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                    <Check className="h-3.5 w-3.5 inline mr-1" /> Approve
                  </button>
                )}
                {p.status !== 'rejected' && (
                  <button onClick={() => handleStatus(p.id, 'rejected')} className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100">
                    <X className="h-3.5 w-3.5 inline mr-1" /> Reject
                  </button>
                )}
                <button onClick={() => handleDelete(p.id)} className="btn-danger py-1.5 px-2.5 text-xs">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* AI Generation Modal */}
      <Modal open={genOpen} title="Generate AI Coding Problem" onClose={() => setGenOpen(false)}>
        <form onSubmit={handleGenerate} className="space-y-4">
          <div>
            <label className="label-text">Course</label>
            <select value={genCourseId} onChange={(e) => setGenCourseId(e.target.value)} className="input-field" required>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title}</option>)}
            </select>
          </div>
          <div>
            <label className="label-text">Topic</label>
            <input value={genTopic} onChange={(e) => setGenTopic(e.target.value)} placeholder="e.g., Binary Search, Hash Maps, Sliding Window" className="input-field" required />
          </div>
          <div>
            <label className="label-text">Difficulty</label>
            <select value={genDiff} onChange={(e) => setGenDiff(e.target.value as DifficultyLevel)} className="input-field">
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>
          <p className="text-xs text-slate-500">
            AI generates the problem statement, worked examples, starter code, 2 visible + 4 hidden test cases, and a reference solution — then automatically runs the reference solution against every test case for verification!
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setGenOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={generating} className="btn-amber">
              <Sparkles className="h-4 w-4" />
              {generating ? 'Generating & Verifying...' : 'Generate Problem'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Inspect & Verify Modal */}
      <Modal
        open={!!inspect}
        title={inspect ? `${inspect.title} (${inspect.course_code})` : ''}
        onClose={() => setInspect(null)}
        maxWidth="max-w-3xl"
      >
        {inspect && (
          <div className="space-y-4 text-xs sm:text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <DifficultyBadge level={inspect.difficulty} />
                <StatusBadge status={inspect.status} />
                <span className="text-xs text-slate-500">Function: <code>{inspect.function_name}()</code></span>
              </div>
              <div className="flex gap-2">
                <button onClick={() => handleVerify(inspect.id)} disabled={verifying} className="btn-secondary py-1.5 px-3 text-xs">
                  <Play className="h-3.5 w-3.5" /> {verifying ? 'Testing...' : 'Verify Solution'}
                </button>
                {inspect.status !== 'approved' && (
                  <button onClick={() => handleStatus(inspect.id, 'approved')} className="btn-amber py-1.5 px-3 text-xs">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Approve for Students
                  </button>
                )}
              </div>
            </div>

            {verifyResult && (
              <div className={`rounded-xl border p-3 text-xs ${
                verifyResult.status === 'accepted' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}>
                <strong>Reference Verification:</strong> {verifyResult.passed_count}/{verifyResult.total_count} passed ({verifyResult.execution_ms} ms)
                {verifyResult.error_message && <p className="mt-1 font-mono">{verifyResult.error_message}</p>}
              </div>
            )}

            <div className="whitespace-pre-wrap text-slate-700 bg-slate-50 rounded-xl border border-slate-200 p-3.5">
              {inspect.description}
            </div>

            {inspect.examples.length > 0 && (
              <div>
                <h4 className="text-xs font-bold uppercase text-navy mb-2">Worked Examples</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {inspect.examples.map((ex, i) => (
                    <div key={i} className="rounded-xl border border-slate-200 p-3 text-xs space-y-1">
                      <p><strong>Input:</strong> <code>{ex.input}</code></p>
                      <p><strong>Output:</strong> <code>{ex.output}</code></p>
                      {ex.explanation && <p className="text-slate-500">{ex.explanation}</p>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <h4 className="text-xs font-bold uppercase text-navy mb-1">Starter Code</h4>
                <pre className="rounded-xl bg-slate-900 text-slate-100 p-3 text-[11px] overflow-x-auto">{inspect.starter_code}</pre>
              </div>
              <div>
                <h4 className="text-xs font-bold uppercase text-navy mb-1">Reference Solution (Hidden from Students)</h4>
                <pre className="rounded-xl bg-slate-900 text-emerald-300 p-3 text-[11px] overflow-x-auto">{inspect.reference_solution}</pre>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold uppercase text-navy mb-2">Test Cases ({inspect.test_cases.length})</h4>
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {inspect.test_cases.map((tc) => (
                  <div key={tc.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-mono">
                    <span className="inline-flex items-center gap-1.5 font-sans font-semibold text-navy">
                      {tc.is_hidden && <Lock className="h-3 w-3 text-amberbrand-dark" />}
                      #{tc.position} ({tc.is_hidden ? 'Hidden' : 'Sample'})
                    </span>
                    <span className="text-slate-600 truncate max-w-[260px]">args: {tc.input_json}</span>
                    <span className="text-emerald-700 font-semibold truncate max-w-[160px]">→ {tc.expected_json}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Student Submissions Modal */}
      <Modal
        open={!!subsProblem}
        title={subsProblem ? `Student Submissions — ${subsProblem.title}` : 'Submissions'}
        onClose={() => setSubsProblem(null)}
        maxWidth="max-w-3xl"
      >
        {subsLoading ? (
          <LoadingSpinner label="Loading student submissions..." />
        ) : subsList.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            No students have submitted code for this problem yet.
          </p>
        ) : (
          <div className="space-y-3 max-h-[68vh] overflow-y-auto pr-1">
            {subsList.map((s) => {
              const expanded = expandedSubId === s.id
              const badge =
                s.status === 'accepted'
                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                  : s.status === 'partial'
                  ? 'bg-amberbrand-light text-amber-900 border-amberbrand/50'
                  : 'bg-rose-50 text-rose-700 border-rose-200'
              return (
                <div key={s.id} className="rounded-xl border border-slate-200 overflow-hidden">
                  <button
                    onClick={() => setExpandedSubId(expanded ? null : s.id)}
                    className="w-full px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-slate-50 transition"
                  >
                    <div>
                      <p className="text-sm font-semibold text-navy">{s.student_name || `Student #${s.student_id}`}</p>
                      <p className="text-xs text-slate-500">
                        {new Date(s.submitted_at).toLocaleString()} · {s.execution_ms} ms
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold capitalize ${badge}`}>
                        {s.status.replace('_', ' ')}
                      </span>
                      <span className="text-sm font-bold text-navy">
                        {s.passed_count}/{s.total_count} ({s.score_pct}%)
                      </span>
                    </div>
                  </button>
                  {expanded && (
                    <div className="border-t border-slate-100 bg-slate-900 p-4">
                      {s.error_message && (
                        <p className="mb-2 text-xs font-mono text-rose-300">{s.error_message}</p>
                      )}
                      <pre className="text-xs text-emerald-200 overflow-x-auto whitespace-pre-wrap font-mono">
                        {s.source_code}
                      </pre>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </Modal>
    </div>
  )
}
