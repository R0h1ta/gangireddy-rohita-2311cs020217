import React, { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Code2,
  Edit3,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  Plus,
  Rocket,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type {
  Assessment,
  AssessmentDetail,
  CodingProblemSummary,
  Course,
  Question,
  QuestionStatus,
} from '../../types'
import {
  Alert,
  Breadcrumb,
  DifficultyBadge,
  EmptyState,
  LoadingSpinner,
  Modal,
  SourceBadge,
  StatusBadge,
} from '../../components/UI'
import { QuestionBankPage } from './QuestionBankPage'
import { InstructorCodeSpacePage } from './InstructorCodeSpacePage'

type HubTab = 'exams' | 'question-bank'
type BankTypeFilter = 'all' | 'mcq' | 'coding'
type PickerFilter = 'all' | 'mcq' | 'coding'

export function InstructorAssessmentsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const rawTab = searchParams.get('tab')

  // Backward-compatible URL param mapping:
  // ?tab=mcq-bank -> question-bank (mcq), ?tab=coding-bank -> question-bank (coding)
  const initialHubTab: HubTab =
    rawTab === 'question-bank' || rawTab === 'mcq-bank' || rawTab === 'coding-bank'
      ? 'question-bank'
      : 'exams'
  const initialBankType: BankTypeFilter =
    rawTab === 'mcq-bank' ? 'mcq' : rawTab === 'coding-bank' ? 'coding' : 'all'

  const [activeTab, setActiveTabState] = useState<HubTab>(initialHubTab)
  const [bankType, setBankTypeState] = useState<BankTypeFilter>(initialBankType)

  useEffect(() => {
    if (rawTab === 'mcq-bank') {
      setActiveTabState('question-bank')
      setBankTypeState('mcq')
    } else if (rawTab === 'coding-bank') {
      setActiveTabState('question-bank')
      setBankTypeState('coding')
    } else if (rawTab === 'question-bank') {
      setActiveTabState('question-bank')
    } else {
      setActiveTabState('exams')
    }
  }, [rawTab])

  const setActiveTab = (tab: HubTab, type?: BankTypeFilter) => {
    setActiveTabState(tab)
    if (type) setBankTypeState(type)
    if (tab === 'exams') {
      setSearchParams({}, { replace: true })
    } else if (type === 'mcq') {
      setSearchParams({ tab: 'mcq-bank' }, { replace: true })
    } else if (type === 'coding') {
      setSearchParams({ tab: 'coding-bank' }, { replace: true })
    } else {
      setSearchParams({ tab: 'question-bank' }, { replace: true })
    }
  }

  const [courses, setCourses] = useState<Course[]>([])
  const [assessments, setAssessments] = useState<Assessment[]>([])
  const [allQuestions, setAllQuestions] = useState<Question[]>([])
  const [allCoding, setAllCoding] = useState<CodingProblemSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Exams list filters
  const [search, setSearch] = useState('')
  const [filterCourse, setFilterCourse] = useState('')
  const [filterStatus, setFilterStatus] = useState('')

  // Combined Question Bank filters (when bankType === 'all')
  const [bankSearch, setBankSearch] = useState('')
  const [bankCourse, setBankCourse] = useState('')
  const [bankStatus, setBankStatus] = useState('')

  // Unified Create / Edit Assessment Builder modal (NO hidden sub-tabs!)
  const [builderOpen, setBuilderOpen] = useState(false)
  const [editingId, setEditingId] = useState<number | null>(null)
  const [saving, setSaving] = useState(false)
  const [pickerFilter, setPickerFilter] = useState<PickerFilter>('all')
  const [pickerSearch, setPickerSearch] = useState('')

  // Dedicated Extend Deadline modal
  const [deadlineTarget, setDeadlineTarget] = useState<Assessment | null>(null)
  const [deadlineValue, setDeadlineValue] = useState('')
  const [reopenIfClosed, setReopenIfClosed] = useState(true)
  const [savingDeadline, setSavingDeadline] = useState(false)

  const [form, setForm] = useState({
    course_id: '',
    title: '',
    description: '',
    duration_minutes: 30,
    passing_marks: 5,
    due_at: '',
    mcqMarks: {} as Record<number, number>,
    codingMarks: {} as Record<number, number>,
  })

  const toDatetimeLocalValue = (iso: string | null | undefined): string => {
    if (!iso) return ''
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    const pad = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
  }

  const loadAll = async () => {
    try {
      const [cList, aList, qList, cpList] = await Promise.all([
        apiFetch<Course[]>('/api/courses'),
        apiFetch<Assessment[]>('/api/assessments'),
        apiFetch<Question[]>('/api/questions'),
        apiFetch<CodingProblemSummary[]>('/api/codespace/problems'),
      ])
      setCourses(cList)
      setAssessments(aList)
      setAllQuestions(qList)
      setAllCoding(cpList)
      if (!form.course_id && cList.length > 0) {
        setForm((prev) => ({ ...prev, course_id: String(cList[0].id) }))
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load assessments hub')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const courseMap = useMemo(
    () => Object.fromEntries(courses.map((c) => [c.id, c])),
    [courses]
  )
  const approvedQuestions = useMemo(
    () => allQuestions.filter((q) => q.status === 'approved'),
    [allQuestions]
  )
  const approvedCoding = useMemo(
    () => allCoding.filter((p) => p.status === 'approved'),
    [allCoding]
  )
  const pendingMcqCount = useMemo(
    () => allQuestions.filter((q) => q.status === 'pending_review').length,
    [allQuestions]
  )
  const pendingCodingCount = useMemo(
    () => allCoding.filter((p) => p.status === 'pending_review').length,
    [allCoding]
  )
  const totalPendingCount = pendingMcqCount + pendingCodingCount
  const publishedCount = useMemo(
    () => assessments.filter((a) => a.status === 'published').length,
    [assessments]
  )

  const filteredAssessments = useMemo(() => {
    const q = search.trim().toLowerCase()
    return assessments.filter((a) => {
      if (filterCourse && String(a.course_id) !== filterCourse) return false
      if (filterStatus && a.status !== filterStatus) return false
      if (
        q &&
        !a.title.toLowerCase().includes(q) &&
        !a.course_code.toLowerCase().includes(q) &&
        !a.description.toLowerCase().includes(q)
      ) {
        return false
      }
      return true
    })
  }, [assessments, search, filterCourse, filterStatus])

  // Combined bank items (MCQs + Coding together!)
  const combinedBankItems = useMemo(() => {
    const s = bankSearch.trim().toLowerCase()
    const items: Array<
      | { kind: 'mcq'; key: string; course_id: number; course_code: string; topic: string; difficulty: Question['difficulty']; status: QuestionStatus; source: Question['source']; title: string; raw: Question; created_at: string }
      | { kind: 'coding'; key: string; course_id: number; course_code: string; topic: string; difficulty: CodingProblemSummary['difficulty']; status: QuestionStatus; source: CodingProblemSummary['source']; title: string; raw: CodingProblemSummary; created_at: string }
    > = []

    for (const q of allQuestions) {
      if (bankCourse && String(q.course_id) !== bankCourse) continue
      if (bankStatus && q.status !== bankStatus) continue
      if (s && !q.prompt.toLowerCase().includes(s) && !q.topic.toLowerCase().includes(s)) continue
      items.push({
        kind: 'mcq',
        key: `mcq-${q.id}`,
        course_id: q.course_id,
        course_code: courseMap[q.course_id]?.code || `C#${q.course_id}`,
        topic: q.topic,
        difficulty: q.difficulty,
        status: q.status,
        source: q.source,
        title: q.prompt,
        raw: q,
        created_at: q.created_at,
      })
    }
    for (const cp of allCoding) {
      if (bankCourse && String(cp.course_id) !== bankCourse) continue
      if (bankStatus && cp.status !== bankStatus) continue
      if (s && !cp.title.toLowerCase().includes(s) && !cp.topic.toLowerCase().includes(s)) continue
      items.push({
        kind: 'coding',
        key: `coding-${cp.id}`,
        course_id: cp.course_id,
        course_code: cp.course_code,
        topic: cp.topic,
        difficulty: cp.difficulty,
        status: cp.status,
        source: cp.source,
        title: cp.title,
        raw: cp,
        created_at: cp.created_at,
      })
    }
    return items.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  }, [allQuestions, allCoding, bankCourse, bankStatus, bankSearch, courseMap])

  // Combined approved picker inside New / Edit Assessment modal
  const courseMcqs = useMemo(
    () => approvedQuestions.filter((q) => String(q.course_id) === form.course_id),
    [approvedQuestions, form.course_id]
  )
  const courseCoding = useMemo(
    () => approvedCoding.filter((p) => String(p.course_id) === form.course_id),
    [approvedCoding, form.course_id]
  )

  const pickerItems = useMemo(() => {
    const s = pickerSearch.trim().toLowerCase()
    const list: Array<
      | { kind: 'mcq'; key: string; id: number; topic: string; difficulty: Question['difficulty']; text: string; meta: string }
      | { kind: 'coding'; key: string; id: number; topic: string; difficulty: CodingProblemSummary['difficulty']; text: string; meta: string }
    > = []

    if (pickerFilter === 'all' || pickerFilter === 'mcq') {
      for (const q of courseMcqs) {
        if (s && !q.prompt.toLowerCase().includes(s) && !q.topic.toLowerCase().includes(s)) continue
        list.push({
          kind: 'mcq',
          key: `mcq-${q.id}`,
          id: q.id,
          topic: q.topic,
          difficulty: q.difficulty,
          text: q.prompt,
          meta: 'Multiple Choice',
        })
      }
    }
    if (pickerFilter === 'all' || pickerFilter === 'coding') {
      for (const cp of courseCoding) {
        if (s && !cp.title.toLowerCase().includes(s) && !cp.topic.toLowerCase().includes(s)) continue
        list.push({
          kind: 'coding',
          key: `coding-${cp.id}`,
          id: cp.id,
          topic: cp.topic,
          difficulty: cp.difficulty,
          text: cp.title,
          meta: `${cp.visible_test_count} sample + ${cp.hidden_test_count} hidden tests`,
        })
      }
    }
    return list
  }, [courseMcqs, courseCoding, pickerFilter, pickerSearch])

  const selectedMcqCount = Object.keys(form.mcqMarks).length
  const selectedCodingCount = Object.keys(form.codingMarks).length
  const computedTotalMarks = useMemo(() => {
    const mSum = Object.values(form.mcqMarks).reduce((acc, v) => acc + (Number(v) || 0), 0)
    const cSum = Object.values(form.codingMarks).reduce((acc, v) => acc + (Number(v) || 0), 0)
    return Math.round((mSum + cSum) * 100) / 100
  }, [form.mcqMarks, form.codingMarks])

  const openCreate = () => {
    setEditingId(null)
    setPickerFilter('all')
    setPickerSearch('')
    setForm({
      course_id: courses[0] ? String(courses[0].id) : '',
      title: '',
      description: '',
      duration_minutes: 30,
      passing_marks: 5,
      due_at: '',
      mcqMarks: {},
      codingMarks: {},
    })
    setBuilderOpen(true)
  }

  const openEdit = async (assessmentId: number) => {
    setError('')
    try {
      const detail = await apiFetch<AssessmentDetail>(`/api/assessments/${assessmentId}`)
      const mcqMap: Record<number, number> = {}
      for (const q of detail.questions || []) mcqMap[q.question_id] = q.marks
      const codeMap: Record<number, number> = {}
      for (const cp of detail.coding_problems || []) codeMap[cp.coding_problem_id] = cp.marks
      setEditingId(detail.id)
      setPickerFilter('all')
      setPickerSearch('')
      setForm({
        course_id: String(detail.course_id),
        title: detail.title,
        description: detail.description,
        duration_minutes: detail.duration_minutes,
        passing_marks: detail.passing_marks,
        due_at: toDatetimeLocalValue(detail.due_at),
        mcqMarks: mcqMap,
        codingMarks: codeMap,
      })
      setBuilderOpen(true)
    } catch (err: any) {
      setError(err.message || 'Could not load assessment details')
    }
  }

  const toggleMcq = (id: number) => {
    setForm((prev) => {
      const next = { ...prev.mcqMarks }
      if (id in next) delete next[id]
      else next[id] = 1
      return { ...prev, mcqMarks: next }
    })
  }

  const toggleCoding = (id: number) => {
    setForm((prev) => {
      const next = { ...prev.codingMarks }
      if (id in next) delete next[id]
      else next[id] = 10
      return { ...prev, codingMarks: next }
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')

    if (form.title.trim().length < 3) {
      setError('Assessment title must be at least 3 characters.')
      return
    }
    if (selectedMcqCount === 0 && selectedCodingCount === 0) {
      setError('Select at least one approved MCQ or one approved coding problem.')
      return
    }
    if (computedTotalMarks > 0 && form.passing_marks > computedTotalMarks) {
      setError(`Passing marks (${form.passing_marks}) cannot exceed total marks (${computedTotalMarks}). Lower Passing Marks or select more questions.`)
      return
    }

    const payload = {
      title: form.title.trim(),
      description: form.description.trim(),
      duration_minutes: form.duration_minutes,
      passing_marks: form.passing_marks,
      due_at: form.due_at ? new Date(form.due_at).toISOString() : null,
      questions: Object.entries(form.mcqMarks).map(([qid, marks]) => ({
        question_id: Number(qid),
        marks: Math.max(0.5, Number(marks) || 1),
      })),
      coding_problems: Object.entries(form.codingMarks).map(([cpid, marks]) => ({
        coding_problem_id: Number(cpid),
        marks: Math.max(0.5, Number(marks) || 10),
      })),
    }

    setSaving(true)
    try {
      if (editingId) {
        await apiFetch(`/api/assessments/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        })
        setSuccess(`Updated "${payload.title}" (${selectedMcqCount} MCQ + ${selectedCodingCount} Coding).`)
      } else {
        await apiFetch('/api/assessments', {
          method: 'POST',
          body: JSON.stringify({
            course_id: Number(form.course_id),
            ...payload,
          }),
        })
        setSuccess(`Created draft "${payload.title}" with ${selectedMcqCount} MCQ(s) and ${selectedCodingCount} coding problem(s).`)
      }
      setBuilderOpen(false)
      await loadAll()
    } catch (err: any) {
      setError(err.message || 'Failed to save assessment')
    } finally {
      setSaving(false)
    }
  }

  const patchAssessment = async (id: number, body: Record<string, any>, msg: string) => {
    setError('')
    setSuccess('')
    try {
      await apiFetch(`/api/assessments/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      })
      setSuccess(msg)
      await loadAll()
    } catch (err: any) {
      setError(err.message)
    }
  }

  const openExtendDeadline = (a: Assessment) => {
    setDeadlineTarget(a)
    setDeadlineValue(toDatetimeLocalValue(a.due_at) || toDatetimeLocalValue(new Date(Date.now() + 2 * 86400_000).toISOString()))
    setReopenIfClosed(a.status === 'closed')
  }

  const bumpDeadlineDays = (days: number) => {
    const base = deadlineValue ? new Date(deadlineValue) : new Date()
    const validBase = Number.isNaN(base.getTime()) || base < new Date() ? new Date() : base
    validBase.setDate(validBase.getDate() + days)
    setDeadlineValue(toDatetimeLocalValue(validBase.toISOString()))
  }

  const handleSaveDeadline = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!deadlineTarget) return
    setSavingDeadline(true)
    setError('')
    setSuccess('')
    try {
      const body: Record<string, any> = {
        due_at: deadlineValue ? new Date(deadlineValue).toISOString() : null,
      }
      if (deadlineTarget.status === 'closed' && reopenIfClosed) {
        body.status = 'published'
      }
      await apiFetch(`/api/assessments/${deadlineTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify(body),
      })
      setSuccess(
        deadlineValue
          ? `Deadline updated for "${deadlineTarget.title}" (synced to Calendar).`
          : `Deadline cleared for "${deadlineTarget.title}".`
      )
      setDeadlineTarget(null)
      await loadAll()
    } catch (err: any) {
      setError(err.message || 'Could not update deadline.')
    } finally {
      setSavingDeadline(false)
    }
  }

  const handleDeleteAssessment = async (id: number) => {
    if (!confirm('Delete this assessment and all student attempts?')) return
    try {
      await apiFetch(`/api/assessments/${id}`, { method: 'DELETE' })
      setAssessments((prev) => prev.filter((a) => a.id !== id))
      setSuccess('Assessment deleted.')
    } catch (err: any) {
      setError(err.message)
    }
  }

  const quickUpdateStatus = async (kind: 'mcq' | 'coding', id: number, status: QuestionStatus) => {
    setError('')
    try {
      const url = kind === 'mcq' ? `/api/questions/${id}` : `/api/codespace/problems/${id}`
      await apiFetch(url, { method: 'PATCH', body: JSON.stringify({ status }) })
      setSuccess(`${kind === 'mcq' ? 'MCQ' : 'Coding problem'} marked as ${status.replace('_', ' ')}.`)
      await loadAll()
    } catch (err: any) {
      setError(err.message)
    }
  }

  if (loading) return <LoadingSpinner label="Loading Assessments & Exams..." />

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Analytics', to: '/instructor' }, { label: 'Assessments & Exams' }]} />
          <h1 className="text-2xl font-bold text-navy flex items-center gap-2">
            <ClipboardCheck className="h-6 w-6 text-amberbrand-dark" /> Assessments &amp; Exams
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Create exams combining MCQs and Python coding questions in one place, and manage all questions in one unified bank.
          </p>
        </div>
        <button onClick={openCreate} className="btn-primary self-start sm:self-auto shrink-0">
          <Plus className="h-4 w-4" /> New Assessment
        </button>
      </div>

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Assessments</p>
          <p className="mt-1 text-2xl font-bold text-navy">{assessments.length}</p>
          <p className="text-xs text-slate-500 mt-0.5">{publishedCount} published</p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Approved Questions</p>
          <p className="mt-1 text-2xl font-bold text-navy">{approvedQuestions.length + approvedCoding.length}</p>
          <p className="text-xs text-slate-500 mt-0.5">
            {approvedQuestions.length} MCQ · {approvedCoding.length} Coding
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Pending Review</p>
          <p className={`mt-1 text-2xl font-bold ${totalPendingCount > 0 ? 'text-amber-700' : 'text-navy'}`}>
            {totalPendingCount}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">
            {pendingMcqCount} MCQ · {pendingCodingCount} Coding
          </p>
        </div>
        <div className="card p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Total Submissions</p>
          <p className="mt-1 text-2xl font-bold text-navy">
            {assessments.reduce((acc, a) => acc + (a.attempt_count || 0), 0)}
          </p>
          <p className="text-xs text-slate-500 mt-0.5">Across all exams</p>
        </div>
      </div>

      {/* ONLY 2 clean top-level tabs: Exams vs Unified Question Bank */}
      <div className="flex flex-wrap items-center gap-1.5 rounded-2xl bg-slate-200/60 p-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('exams')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${activeTab === 'exams' ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy'
            }`}
        >
          <ClipboardCheck className="h-4 w-4" />
          Exams &amp; Assessments ({assessments.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('question-bank', 'all')}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${activeTab === 'question-bank' ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy'
            }`}
        >
          <Sparkles className="h-4 w-4" />
          Question Bank — MCQs &amp; Coding ({allQuestions.length + allCoding.length})
          {totalPendingCount > 0 && (
            <span className="rounded-full bg-amberbrand px-1.5 py-0.5 text-[10px] font-bold text-navy-dark">
              {totalPendingCount}
            </span>
          )}
        </button>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}
      {success && <Alert type="success" message={success} onDismiss={() => setSuccess('')} />}

      {/* TAB 1: Exams & Assessments */}
      {activeTab === 'exams' && (
        <div className="space-y-4">
          <div className="card p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search assessments..."
                className="input-field pl-9 py-2 text-sm"
              />
            </div>
            <select value={filterCourse} onChange={(e) => setFilterCourse(e.target.value)} className="input-field py-2 text-sm">
              <option value="">All Courses</option>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
              ))}
            </select>
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="input-field py-2 text-sm">
              <option value="">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="published">Published</option>
              <option value="closed">Closed</option>
            </select>
          </div>

          {filteredAssessments.length === 0 ? (
            <EmptyState
              icon={<ClipboardCheck className="h-6 w-6" />}
              title={assessments.length === 0 ? 'No assessments created yet' : 'No matching assessments'}
              description="Click New Assessment to combine MCQs and Python coding problems inside one timed exam."
              action={
                assessments.length === 0 ? (
                  <button onClick={openCreate} className="btn-primary">Create First Assessment</button>
                ) : undefined
              }
            />
          ) : (
            <div className="card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50/80 border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3.5">Assessment</th>
                      <th className="px-3 py-3.5">Course</th>
                      <th className="px-3 py-3.5 text-center">Questions</th>
                      <th className="px-3 py-3.5 whitespace-nowrap">Duration</th>
                      <th className="px-3 py-3.5 text-center whitespace-nowrap">Pass Mark</th>
                      <th className="px-3 py-3.5">Status</th>
                      <th className="px-3 py-3.5">Results</th>
                      <th className="px-3 py-3.5 text-center">Flags</th>
                      <th className="px-3 py-3.5 text-center">Submissions</th>
                      <th className="px-3 py-3.5 text-center">Average</th>
                      <th className="px-3 py-3.5 text-center whitespace-nowrap">Pass Rate</th>
                      <th className="px-3 py-3.5 whitespace-nowrap">Created</th>
                      <th className="px-4 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredAssessments.map((a) => {
                      const mcqCount = a.mcq_count ?? a.question_count
                      const codingCount = a.coding_count ?? 0
                      const totalQ = a.question_count
                      const passPct = a.total_marks > 0 ? Math.round((a.passing_marks / a.total_marks) * 100) : 0
                      const flagsCount = a.flags_count ?? 0
                      const enrolledCount = a.enrolled_count ?? 0
                      const avgScore = a.average_score_pct ?? null
                      const passRate = a.pass_rate_pct ?? null
                      const createdText = new Date(a.created_at).toLocaleDateString('en-GB', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                      })
                      const scoreColor = (v: number) =>
                        v >= 70 ? 'text-emerald-600' : v >= 50 ? 'text-amber-600' : 'text-rose-600'
                      const statusPill =
                        a.status === 'published'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : a.status === 'draft'
                          ? 'bg-amberbrand-light text-amber-900 border border-amberbrand/40'
                          : 'bg-slate-100 text-slate-600 border border-slate-200'
                      const statusText =
                        a.status === 'published' ? 'Published' : a.status === 'draft' ? 'Draft' : 'Closed'

                      return (
                        <tr key={a.id} className="hover:bg-slate-50/60 transition align-middle">
                          <td className="px-5 py-3.5 min-w-[180px] max-w-[240px]">
                            <button
                              type="button"
                              onClick={() => openEdit(a.id)}
                              className="text-left font-semibold text-navy hover:text-navy-light hover:underline leading-snug"
                            >
                              {a.title}
                            </button>
                            {a.due_at && (
                              <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-rose-600">
                                <CalendarDays className="h-3 w-3" />
                                Due {new Date(a.due_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short' })}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3.5 font-medium text-slate-700 whitespace-nowrap">
                            {a.course_code}
                          </td>
                          <td className="px-3 py-3.5 text-center whitespace-nowrap">
                            <span className="font-semibold text-navy">{totalQ}</span>
                            {codingCount > 0 && (
                              <p className="text-[10px] text-slate-400">
                                {mcqCount} MCQ · {codingCount} Code
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-3.5 text-slate-600 whitespace-nowrap">
                            {a.duration_minutes} min
                          </td>
                          <td className="px-3 py-3.5 text-center text-slate-700 whitespace-nowrap">
                            {passPct}%
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusPill}`}>
                              {statusText}
                            </span>
                          </td>
                          <td className="px-3 py-3.5 whitespace-nowrap">
                            <span
                              className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                a.results_released
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                              }`}
                            >
                              {a.results_released ? 'Released' : 'Hidden'}
                            </span>
                          </td>
                          <td className="px-3 py-3.5 text-center whitespace-nowrap">
                            {flagsCount > 0 ? (
                              <span
                                className="inline-flex h-6 min-w-[24px] items-center justify-center rounded-md bg-rose-50 border border-rose-200 px-1.5 text-xs font-bold text-rose-600"
                                title={`${flagsCount} attempt(s) with tab-switch or fullscreen warnings`}
                              >
                                {flagsCount}
                              </span>
                            ) : (
                              <span className="text-slate-400 font-medium">0</span>
                            )}
                          </td>
                          <td className="px-3 py-3.5 text-center text-slate-700 whitespace-nowrap">
                            {enrolledCount > 0 ? `${a.attempt_count} of ${enrolledCount}` : a.attempt_count}
                          </td>
                          <td className="px-3 py-3.5 text-center whitespace-nowrap">
                            {avgScore !== null ? (
                              <span className={`font-bold ${scoreColor(avgScore)}`}>{avgScore}%</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3.5 text-center whitespace-nowrap">
                            {passRate !== null ? (
                              <span className={`font-bold ${scoreColor(passRate)}`}>{passRate}%</span>
                            ) : (
                              <span className="text-slate-400">—</span>
                            )}
                          </td>
                          <td className="px-3 py-3.5 text-slate-600 whitespace-nowrap">
                            {createdText}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                onClick={() => openEdit(a.id)}
                                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-navy transition"
                                title="Edit Questions & Settings"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => openExtendDeadline(a)}
                                className="rounded-lg border border-slate-200 bg-white p-1.5 text-amberbrand-dark hover:bg-amberbrand-light/50 transition"
                                title="Extend Deadline"
                              >
                                <CalendarDays className="h-3.5 w-3.5" />
                              </button>
                              {a.status === 'draft' && (
                                <button
                                  onClick={() => patchAssessment(a.id, { status: 'published' }, `"${a.title}" is now published.`)}
                                  className="rounded-lg bg-amberbrand px-2 py-1 text-[11px] font-bold text-navy-dark hover:bg-amberbrand-hover transition inline-flex items-center gap-1"
                                  title="Publish Assessment"
                                >
                                  <Rocket className="h-3 w-3" /> Publish
                                </button>
                              )}
                              {a.status === 'published' && (
                                <button
                                  onClick={() => patchAssessment(a.id, { status: 'closed' }, `"${a.title}" closed.`)}
                                  className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-slate-50 transition"
                                  title="Close Assessment"
                                >
                                  Close
                                </button>
                              )}
                              <button
                                onClick={() =>
                                  patchAssessment(
                                    a.id,
                                    { results_released: !a.results_released },
                                    a.results_released ? 'Results hidden from students.' : 'Results & answer keys released!'
                                  )
                                }
                                className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-50 hover:text-navy transition"
                                title={a.results_released ? 'Hide Results' : 'Release Results'}
                              >
                                {a.results_released ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                              </button>
                              <button
                                onClick={() => handleDeleteAssessment(a.id)}
                                className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50 transition"
                                title="Delete Assessment"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: Unified Question Bank (ALL MCQs + Coding together!) */}
      {activeTab === 'question-bank' && (
        <div className="space-y-4">
          {/* Type filter bar + quick generate buttons */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-white border border-slate-200 p-1 self-start">
              {(
                [
                  { id: 'all', label: `All (${allQuestions.length + allCoding.length})` },
                  { id: 'mcq', label: `MCQs (${allQuestions.length})` },
                  { id: 'coding', label: `Coding (${allCoding.length})` },
                ] as { id: BankTypeFilter; label: string }[]
              ).map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setActiveTab('question-bank', chip.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${bankType === chip.id
                    ? 'bg-navy text-white shadow-sm'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-navy'
                    }`}
                >
                  {chip.label}
                </button>
              ))}
            </div>

            {bankType === 'all' && (
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('question-bank', 'mcq')}
                  className="btn-secondary py-1.5 px-3 text-xs"
                >
                  <Sparkles className="h-3.5 w-3.5 text-navy" /> Generate / Edit MCQs
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('question-bank', 'coding')}
                  className="btn-amber py-1.5 px-3 text-xs"
                >
                  <Code2 className="h-3.5 w-3.5" /> Generate / Verify Coding
                </button>
              </div>
            )}
          </div>

          {bankType === 'all' && (
            <div className="space-y-3">
              <div className="card p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={bankSearch}
                    onChange={(e) => setBankSearch(e.target.value)}
                    placeholder="Search MCQs or coding problems..."
                    className="input-field pl-9 py-2 text-sm"
                  />
                </div>
                <select value={bankCourse} onChange={(e) => setBankCourse(e.target.value)} className="input-field py-2 text-sm">
                  <option value="">All Courses</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
                  ))}
                </select>
                <select value={bankStatus} onChange={(e) => setBankStatus(e.target.value)} className="input-field py-2 text-sm">
                  <option value="">All Statuses</option>
                  <option value="pending_review">Pending Review</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>

              {combinedBankItems.length === 0 ? (
                <EmptyState
                  icon={<Sparkles className="h-6 w-6" />}
                  title="No questions found"
                  description="Generate AI MCQs or Python coding problems to build your unified bank."
                />
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  {combinedBankItems.map((item) => (
                    <div key={item.key} className="card p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 mb-1.5">
                          <span
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${item.kind === 'coding'
                              ? 'bg-amberbrand text-navy-dark'
                              : 'bg-navy text-white'
                              }`}
                          >
                            {item.kind === 'coding' ? 'Coding' : 'MCQ'}
                          </span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-navy">
                            {item.course_code}
                          </span>
                          <span className="text-xs font-medium text-slate-600">{item.topic}</span>
                          <DifficultyBadge level={item.difficulty} />
                          <SourceBadge source={item.source} />
                          <StatusBadge status={item.status} />
                        </div>
                        <p className="text-sm font-semibold text-navy line-clamp-2">{item.title}</p>
                        {item.kind === 'coding' && (
                          <p className="text-xs text-slate-500 mt-1">
                            {item.raw.visible_test_count} sample + {item.raw.hidden_test_count} hidden test cases · {item.raw.submissions_count} submission(s)
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setActiveTab('question-bank', item.kind === 'coding' ? 'coding' : 'mcq')}
                          className="btn-secondary py-1.5 px-3 text-xs"
                        >
                          <Eye className="h-3.5 w-3.5" /> {item.kind === 'coding' ? 'Inspect / Tests' : 'Edit / Explain'}
                        </button>
                        {item.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => quickUpdateStatus(item.kind, item.raw.id, 'approved')}
                            className="rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                          >
                            <Check className="h-3.5 w-3.5 inline mr-1" /> Approve
                          </button>
                        )}
                        {item.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => quickUpdateStatus(item.kind, item.raw.id, 'rejected')}
                            className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <X className="h-3.5 w-3.5 inline mr-1" /> Reject
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {bankType === 'mcq' && <QuestionBankPage embedded onChanged={loadAll} />}
          {bankType === 'coding' && <InstructorCodeSpacePage embedded onChanged={loadAll} />}
        </div>
      )}

      {/* UNIFIED SINGLE-PAGE Create / Edit Assessment Builder Modal */}
      <Modal
        open={builderOpen}
        title={editingId ? 'Edit Assessment (MCQs & Coding Together)' : 'New Assessment — Add MCQs & Coding Together'}
        onClose={() => setBuilderOpen(false)}
        maxWidth="max-w-4xl"
      >
        <form onSubmit={handleSave} className="space-y-5 max-h-[78vh] overflow-y-auto pr-1">
          {/* Section 1: Compact Exam Details */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-navy">Exam Details</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="sm:col-span-1 lg:col-span-1">
                <label className="label-text">Course</label>
                <select
                  value={form.course_id}
                  disabled={Boolean(editingId)}
                  onChange={(e) =>
                    setForm({ ...form, course_id: e.target.value, mcqMarks: {}, codingMarks: {} })
                  }
                  className="input-field py-2 text-xs disabled:bg-slate-100 disabled:text-slate-500"
                  required
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-1 lg:col-span-1">
                <label className="label-text">Assessment Title</label>
                <input
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g., Midterm — MCQ & Coding"
                  className="input-field py-2 text-xs"
                  required
                />
              </div>
              <div>
                <label className="label-text">Duration (mins)</label>
                <input
                  type="number"
                  min={1}
                  max={300}
                  value={form.duration_minutes}
                  onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })}
                  className="input-field py-2 text-xs"
                  required
                />
              </div>
              <div>
                <label className="label-text">Passing Marks</label>
                <input
                  type="number"
                  min={0}
                  step={0.5}
                  value={form.passing_marks}
                  onChange={(e) => setForm({ ...form, passing_marks: Number(e.target.value) })}
                  className="input-field py-2 text-xs"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-7">
                <label className="label-text">Description / Instructions (optional)</label>
                <input
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Short description / instructions (optional)"
                  className="input-field py-2 text-xs w-full"
                />
              </div>
              <div className="sm:col-span-5">
                <label className="label-text flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays className="h-3.5 w-3.5 text-amberbrand-dark" /> Deadline / Due Date
                  </span>
                  <span className="text-[10px] font-normal text-slate-400">Syncs to Calendar</span>
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="datetime-local"
                    value={form.due_at}
                    onChange={(e) => setForm({ ...form, due_at: e.target.value })}
                    className="input-field py-2 text-xs flex-1"
                  />
                  {form.due_at && (
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, due_at: '' })}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-2 text-[11px] font-semibold text-slate-500 hover:text-rose-600 hover:border-rose-200"
                      title="Clear deadline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: SINGLE COMBINED QUESTION PICKER (MCQs + Coding side-by-side!) */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-navy">
                  Select Questions for This Exam (Check MCQs &amp; Coding Together)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Both approved MCQs and Python coding problems for this course appear in the same list below.
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-xl bg-slate-100 p-1 self-start">
                {(
                  [
                    { id: 'all', label: `All (${courseMcqs.length + courseCoding.length})` },
                    { id: 'mcq', label: `MCQs (${courseMcqs.length})` },
                    { id: 'coding', label: `Coding (${courseCoding.length})` },
                  ] as { id: PickerFilter; label: string }[]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPickerFilter(f.id)}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${pickerFilter === f.id ? 'bg-white text-navy shadow-sm' : 'text-slate-600 hover:text-navy'
                      }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search MCQs or coding problems by topic or title..."
                  className="input-field pl-9 py-2 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setBuilderOpen(false)
                  setActiveTab('question-bank', 'all')
                }}
                className="text-xs font-semibold text-navy hover:underline shrink-0"
              >
                + Generate / Approve More Questions
              </button>
            </div>

            {pickerItems.length === 0 ? (
              <div className="rounded-xl border border-amberbrand/40 bg-amberbrand-light/40 p-4 text-xs text-navy">
                No approved MCQs or coding problems found for this course. Open the{' '}
                <button
                  type="button"
                  onClick={() => {
                    setBuilderOpen(false)
                    setActiveTab('question-bank', 'all')
                  }}
                  className="underline font-bold"
                >
                  Question Bank
                </button>{' '}
                to generate and approve items first.
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto space-y-2 rounded-xl border border-slate-200 p-2 bg-white">
                {pickerItems.map((item) => {
                  const isCoding = item.kind === 'coding'
                  const checked = isCoding ? item.id in form.codingMarks : item.id in form.mcqMarks
                  const marksVal = isCoding ? form.codingMarks[item.id] : form.mcqMarks[item.id]
                  return (
                    <div
                      key={item.key}
                      className={`flex items-start justify-between gap-3 rounded-xl p-3 transition text-xs border ${checked
                        ? isCoding
                          ? 'bg-amberbrand-light/40 border-amberbrand/60'
                          : 'bg-navy-50 border-navy/30'
                        : 'hover:bg-slate-50 border-transparent'
                        }`}
                    >
                      <label className="flex items-start gap-2.5 min-w-0 flex-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => (isCoding ? toggleCoding(item.id) : toggleMcq(item.id))}
                          className="mt-0.5 rounded"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${isCoding ? 'bg-amberbrand text-navy-dark' : 'bg-navy text-white'
                                }`}
                            >
                              {isCoding ? 'Coding' : 'MCQ'}
                            </span>
                            <span className="font-semibold text-navy">{item.topic}</span>
                            <DifficultyBadge level={item.difficulty} />
                          </div>
                          <p className="text-slate-700 font-medium line-clamp-2">{item.text}</p>
                          <p className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1">
                            {isCoding ? (
                              <>
                                <CheckCircle2 className="h-3 w-3 text-emerald-600" /> {item.meta} <Lock className="h-3 w-3 text-amberbrand-dark ml-1" /> Python 3
                              </>
                            ) : (
                              item.meta
                            )}
                          </p>
                        </div>
                      </label>

                      {checked && (
                        <label className="flex items-center gap-1 shrink-0 text-[11px] font-semibold text-navy">
                          Marks:
                          <input
                            type="number"
                            min={0.5}
                            step={0.5}
                            value={marksVal}
                            onChange={(e) => {
                              const v = Number(e.target.value)
                              setForm((prev) =>
                                isCoding
                                  ? { ...prev, codingMarks: { ...prev.codingMarks, [item.id]: v } }
                                  : { ...prev, mcqMarks: { ...prev.mcqMarks, [item.id]: v } }
                              )
                            }}
                            className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-xs text-center bg-white"
                          />
                        </label>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {computedTotalMarks > 0 && form.passing_marks > computedTotalMarks && (
            <div className="rounded-xl border border-amberbrand/60 bg-amberbrand-light/70 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-navy">
              <span>
                <strong>Passing marks ({form.passing_marks})</strong> is higher than{' '}
                <strong>Total marks ({computedTotalMarks})</strong>. Lower it or add more questions.
              </span>
              <button
                type="button"
                onClick={() =>
                  setForm((prev) => ({
                    ...prev,
                    passing_marks: Math.max(0.5, Math.round(computedTotalMarks * 0.5 * 2) / 2),
                  }))
                }
                className="rounded-lg bg-navy px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-navy-light shrink-0"
              >
                Set to {Math.max(0.5, Math.round(computedTotalMarks * 0.5 * 2) / 2)} (50%)
              </button>
            </div>
          )}

          {/* Sticky Live Total & Submit Footer */}
          <div className="sticky bottom-0 rounded-xl bg-navy text-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg">
            <div className="text-xs sm:text-sm">
              <span className="font-bold text-amberbrand">{selectedMcqCount} MCQ{selectedMcqCount === 1 ? '' : 's'}</span>
              {' + '}
              <span className="font-bold text-amberbrand">{selectedCodingCount} Coding</span>
              {' = '}
              <span className="font-bold">{computedTotalMarks} Total Marks</span>
              <span className="ml-2 text-white/70 text-xs">(Pass: {form.passing_marks})</span>
            </div>
            <div className="flex items-center gap-2 justify-end">
              <button
                type="button"
                onClick={() => setBuilderOpen(false)}
                className="rounded-xl bg-white/10 hover:bg-white/20 px-4 py-2 text-xs font-semibold text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-amber py-2 px-4 text-xs"
              >
                {saving ? 'Saving...' : editingId ? 'Save Assessment' : 'Create Assessment Draft'}
              </button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Extend Deadline Modal */}
      <Modal
        open={Boolean(deadlineTarget)}
        title={`Extend Deadline — ${deadlineTarget?.title || ''}`}
        onClose={() => setDeadlineTarget(null)}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveDeadline} className="space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
            Current deadline:{' '}
            <strong className="text-navy">
              {deadlineTarget?.due_at
                ? new Date(deadlineTarget.due_at).toLocaleString([], {
                    month: 'short',
                    day: 'numeric',
                    year: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : 'None set'}
            </strong>
          </div>

          <div>
            <label className="label-text">Quick Extend</label>
            <div className="flex flex-wrap gap-2">
              {[
                { label: '+1 Day', days: 1 },
                { label: '+3 Days', days: 3 },
                { label: '+1 Week', days: 7 },
              ].map((opt) => (
                <button
                  key={opt.days}
                  type="button"
                  onClick={() => bumpDeadlineDays(opt.days)}
                  className="rounded-lg border border-navy/20 bg-navy-50 px-3 py-1.5 text-xs font-semibold text-navy hover:bg-navy hover:text-white transition"
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="label-text">New Deadline (syncs to Calendar)</label>
            <input
              type="datetime-local"
              value={deadlineValue}
              onChange={(e) => setDeadlineValue(e.target.value)}
              className="input-field"
              required
            />
          </div>

          {deadlineTarget?.status === 'closed' && (
            <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={reopenIfClosed}
                onChange={(e) => setReopenIfClosed(e.target.checked)}
                className="rounded"
              />
              Reopen this assessment so students can submit again
            </label>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setDeadlineTarget(null)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={savingDeadline} className="btn-primary">
              {savingDeadline ? 'Saving...' : 'Save Deadline'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
