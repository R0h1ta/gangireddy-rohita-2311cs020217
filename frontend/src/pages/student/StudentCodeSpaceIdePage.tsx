import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import Editor from '@monaco-editor/react'
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Lock,
  Play,
  RotateCcw,
  Send,
  Terminal,
  XCircle,
} from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type { CodeRunResult, CodeSubmission, CodingProblemDetail } from '../../types'
import { Alert, DifficultyBadge, LoadingSpinner } from '../../components/UI'

export function StudentCodeSpaceIdePage() {
  const { problemId } = useParams<{ problemId: string }>()
  const [problem, setProblem] = useState<CodingProblemDetail | null>(null)
  const [code, setCode] = useState('')
  const [activeTab, setActiveTab] = useState<'problem' | 'submissions'>('problem')
  const [submissions, setSubmissions] = useState<CodeSubmission[]>([])
  const [runResult, setRunResult] = useState<CodeRunResult | null>(null)
  const [running, setRunning] = useState<'run' | 'submit' | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadProblem = async () => {
    if (!problemId) return
    try {
      const [p, subs] = await Promise.all([
        apiFetch<CodingProblemDetail>(`/api/codespace/problems/${problemId}`),
        apiFetch<CodeSubmission[]>(`/api/codespace/problems/${problemId}/submissions`),
      ])
      setProblem(p)
      setSubmissions(subs)
      setCode(subs.length > 0 ? subs[0].source_code : p.starter_code)
    } catch (err: any) {
      setError(err.message || 'Could not load coding problem')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadProblem()
  }, [problemId])

  const execute = async (mode: 'run' | 'submit') => {
    if (!problemId || running) return
    setRunning(mode)
    setError('')
    try {
      const res = await apiFetch<CodeRunResult>(
        `/api/codespace/problems/${problemId}/${mode}`,
        {
          method: 'POST',
          body: JSON.stringify({ source_code: code }),
        }
      )
      setRunResult(res)
      if (mode === 'submit') {
        const subs = await apiFetch<CodeSubmission[]>(`/api/codespace/problems/${problemId}/submissions`)
        setSubmissions(subs)
      }
    } catch (err: any) {
      setError(err.message || 'Execution failed')
    } finally {
      setRunning(null)
    }
  }

  if (loading) return <LoadingSpinner label="Loading CodeSpace editor..." />
  if (!problem) {
    return (
      <div className="space-y-4">
        <Alert type="error" message={error || 'Problem not found'} />
        <Link to="/student/codespace" className="btn-primary">Back to CodeSpaces</Link>
      </div>
    )
  }

  const statusBadgeStyle: Record<string, string> = {
    accepted: 'bg-emerald-500/15 text-emerald-700 border-emerald-300',
    partial: 'bg-amberbrand-light text-amber-900 border-amberbrand/50',
    wrong_answer: 'bg-rose-50 text-rose-700 border-rose-200',
    runtime_error: 'bg-rose-50 text-rose-700 border-rose-200',
    timeout: 'bg-amberbrand-light text-amber-900 border-amberbrand/50',
    blocked: 'bg-rose-50 text-rose-700 border-rose-200',
  }

  return (
    <div className="space-y-4">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/student/codespace" className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-navy mb-1">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Problems
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-bold text-navy">{problem.title}</h1>
            <span className="rounded-md bg-navy-50 px-2 py-0.5 text-xs font-semibold text-navy">{problem.course_code}</span>
            <DifficultyBadge level={problem.difficulty} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setCode(problem.starter_code)}
            className="btn-secondary py-2 px-3 text-xs"
            title="Reset to starter code"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
          <button
            onClick={() => execute('run')}
            disabled={running !== null}
            className="btn-secondary py-2 px-3.5 text-xs border-navy/30 text-navy"
          >
            <Play className="h-3.5 w-3.5" /> {running === 'run' ? 'Running...' : 'Run Samples'}
          </button>
          <button
            onClick={() => execute('submit')}
            disabled={running !== null}
            className="btn-amber py-2 px-4 text-xs"
          >
            <Send className="h-3.5 w-3.5" /> {running === 'submit' ? 'Grading...' : 'Submit Solution'}
          </button>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      {/* Split-Pane IDE */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4">
        {/* Left: Description & Examples */}
        <div className="xl:col-span-5 card overflow-hidden flex flex-col max-h-[78vh]">
          <div className="flex border-b border-slate-100 bg-slate-50 px-3 pt-2 gap-1">
            <button
              onClick={() => setActiveTab('problem')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg transition ${
                activeTab === 'problem' ? 'bg-white text-navy border-t border-x border-slate-200' : 'text-slate-500 hover:text-navy'
              }`}
            >
              Description
            </button>
            <button
              onClick={() => setActiveTab('submissions')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-t-lg transition ${
                activeTab === 'submissions' ? 'bg-white text-navy border-t border-x border-slate-200' : 'text-slate-500 hover:text-navy'
              }`}
            >
              Submissions ({submissions.length})
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-5 text-sm">
            {activeTab === 'problem' ? (
              <>
                <div>
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                    Topic: {problem.topic} · Entry function: <code className="text-navy">{problem.function_name}(...)</code>
                  </span>
                  <div className="mt-2 whitespace-pre-wrap text-slate-700 leading-relaxed">
                    {problem.description}
                  </div>
                </div>

                {problem.examples.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wide text-navy">Worked Examples</h3>
                    {problem.examples.map((ex, i) => (
                      <div key={i} className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs space-y-1.5">
                        <p className="font-semibold text-navy">Example {i + 1}</p>
                        <p><span className="font-semibold text-slate-600">Input:</span> <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200">{ex.input}</code></p>
                        <p><span className="font-semibold text-slate-600">Output:</span> <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200">{ex.output}</code></p>
                        {ex.explanation && <p className="text-slate-500 pt-0.5">{ex.explanation}</p>}
                      </div>
                    ))}
                  </div>
                )}

                {problem.constraints && (
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wide text-navy mb-1.5">Constraints</h3>
                    <div className="whitespace-pre-wrap rounded-xl bg-navy-50/50 border border-navy/10 p-3 text-xs text-slate-700 font-mono">
                      {problem.constraints}
                    </div>
                  </div>
                )}
              </>
            ) : submissions.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No submissions yet. Click <strong>Submit Solution</strong> to grade against all test cases!
              </p>
            ) : (
              <div className="space-y-2.5">
                {submissions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => setCode(s.source_code)}
                    className="w-full text-left rounded-xl border border-slate-200 p-3 hover:bg-slate-50 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold capitalize ${statusBadgeStyle[s.status] || 'bg-slate-100'}`}>
                        {s.status.replace('_', ' ')}
                      </span>
                      <span className="text-xs font-bold text-navy">{s.passed_count}/{s.total_count} ({s.score_pct}%)</span>
                    </div>
                    <p className="mt-1.5 text-[11px] text-slate-500">
                      {new Date(s.submitted_at).toLocaleString()} · {s.execution_ms} ms · Click to load code
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right: Monaco Editor + Test Results Console */}
        <div className="xl:col-span-7 flex flex-col gap-4">
          <div className="rounded-2xl overflow-hidden border border-slate-700 shadow-md bg-[#0f172a]">
            <div className="flex items-center justify-between px-4 py-2 bg-slate-900 border-b border-slate-700/80">
              <span className="text-xs font-medium text-slate-300 font-mono">solution.py</span>
              <span className="rounded-md bg-amberbrand/20 px-2 py-0.5 text-[11px] font-medium text-amberbrand">
                Python 3 · Sandboxed
              </span>
            </div>
            <div className="h-[360px] sm:h-[400px]">
              <Editor
                height="100%"
                defaultLanguage="python"
                theme="vs-dark"
                value={code}
                onChange={(val) => setCode(val ?? '')}
                options={{
                  minimap: { enabled: false },
                  fontSize: 13.5,
                  lineNumbers: 'on',
                  scrollBeyondLastLine: false,
                  automaticLayout: true,
                  tabSize: 4,
                  padding: { top: 12 },
                }}
              />
            </div>
          </div>

          {/* Console Output */}
          <div className="card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-navy">
                <Terminal className="h-4 w-4" /> Test Results
              </div>
              {runResult && (
                <div className="flex items-center gap-2 text-xs">
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-semibold capitalize ${statusBadgeStyle[runResult.status] || 'bg-slate-100'}`}>
                    {runResult.status === 'accepted' ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                    {runResult.status.replace('_', ' ')} ({runResult.passed_count}/{runResult.total_count})
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-500">
                    <Clock className="h-3 w-3" /> {runResult.execution_ms} ms
                  </span>
                </div>
              )}
            </div>

            {!runResult ? (
              <p className="text-xs text-slate-500 py-3">
                Click <strong>Run Samples</strong> to test visible cases, or <strong>Submit Solution</strong> to grade against all visible + hidden cases.
              </p>
            ) : runResult.error_message ? (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs font-mono text-rose-800 whitespace-pre-wrap">
                {runResult.error_message}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-64 overflow-y-auto">
                {runResult.results.map((r) => (
                  <div
                    key={r.test_case_id}
                    className={`rounded-xl border p-3 text-xs space-y-1 ${
                      r.passed ? 'bg-emerald-50/70 border-emerald-200' : 'bg-rose-50/70 border-rose-200'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-navy flex items-center gap-1">
                        {r.is_hidden && <Lock className="h-3 w-3 text-slate-500" />}
                        {r.is_hidden ? `Hidden Case #${r.position}` : `Sample Case #${r.position}`}
                      </span>
                      <span className={`font-bold ${r.passed ? 'text-emerald-700' : 'text-rose-700'}`}>
                        {r.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </div>
                    {!r.is_hidden && (
                      <>
                        <p className="font-mono text-[11px] text-slate-600 truncate">Args: {r.input}</p>
                        <p className="font-mono text-[11px] text-slate-700 truncate">Expected: {r.expected}</p>
                        <p className="font-mono text-[11px] text-navy truncate">Actual: {r.actual ?? '—'}</p>
                      </>
                    )}
                    {r.error && <p className="font-mono text-[11px] text-rose-700">{r.error}</p>}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
