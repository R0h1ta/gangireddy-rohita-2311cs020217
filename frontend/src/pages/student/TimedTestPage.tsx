import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Code2,
  Lock,
  Maximize2,
  Play,
  Save,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react'
import { ApiError, apiFetch } from '../../lib/api'
import type { AttemptResult, AttemptSession, CodeRunResult, OptionKey } from '../../types'
import { Alert, DifficultyBadge, LoadingSpinner, Modal } from '../../components/UI'

const MonacoEditor = lazy(() => import('@monaco-editor/react'))

function formatTime(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`
}

const MAX_VIOLATIONS = 3

function supportsFullscreen(): boolean {
  return typeof document !== 'undefined' && typeof document.documentElement.requestFullscreen === 'function'
}

export function TimedTestPage() {
  const { assessmentId } = useParams<{ assessmentId: string }>()
  const navigate = useNavigate()

  const [session, setSession] = useState<AttemptSession | null>(null)
  const [answers, setAnswers] = useState<Record<number, OptionKey | null>>({})
  const [codeAnswers, setCodeAnswers] = useState<Record<number, string>>({})
  const [codeRunResults, setCodeRunResults] = useState<Record<number, CodeRunResult | null>>({})
  const [codeRunningId, setCodeRunningId] = useState<number | null>(null)
  const [activeSection, setActiveSection] = useState<'mcq' | 'coding'>('mcq')
  const [currentIdx, setCurrentIdx] = useState(0)
  const [currentCodeIdx, setCurrentCodeIdx] = useState(0)
  const [remainingSec, setRemainingSec] = useState<number>(0)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [error, setError] = useState('')
  const [blockedMsg, setBlockedMsg] = useState('')

  // Fullscreen & tab-switch guard state
  const fsSupported = supportsFullscreen()
  const [examStarted, setExamStarted] = useState(!fsSupported)
  const [isFullscreen, setIsFullscreen] = useState(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement)
  )
  const [violations, setViolations] = useState(0)
  const [warningModal, setWarningModal] = useState<{ count: number; reason: string } | null>(null)

  const serverExpiresMsRef = useRef<number>(0)
  const autoSubmittedRef = useRef(false)
  const finalizedRef = useRef(false)
  const examStartedRef = useRef(!fsSupported)
  const violationsRef = useRef(0)
  const lastViolationAtRef = useRef(0)

  // Start or resume attempt immediately (server-synced timer survives page refresh)
  useEffect(() => {
    if (!assessmentId) return
    const loadSession = async () => {
      try {
        const res = await apiFetch<AttemptSession>(`/api/attempts/assessments/${assessmentId}/start`, {
          method: 'POST',
        })
        setSession(res)

        const initAnswers: Record<number, OptionKey | null> = {}
        for (const q of res.questions) initAnswers[q.question_id] = q.selected_option
        setAnswers(initAnswers)

        const initCode: Record<number, string> = {}
        for (const cp of res.coding_problems || []) initCode[cp.coding_problem_id] = cp.source_code
        setCodeAnswers(initCode)

        if (res.questions.length === 0 && (res.coding_problems?.length || 0) > 0) {
          setActiveSection('coding')
        }

        const serverNow = new Date(res.server_time).getTime()
        const expires = new Date(res.expires_at).getTime()
        const offset = serverNow - Date.now()
        serverExpiresMsRef.current = expires - offset
        setRemainingSec(Math.max(0, Math.floor((serverExpiresMsRef.current - Date.now()) / 1000)))
      } catch (err: any) {
        if (err instanceof ApiError && err.status === 409) {
          setBlockedMsg('You have already submitted this assessment. Duplicate submissions are not allowed.')
        } else {
          setBlockedMsg(err.message || 'Could not start assessment')
        }
      } finally {
        setLoading(false)
      }
    }
    loadSession()
  }, [assessmentId])

  const handleSubmit = useCallback(
    async (isAuto = false, reasonOverride?: string) => {
      if (!session || submitting || finalizedRef.current) return
      finalizedRef.current = true
      setSubmitting(true)
      setConfirmOpen(false)
      setError('')

      try {
        const payload = {
          answers: Object.entries(answers).map(([qid, opt]) => ({
            question_id: Number(qid),
            selected_option: opt,
          })),
          code_answers: Object.entries(codeAnswers).map(([cpid, source_code]) => ({
            coding_problem_id: Number(cpid),
            source_code,
          })),
          auto_submitted: isAuto,
          tab_switch_warnings: violationsRef.current,
          termination_reason: reasonOverride || (isAuto ? 'Time expired' : null),
        }
        const result = await apiFetch<AttemptResult>(`/api/attempts/${session.attempt_id}/submit`, {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {})
        }
        navigate(`/student/results/${result.attempt_id}`, { replace: true })
      } catch (err: any) {
        if (isAuto) {
          if (document.fullscreenElement) {
            document.exitFullscreen().catch(() => {})
          }
          navigate(`/student/results/${session.attempt_id}`, { replace: true })
        } else {
          finalizedRef.current = false
          setError(err.message || 'Submission failed')
          setSubmitting(false)
        }
      }
    },
    [session, answers, codeAnswers, submitting, navigate]
  )

  // Live countdown timer synced with server expires_at
  useEffect(() => {
    if (!session) return
    const interval = setInterval(() => {
      const rem = Math.max(0, Math.floor((serverExpiresMsRef.current - Date.now()) / 1000))
      setRemainingSec(rem)
      if (rem === 0 && !autoSubmittedRef.current) {
        autoSubmittedRef.current = true
        handleSubmit(true)
      }
    }, 1000)
    return () => clearInterval(interval)
  }, [session, handleSubmit])

  // Record a fullscreen exit / tab-switch / window-blur violation (debounced to prevent double-counting)
  const registerViolation = useCallback(
    (reason: string) => {
      if (!session || !examStartedRef.current || finalizedRef.current || autoSubmittedRef.current) return
      const now = Date.now()
      if (now - lastViolationAtRef.current < 1500) return
      lastViolationAtRef.current = now

      const nextCount = violationsRef.current + 1
      violationsRef.current = nextCount
      setViolations(nextCount)

      if (nextCount >= MAX_VIOLATIONS) {
        autoSubmittedRef.current = true
        setWarningModal({
          count: nextCount,
          reason: `${reason}. Maximum warnings (${MAX_VIOLATIONS}/${MAX_VIOLATIONS}) reached — submitting your assessment automatically.`,
        })
        handleSubmit(true, `Blocked: ${MAX_VIOLATIONS}/${MAX_VIOLATIONS} violations (${reason})`)
      } else {
        setWarningModal({ count: nextCount, reason })
      }
    },
    [session, handleSubmit]
  )

  const enterFullscreen = useCallback(async () => {
    if (!fsSupported) {
      examStartedRef.current = true
      setExamStarted(true)
      return
    }
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen()
      }
      setIsFullscreen(true)
      examStartedRef.current = true
      setExamStarted(true)
      setError('')
    } catch {
      setError('Fullscreen permission was blocked by your browser. Please allow fullscreen to continue the test.')
    }
  }, [fsSupported])

  // Enforce fullscreen & detect tab switches / window switches during active exam
  useEffect(() => {
    if (!session) return

    const onFullscreenChange = () => {
      const inFs = Boolean(document.fullscreenElement)
      setIsFullscreen(inFs)
      if (!inFs && examStartedRef.current && !finalizedRef.current) {
        registerViolation('Exited fullscreen mode')
      }
    }

    const onVisibilityChange = () => {
      if (document.hidden && examStartedRef.current && !finalizedRef.current) {
        registerViolation('Switched browser tab or minimized window')
      }
    }

    let blurTimer: number | undefined
    const onWindowBlur = () => {
      if (!examStartedRef.current || finalizedRef.current) return
      blurTimer = window.setTimeout(() => {
        if (!document.hasFocus() && !document.hidden && examStartedRef.current && !finalizedRef.current) {
          registerViolation('Moved focus away from the exam window')
        }
      }, 200)
    }

    document.addEventListener('fullscreenchange', onFullscreenChange)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('blur', onWindowBlur)
    return () => {
      if (blurTimer !== undefined) window.clearTimeout(blurTimer)
      document.removeEventListener('fullscreenchange', onFullscreenChange)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('blur', onWindowBlur)
    }
  }, [session, registerViolation])

  // Exit fullscreen cleanly if student leaves the test route
  useEffect(() => {
    return () => {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {})
      }
    }
  }, [])

  const selectOption = async (questionId: number, opt: OptionKey) => {
    if (!session || submitting || finalizedRef.current) return
    setAnswers((prev) => ({ ...prev, [questionId]: opt }))
    setSaving(true)
    try {
      await apiFetch(`/api/attempts/${session.attempt_id}/answers`, {
        method: 'PUT',
        body: JSON.stringify({ question_id: questionId, selected_option: opt }),
      })
    } catch (err: any) {
      if (err instanceof ApiError && err.status === 409) {
        navigate(`/student/results/${session.attempt_id}`, { replace: true })
      } else {
        setError(err.message || 'Could not auto-save answer')
      }
    } finally {
      setSaving(false)
    }
  }

  const saveCodeDraft = async (codingProblemId: number) => {
    if (!session || submitting || finalizedRef.current) return
    setSaving(true)
    try {
      await apiFetch(`/api/attempts/${session.attempt_id}/code`, {
        method: 'PUT',
        body: JSON.stringify({
          coding_problem_id: codingProblemId,
          source_code: codeAnswers[codingProblemId] ?? '',
        }),
      })
    } catch (err: any) {
      setError(err.message || 'Could not save code draft')
    } finally {
      setSaving(false)
    }
  }

  const runSampleTests = async (codingProblemId: number) => {
    if (!session || submitting || finalizedRef.current) return
    setCodeRunningId(codingProblemId)
    setError('')
    try {
      const res = await apiFetch<CodeRunResult>(
        `/api/attempts/${session.attempt_id}/code/${codingProblemId}/run`,
        {
          method: 'POST',
          body: JSON.stringify({ source_code: codeAnswers[codingProblemId] ?? '' }),
        }
      )
      setCodeRunResults((prev) => ({ ...prev, [codingProblemId]: res }))
    } catch (err: any) {
      setError(err.message || 'Sample test run failed')
    } finally {
      setCodeRunningId(null)
    }
  }

  if (loading) return <LoadingSpinner label="Starting assessment..." />

  if (blockedMsg) {
    return (
      <div className="max-w-lg mx-auto py-12">
        <div className="card p-8 text-center space-y-4">
          <h1 className="text-xl font-bold text-navy">Assessment Unavailable</h1>
          <p className="text-sm text-slate-600 leading-relaxed">{blockedMsg}</p>
          <button onClick={() => navigate('/student/assessments')} className="btn-primary">
            Return to Assessments
          </button>
        </div>
      </div>
    )
  }

  if (!session) return <LoadingSpinner />

  // Mandatory Fullscreen Start / Re-entry Gate (questions stay hidden until fullscreen is active!)
  if (fsSupported && (!examStarted || (!isFullscreen && !submitting && !finalizedRef.current))) {
    const isReentry = examStarted && !isFullscreen
    return (
      <div className="max-w-lg mx-auto py-10">
        <div className="card p-7 sm:p-8 space-y-5 border-navy/15 shadow-lg">
          <div className="flex items-start gap-3">
            <div className={`rounded-xl p-2.5 shrink-0 ${isReentry ? 'bg-rose-100 text-rose-700' : 'bg-navy text-amberbrand'}`}>
              {isReentry ? <ShieldAlert className="h-6 w-6" /> : <Maximize2 className="h-6 w-6" />}
            </div>
            <div>
              <h1 className="text-xl font-bold text-navy">
                {isReentry ? 'Return to Fullscreen to Continue' : 'Fullscreen Exam Mode Required'}
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {session.course_code} · {session.assessment_title}
              </p>
            </div>
          </div>

          {isReentry ? (
            <Alert
              type="error"
              message={`Fullscreen was exited (Warning ${violations} of ${MAX_VIOLATIONS}). Re-enter fullscreen now to continue — reaching ${MAX_VIOLATIONS} warnings will auto-submit your test.`}
            />
          ) : (
            <ul className="space-y-2 rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs sm:text-sm text-slate-700 list-disc pl-8">
              <li>This assessment runs in <strong>mandatory fullscreen mode</strong>.</li>
              <li><strong>Tab switching</strong>, minimizing, or leaving this window is restricted and counted as a warning.</li>
              <li>After <strong>{MAX_VIOLATIONS} warnings</strong>, your assessment will be <strong>automatically submitted</strong>.</li>
              <li>Your timer is synced with the server and stays saved if you refresh.</li>
            </ul>
          )}

          {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

          <div className="flex items-center justify-between gap-3 pt-1">
            <div className="inline-flex items-center gap-1.5 rounded-xl bg-amberbrand-light px-3 py-1.5 font-mono text-sm font-bold text-navy-dark">
              <Clock className="h-4 w-4" />
              {formatTime(remainingSec)}
            </div>
            <button onClick={enterFullscreen} className="btn-primary px-5 py-2.5">
              <Maximize2 className="h-4 w-4" />
              {isReentry ? 'Return to Fullscreen' : 'Enter Fullscreen & Start'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  const codingList = session.coding_problems || []
  const currentQ = session.questions[currentIdx]
  const currentCode = codingList[currentCodeIdx]
  const answeredCount = session.questions.filter((q) => Boolean(answers[q.question_id])).length
  const codingTouchedCount = codingList.filter(
    (cp) =>
      (codeAnswers[cp.coding_problem_id] || '').trim() !== '' &&
      (codeAnswers[cp.coding_problem_id] || '').trim() !== cp.starter_code.trim()
  ).length
  const lowTime = remainingSec <= 120
  const options: { key: OptionKey; text: string }[] = currentQ
    ? [
        { key: 'A', text: currentQ.option_a },
        { key: 'B', text: currentQ.option_b },
        { key: 'C', text: currentQ.option_c },
        { key: 'D', text: currentQ.option_d },
      ]
    : []

  return (
    <div className="space-y-4 pb-20 lg:pb-6">
      {/* Sticky Top Timer Bar */}
      <div className="sticky top-2 z-10 card px-4 py-3 sm:px-5 flex flex-wrap items-center justify-between gap-3 border-navy/15 shadow-md">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            {session.course_code} · {answeredCount}/{session.questions.length} MCQs
            {codingList.length > 0 ? ` · ${codingTouchedCount}/${codingList.length} Coding` : ''}
          </p>
          <h1 className="text-sm sm:text-base font-bold text-navy truncate">{session.assessment_title}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {saving && <span className="hidden sm:inline text-xs text-slate-400">Saving...</span>}
          <span
            className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold border ${
              violations === 0
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : violations === 1
                ? 'bg-amberbrand-light text-amber-900 border-amberbrand/50'
                : 'bg-rose-50 text-rose-700 border-rose-200'
            }`}
            title="Tab switches or exiting fullscreen trigger warnings; 3 warnings auto-submit."
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Warnings: {violations}/{MAX_VIOLATIONS}
          </span>
          <div
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-sm font-bold ${
              lowTime ? 'bg-rose-100 text-rose-700 animate-pulse' : 'bg-amberbrand-light text-navy-dark'
            }`}
          >
            <Clock className="h-4 w-4" />
            {formatTime(remainingSec)}
          </div>
          <button
            onClick={() => setConfirmOpen(true)}
            disabled={submitting}
            className="btn-primary py-1.5 px-3 text-xs sm:text-sm"
          >
            <Send className="h-3.5 w-3.5" /> Submit
          </button>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        <div className="lg:col-span-3 card p-5 sm:p-7">
          {activeSection === 'coding' && currentCode ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amberbrand px-2.5 py-1 text-xs font-bold text-navy-dark">
                    <Code2 className="h-3.5 w-3.5" /> Coding C{currentCodeIdx + 1} of {codingList.length}
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                    {currentCode.topic}
                  </span>
                  <DifficultyBadge level={currentCode.difficulty} />
                </div>
                <span className="text-xs font-medium text-slate-500">{currentCode.marks} mark(s)</span>
              </div>

              <div>
                <h2 className="text-lg font-bold text-navy">{currentCode.title}</h2>
                <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700 leading-relaxed">
                  {currentCode.description}
                </p>
                {currentCode.constraints && (
                  <p className="mt-2 text-xs text-slate-500">
                    <strong>Constraints:</strong> {currentCode.constraints}
                  </p>
                )}
              </div>

              {currentCode.examples.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {currentCode.examples.map((ex, i) => (
                    <div key={i} className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                      <p><strong>Input:</strong> <code>{ex.input}</code></p>
                      <p><strong>Output:</strong> <code>{ex.output}</code></p>
                      {ex.explanation && <p className="text-slate-500">{ex.explanation}</p>}
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-xl overflow-hidden border border-slate-300">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-3 py-2 text-xs text-slate-200">
                  <span className="font-mono">
                    Python 3 · function <strong>{currentCode.function_name}()</strong>
                    <span className="ml-2 text-slate-400">
                      ({currentCode.visible_test_count} sample + {currentCode.hidden_test_count} hidden tests)
                    </span>
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => saveCodeDraft(currentCode.coding_problem_id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-white/20"
                    >
                      <Save className="h-3 w-3" /> Save
                    </button>
                    <button
                      type="button"
                      disabled={codeRunningId === currentCode.coding_problem_id}
                      onClick={() => runSampleTests(currentCode.coding_problem_id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-amberbrand px-2.5 py-1 text-[11px] font-bold text-navy-dark hover:bg-amberbrand-dark"
                    >
                      <Play className="h-3 w-3" />
                      {codeRunningId === currentCode.coding_problem_id ? 'Running...' : 'Run Sample Tests'}
                    </button>
                  </div>
                </div>
                <Suspense
                  fallback={
                    <div className="h-72 bg-slate-900 text-slate-400 flex items-center justify-center text-xs">
                      Loading Python editor...
                    </div>
                  }
                >
                  <MonacoEditor
                    height="300px"
                    defaultLanguage="python"
                    theme="vs-dark"
                    value={codeAnswers[currentCode.coding_problem_id] ?? currentCode.starter_code}
                    onChange={(val) =>
                      setCodeAnswers((prev) => ({
                        ...prev,
                        [currentCode.coding_problem_id]: val ?? '',
                      }))
                    }
                    options={{
                      minimap: { enabled: false },
                      fontSize: 13,
                      scrollBeyondLastLine: false,
                      wordWrap: 'on',
                    }}
                  />
                </Suspense>
              </div>

              {codeRunResults[currentCode.coding_problem_id] && (() => {
                const rr = codeRunResults[currentCode.coding_problem_id]!
                return (
                  <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-navy">
                        Sample Tests: {rr.passed_count}/{rr.total_count} passed ({rr.execution_ms} ms)
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-500">
                        <Lock className="h-3 w-3" /> Hidden tests run on final submission
                      </span>
                    </div>
                    {rr.error_message && (
                      <pre className="rounded-lg bg-rose-50 border border-rose-200 p-2 text-rose-800 font-mono whitespace-pre-wrap">
                        {rr.error_message}
                      </pre>
                    )}
                    <div className="space-y-1.5">
                      {rr.results.map((item) => (
                        <div
                          key={item.test_case_id}
                          className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 font-mono ${
                            item.passed
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                              : 'border-rose-200 bg-rose-50 text-rose-900'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1.5 font-sans font-semibold">
                            {item.passed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <XCircle className="h-3.5 w-3.5" />}
                            Sample #{item.position}
                          </span>
                          <span className="truncate max-w-[220px]">in: {item.input}</span>
                          <span className="truncate max-w-[200px]">
                            got: {item.actual ?? item.error ?? '—'} (exp: {item.expected})
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })()}

              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (currentCodeIdx > 0) setCurrentCodeIdx((i) => i - 1)
                    else if (session.questions.length > 0) {
                      setActiveSection('mcq')
                      setCurrentIdx(session.questions.length - 1)
                    }
                  }}
                  disabled={currentCodeIdx === 0 && session.questions.length === 0}
                  className="btn-secondary"
                >
                  <ArrowLeft className="h-4 w-4" /> Previous
                </button>
                {currentCodeIdx < codingList.length - 1 ? (
                  <button type="button" onClick={() => setCurrentCodeIdx((i) => i + 1)} className="btn-primary">
                    Next Coding <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button type="button" onClick={() => setConfirmOpen(true)} className="btn-amber">
                    <CheckCircle2 className="h-4 w-4" /> Finish &amp; Submit
                  </button>
                )}
              </div>
            </div>
          ) : currentQ ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="rounded-lg bg-navy px-2.5 py-1 text-xs font-semibold text-white">
                    Q{currentIdx + 1} of {session.questions.length}
                  </span>
                  <span className="rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
                    {currentQ.topic}
                  </span>
                  <DifficultyBadge level={currentQ.difficulty} />
                </div>
                <span className="text-xs font-medium text-slate-500">{currentQ.marks} mark(s)</span>
              </div>

              <h2 className="mt-5 text-base sm:text-lg font-medium text-navy leading-relaxed">
                {currentQ.prompt}
              </h2>

              <div className="mt-6 space-y-3">
                {options.map((opt) => {
                  const selected = answers[currentQ.question_id] === opt.key
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => selectOption(currentQ.question_id, opt.key)}
                      className={`w-full flex items-start gap-3.5 rounded-2xl border-2 p-4 text-left transition active:scale-[0.99] ${
                        selected
                          ? 'border-navy bg-navy-50 shadow-sm'
                          : 'border-slate-200 bg-white hover:border-navy/40 hover:bg-slate-50'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-xs font-bold ${
                          selected ? 'bg-navy text-white' : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {opt.key}
                      </span>
                      <span className="text-sm sm:text-base text-slate-800 leading-snug pt-0.5">
                        {opt.text}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="mt-8 pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                <button
                  onClick={() => setCurrentIdx((i) => Math.max(0, i - 1))}
                  disabled={currentIdx === 0}
                  className="btn-secondary"
                >
                  <ArrowLeft className="h-4 w-4" /> Previous
                </button>
                {currentIdx < session.questions.length - 1 ? (
                  <button
                    onClick={() => setCurrentIdx((i) => Math.min(session.questions.length - 1, i + 1))}
                    className="btn-primary"
                  >
                    Next <ArrowRight className="h-4 w-4" />
                  </button>
                ) : codingList.length > 0 ? (
                  <button
                    onClick={() => {
                      setActiveSection('coding')
                      setCurrentCodeIdx(0)
                    }}
                    className="btn-amber"
                  >
                    Go to Coding Section <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button onClick={() => setConfirmOpen(true)} className="btn-amber">
                    <CheckCircle2 className="h-4 w-4" /> Finish &amp; Submit
                  </button>
                )}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500">No approved questions found in this assessment.</p>
          )}
        </div>

        {/* Question Navigator */}
        <div className="card p-5 space-y-4 h-fit">
          {session.questions.length > 0 && (
            <div>
              <h3 className="text-sm font-semibold text-navy mb-2.5">MCQ Navigator</h3>
              <div className="grid grid-cols-5 lg:grid-cols-4 gap-2">
                {session.questions.map((q, idx) => {
                  const isCurrent = activeSection === 'mcq' && idx === currentIdx
                  const isAnswered = Boolean(answers[q.question_id])
                  return (
                    <button
                      key={q.question_id}
                      onClick={() => {
                        setActiveSection('mcq')
                        setCurrentIdx(idx)
                      }}
                      className={`h-10 rounded-xl text-xs font-semibold transition border ${
                        isCurrent
                          ? 'bg-navy text-white border-navy ring-2 ring-navy/20'
                          : isAnswered
                          ? 'bg-amberbrand-light text-navy-dark border-amberbrand/60'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-navy/40'
                      }`}
                    >
                      {idx + 1}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {codingList.length > 0 && (
            <div className={session.questions.length > 0 ? 'pt-3 border-t border-slate-100' : ''}>
              <h3 className="text-sm font-semibold text-navy mb-2.5 flex items-center gap-1.5">
                <Code2 className="h-4 w-4 text-amberbrand-dark" /> Coding Problems
              </h3>
              <div className="space-y-1.5">
                {codingList.map((cp, idx) => {
                  const isCurrent = activeSection === 'coding' && idx === currentCodeIdx
                  const touched =
                    (codeAnswers[cp.coding_problem_id] || '').trim() !== '' &&
                    (codeAnswers[cp.coding_problem_id] || '').trim() !== cp.starter_code.trim()
                  return (
                    <button
                      key={cp.coding_problem_id}
                      onClick={() => {
                        setActiveSection('coding')
                        setCurrentCodeIdx(idx)
                      }}
                      className={`w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs font-semibold transition ${
                        isCurrent
                          ? 'bg-navy text-white border-navy'
                          : touched
                          ? 'bg-amberbrand-light text-navy-dark border-amberbrand/60'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-navy/40'
                      }`}
                    >
                      <span className="truncate">C{idx + 1}. {cp.title}</span>
                      <span className={`shrink-0 text-[10px] ${isCurrent ? 'text-amberbrand' : 'text-slate-400'}`}>
                        {cp.marks}m
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          <p className="text-[11px] text-slate-500 leading-snug pt-2 border-t border-slate-100">
            Answers save automatically. The timer continues on the server even if you refresh the page.
          </p>
        </div>
      </div>

      {/* Confirm Submit Modal */}
      <Modal open={confirmOpen} title="Submit Assessment?" onClose={() => setConfirmOpen(false)} maxWidth="max-w-md">
        <p className="text-sm text-slate-600">
          You have answered <span className="font-semibold text-navy">{answeredCount}</span> of{' '}
          <span className="font-semibold text-navy">{session.questions.length}</span> MCQ(s)
          {codingList.length > 0 && (
            <>
              {' '}and modified <span className="font-semibold text-navy">{codingTouchedCount}</span> of{' '}
              <span className="font-semibold text-navy">{codingList.length}</span> coding problem(s)
            </>
          )}.
        </p>
        <p className="mt-2 text-xs text-slate-500">
          Submitting will finalize and grade your assessment immediately on the server. Duplicate submissions are not allowed.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setConfirmOpen(false)} className="btn-secondary">Cancel</button>
          <button onClick={() => handleSubmit(false)} disabled={submitting} className="btn-primary">
            {submitting ? 'Submitting...' : 'Confirm & Submit'}
          </button>
        </div>
      </Modal>

      {/* Tab-Switch / Fullscreen Warning Modal */}
      <Modal
        open={Boolean(warningModal)}
        title={`Exam Integrity Warning (${warningModal?.count ?? violations}/${MAX_VIOLATIONS})`}
        onClose={() => setWarningModal(null)}
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <Alert
            type="error"
            message={warningModal?.reason || 'Please stay inside the exam window in fullscreen mode.'}
          />
          <p className="text-xs text-slate-600 leading-relaxed">
            {(warningModal?.count ?? violations) >= MAX_VIOLATIONS
              ? 'Your assessment is being submitted automatically.'
              : `You have ${MAX_VIOLATIONS - (warningModal?.count ?? violations)} warning(s) remaining before your assessment is automatically submitted.`}
          </p>
          {(warningModal?.count ?? violations) < MAX_VIOLATIONS && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setWarningModal(null)
                  if (fsSupported && !document.fullscreenElement) {
                    enterFullscreen()
                  }
                }}
                className="btn-primary"
              >
                {fsSupported && !isFullscreen ? 'Return to Fullscreen' : 'I Understand'}
              </button>
            </div>
          )}
        </div>
      </Modal>
    </div>
  )
}
