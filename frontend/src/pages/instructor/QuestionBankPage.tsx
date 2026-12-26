import React, { useEffect, useState } from 'react'
import { Check, Edit3, Plus, Search, Sparkles, Trash2, Wand2, X } from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type { Course, DifficultyLevel, Material, OptionKey, Question, QuestionStatus } from '../../types'
import { Alert, DifficultyBadge, EmptyState, LoadingSpinner, Modal, SourceBadge, StatusBadge } from '../../components/UI'

export function QuestionBankPage({
  embedded = false,
  onChanged,
}: {
  embedded?: boolean
  onChanged?: () => void
}) {
  const [courses, setCourses] = useState<Course[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [questions, setQuestions] = useState<Question[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Filters
  const [filterCourse, setFilterCourse] = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  const [filterDiff, setFilterDiff] = useState('')
  const [search, setSearch] = useState('')

  // Selection for bulk actions
  const [selectedIds, setSelectedIds] = useState<number[]>([])

  // Modals
  const [genOpen, setGenOpen] = useState(false)
  const [generating, setGenerating] = useState(false)
  const [genCourseId, setGenCourseId] = useState('')
  const [genMaterialId, setGenMaterialId] = useState('')
  const [genTopic, setGenTopic] = useState('')
  const [genDiff, setGenDiff] = useState<DifficultyLevel>('medium')
  const [genCount, setGenCount] = useState(5)

  const [editTarget, setEditTarget] = useState<Question | null>(null)
  const [manualOpen, setManualOpen] = useState(false)
  const [regenLoadingId, setRegenLoadingId] = useState<number | null>(null)

  const [manualForm, setManualForm] = useState({
    course_id: '',
    topic: '',
    difficulty: 'medium' as DifficultyLevel,
    prompt: '',
    option_a: '',
    option_b: '',
    option_c: '',
    option_d: '',
    correct_option: 'A' as OptionKey,
    explanation: '',
    auto_approve: true,
  })

  const loadMeta = async () => {
    const [cList, mList] = await Promise.all([
      apiFetch<Course[]>('/api/courses'),
      apiFetch<Material[]>('/api/materials'),
    ])
    setCourses(cList)
    setMaterials(mList)
    if (cList.length > 0) {
      setGenCourseId((prev) => prev || String(cList[0].id))
      setManualForm((prev) => ({ ...prev, course_id: prev.course_id || String(cList[0].id) }))
    }
  }

  const loadQuestions = async () => {
    try {
      const qs = new URLSearchParams()
      if (filterCourse) qs.set('course_id', filterCourse)
      if (filterStatus) qs.set('status', filterStatus)
      if (filterDiff) qs.set('difficulty', filterDiff)
      if (search.trim()) qs.set('search', search.trim())
      const list = await apiFetch<Question[]>(`/api/questions?${qs}`)
      setQuestions(list)
      setSelectedIds([])
      onChanged?.()
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadMeta().catch((e) => setError(e.message))
  }, [])

  useEffect(() => {
    loadQuestions()
  }, [filterCourse, filterStatus, filterDiff, search])

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault()
    setGenerating(true)
    setError('')
    setSuccess('')
    try {
      const created = await apiFetch<Question[]>('/api/questions/generate', {
        method: 'POST',
        body: JSON.stringify({
          course_id: Number(genCourseId),
          material_id: genMaterialId ? Number(genMaterialId) : null,
          topic: genTopic.trim(),
          difficulty: genDiff,
          count: genCount,
        }),
      })
      setGenOpen(false)
      setSuccess(`Generated ${created.length} draft MCQ(s). Review and approve before publishing!`)
      await loadQuestions()
    } catch (err: any) {
      setError(err.message || 'AI generation failed')
    } finally {
      setGenerating(false)
    }
  }

  const handleUpdateStatus = async (id: number, status: QuestionStatus) => {
    try {
      const updated = await apiFetch<Question>(`/api/questions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      setQuestions((prev) => prev.map((q) => (q.id === id ? updated : q)))
    } catch (err: any) {
      setError(err.message)
    }
  }

  const handleBulkStatus = async (status: QuestionStatus) => {
    if (selectedIds.length === 0) return
    try {
      await apiFetch('/api/questions/bulk-status', {
        method: 'POST',
        body: JSON.stringify({ question_ids: selectedIds, status }),
      })
      setSuccess(`Updated ${selectedIds.length} question(s) to ${status.replace('_', ' ')}.`)
      await loadQuestions()
    } catch (err: any) {
      setError(err.message)
    }
  }

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editTarget) return
    try {
      const updated = await apiFetch<Question>(`/api/questions/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          topic: editTarget.topic,
          difficulty: editTarget.difficulty,
          prompt: editTarget.prompt,
          option_a: editTarget.option_a,
          option_b: editTarget.option_b,
          option_c: editTarget.option_c,
          option_d: editTarget.option_d,
          correct_option: editTarget.correct_option,
          explanation: editTarget.explanation,
          status: editTarget.status,
        }),
      })
      setQuestions((prev) => prev.map((q) => (q.id === updated.id ? updated : q)))
      setEditTarget(null)
      setSuccess('Question updated.')
    } catch (err: any) {
      setError(err.message)
    }
  }

  const handleCreateManual = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await apiFetch('/api/questions', {
        method: 'POST',
        body: JSON.stringify({
          ...manualForm,
          course_id: Number(manualForm.course_id),
        }),
      })
      setManualOpen(false)
      setManualForm((prev) => ({
        ...prev,
        prompt: '',
        option_a: '',
        option_b: '',
        option_c: '',
        option_d: '',
        explanation: '',
      }))
      setSuccess('Manual question created.')
      await loadQuestions()
    } catch (err: any) {
      setError(err.message)
    }
  }

  const handleRegenExplanation = async (id: number) => {
    setRegenLoadingId(id)
    setError('')
    try {
      const updated = await apiFetch<Question>(`/api/questions/${id}/explanation`, { method: 'POST' })
      setQuestions((prev) => prev.map((q) => (q.id === id ? updated : q)))
      setSuccess('AI explanation regenerated.')
    } catch (err: any) {
      setError(err.message)
    } finally {
      setRegenLoadingId(null)
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this question?')) return
    try {
      await apiFetch(`/api/questions/${id}`, { method: 'DELETE' })
      setQuestions((prev) => prev.filter((q) => q.id !== id))
    } catch (err: any) {
      setError(err.message)
    }
  }

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const courseMap = Object.fromEntries(courses.map((c) => [c.id, c]))
  const filteredMaterialsForGen = materials.filter((m) => String(m.course_id) === genCourseId)

  if (loading) return <LoadingSpinner label="Loading question bank..." />

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          {embedded ? (
            <p className="text-sm text-slate-500">
              Generate MCQs from topics or uploaded materials. Only <span className="font-semibold text-navy">approved</span> questions can be added to assessments.
            </p>
          ) : (
            <>
              <h1 className="text-2xl font-bold text-navy">AI Question Bank & Review</h1>
              <p className="text-sm text-slate-500 mt-0.5">
                Generate MCQs from topics or uploaded materials. Only <span className="font-semibold text-navy">approved</span> questions can be published.
              </p>
            </>
          )}
        </div>
        <div className="flex flex-wrap gap-2 shrink-0">
          <button onClick={() => setManualOpen(true)} className="btn-secondary">
            <Plus className="h-4 w-4" /> Add Manual
          </button>
          <button onClick={() => setGenOpen(true)} className="btn-amber">
            <Sparkles className="h-4 w-4" /> Generate AI MCQs
          </button>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}
      {success && <Alert type="success" message={success} onDismiss={() => setSuccess('')} />}

      {/* Filter Bar */}
      <div className="card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search prompt or topic..." className="input-field pl-9 py-2" />
        </div>
        <select value={filterCourse} onChange={(e) => setFilterCourse(e.target.value)} className="input-field py-2">
          <option value="">All Courses</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title}</option>)}
        </select>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className="input-field py-2">
          <option value="">All Statuses</option>
          <option value="pending_review">Pending Review</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </select>
        <select value={filterDiff} onChange={(e) => setFilterDiff(e.target.value)} className="input-field py-2">
          <option value="">All Difficulties</option>
          <option value="easy">Easy</option>
          <option value="medium">Medium</option>
          <option value="hard">Hard</option>
        </select>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="card bg-navy text-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium">{selectedIds.length} question(s) selected</span>
          <div className="flex items-center gap-2">
            <button onClick={() => handleBulkStatus('approved')} className="btn-amber py-1.5 px-3 text-xs">
              <Check className="h-3.5 w-3.5" /> Approve Selected
            </button>
            <button onClick={() => handleBulkStatus('rejected')} className="rounded-xl bg-rose-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-600">
              <X className="h-3.5 w-3.5 inline mr-1" /> Reject Selected
            </button>
          </div>
        </div>
      )}

      {/* Question Cards */}
      {questions.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="h-6 w-6" />}
          title="No questions match your filters"
          description="Generate draft MCQs from a topic or uploaded material, or add one manually."
          action={<button onClick={() => setGenOpen(true)} className="btn-amber">Generate AI MCQs</button>}
        />
      ) : (
        <div className="space-y-4">
          {questions.map((q) => {
            const c = courseMap[q.course_id]
            const checked = selectedIds.includes(q.id)
            return (
              <div key={q.id} className={`card p-5 space-y-3 transition ${checked ? 'ring-2 ring-navy/30 border-navy' : ''}`}>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSelect(q.id)}
                      className="h-4 w-4 rounded border-slate-300 text-navy focus:ring-navy"
                    />
                    <span className="rounded-md bg-navy px-2 py-0.5 text-[11px] font-semibold text-white">
                      {c?.code || `#${q.course_id}`}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                      {q.topic}
                    </span>
                    <DifficultyBadge level={q.difficulty} />
                    <SourceBadge source={q.source} />
                    <StatusBadge status={q.status} />
                  </div>
                  <div className="flex items-center gap-1.5">
                    {q.status !== 'approved' && (
                      <button onClick={() => handleUpdateStatus(q.id, 'approved')} className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 py-1 text-xs font-semibold text-emerald-700 hover:bg-emerald-100">
                        <Check className="h-3.5 w-3.5 inline mr-1" /> Approve
                      </button>
                    )}
                    {q.status !== 'rejected' && (
                      <button onClick={() => handleUpdateStatus(q.id, 'rejected')} className="rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1 text-xs font-semibold text-rose-700 hover:bg-rose-100">
                        Reject
                      </button>
                    )}
                    <button onClick={() => setEditTarget({ ...q })} className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50" title="Edit">
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button onClick={() => handleDelete(q.id)} className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50" title="Delete">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <p className="text-sm sm:text-base font-medium text-navy">{q.prompt}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(['A', 'B', 'C', 'D'] as OptionKey[]).map((key) => {
                    const text = q[`option_${key.toLowerCase()}` as keyof Question] as string
                    const isAns = q.correct_option === key
                    return (
                      <div key={key} className={`rounded-xl border px-3 py-2 text-xs sm:text-sm ${
                        isAns ? 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium' : 'border-slate-200 bg-slate-50/50 text-slate-700'
                      }`}>
                        <span className="font-bold mr-1.5">{key}.</span>{text}
                      </div>
                    )
                  })}
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl bg-navy-50/60 px-3.5 py-2.5 text-xs text-slate-700">
                  <div>
                    <span className="font-semibold text-navy">Explanation: </span>
                    {q.explanation || <span className="italic text-slate-400">No explanation yet.</span>}
                  </div>
                  <button
                    onClick={() => handleRegenExplanation(q.id)}
                    disabled={regenLoadingId === q.id}
                    className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-navy hover:underline disabled:opacity-50"
                  >
                    <Wand2 className="h-3 w-3 text-amberbrand-dark" />
                    {regenLoadingId === q.id ? 'Generating...' : 'AI Explain'}
                  </button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* AI Generation Modal */}
      <Modal open={genOpen} title="Generate AI MCQs" onClose={() => setGenOpen(false)}>
        <form onSubmit={handleGenerate} className="space-y-4">
          <div>
            <label className="label-text">Course</label>
            <select value={genCourseId} onChange={(e) => { setGenCourseId(e.target.value); setGenMaterialId('') }} className="input-field" required>
              {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title}</option>)}
            </select>
          </div>
          <div>
            <label className="label-text">Source Material (optional)</label>
            <select value={genMaterialId} onChange={(e) => {
              setGenMaterialId(e.target.value)
              const m = materials.find((x) => String(x.id) === e.target.value)
              if (m && !genTopic) setGenTopic(m.topic)
            }} className="input-field">
              <option value="">Topic-based only (no specific file)</option>
              {filteredMaterialsForGen.map((m) => (
                <option key={m.id} value={m.id}>{m.title} ({m.topic})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label-text">Topic</label>
            <input value={genTopic} onChange={(e) => setGenTopic(e.target.value)} placeholder="e.g., BCNF Normalization" className="input-field" required />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label-text">Difficulty</label>
              <select value={genDiff} onChange={(e) => setGenDiff(e.target.value as DifficultyLevel)} className="input-field">
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
            <div>
              <label className="label-text">Number of Questions</label>
              <input type="number" min={1} max={15} value={genCount} onChange={(e) => setGenCount(Number(e.target.value))} className="input-field" />
            </div>
          </div>
          <p className="text-xs text-slate-500">
            All generated questions enter the bank as <strong>Pending Review</strong>. Students never see them until you approve and publish them.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setGenOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={generating} className="btn-amber">
              <Sparkles className="h-4 w-4" />
              {generating ? 'Generating with AI...' : 'Generate Draft MCQs'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Question Modal */}
      <Modal open={!!editTarget} title="Edit Question" onClose={() => setEditTarget(null)} maxWidth="max-w-2xl">
        {editTarget && (
          <form onSubmit={handleSaveEdit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="label-text">Topic</label>
                <input value={editTarget.topic} onChange={(e) => setEditTarget({ ...editTarget, topic: e.target.value })} className="input-field" required />
              </div>
              <div>
                <label className="label-text">Difficulty</label>
                <select value={editTarget.difficulty} onChange={(e) => setEditTarget({ ...editTarget, difficulty: e.target.value as DifficultyLevel })} className="input-field">
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </select>
              </div>
              <div>
                <label className="label-text">Status</label>
                <select value={editTarget.status} onChange={(e) => setEditTarget({ ...editTarget, status: e.target.value as QuestionStatus })} className="input-field">
                  <option value="pending_review">Pending Review</option>
                  <option value="approved">Approved</option>
                  <option value="rejected">Rejected</option>
                </select>
              </div>
            </div>
            <div>
              <label className="label-text">Prompt</label>
              <textarea rows={2} value={editTarget.prompt} onChange={(e) => setEditTarget({ ...editTarget, prompt: e.target.value })} className="input-field" required />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(['A', 'B', 'C', 'D'] as OptionKey[]).map((key) => {
                const field = `option_${key.toLowerCase()}` as 'option_a' | 'option_b' | 'option_c' | 'option_d'
                return (
                  <div key={key}>
                    <label className="label-text">Option {key}</label>
                    <input value={editTarget[field]} onChange={(e) => setEditTarget({ ...editTarget, [field]: e.target.value })} className="input-field" required />
                  </div>
                )
              })}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="label-text">Correct Option</label>
                <select value={editTarget.correct_option} onChange={(e) => setEditTarget({ ...editTarget, correct_option: e.target.value as OptionKey })} className="input-field">
                  {(['A', 'B', 'C', 'D'] as OptionKey[]).map((k) => <option key={k} value={k}>{k}</option>)}
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="label-text">Explanation</label>
                <input value={editTarget.explanation} onChange={(e) => setEditTarget({ ...editTarget, explanation: e.target.value })} className="input-field" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditTarget(null)} className="btn-secondary">Cancel</button>
              <button type="submit" className="btn-primary">Save Changes</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Manual Question Modal */}
      <Modal open={manualOpen} title="Add Manual Question" onClose={() => setManualOpen(false)} maxWidth="max-w-2xl">
        <form onSubmit={handleCreateManual} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label-text">Course</label>
              <select value={manualForm.course_id} onChange={(e) => setManualForm({ ...manualForm, course_id: e.target.value })} className="input-field" required>
                {courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
              </select>
            </div>
            <div>
              <label className="label-text">Topic</label>
              <input value={manualForm.topic} onChange={(e) => setManualForm({ ...manualForm, topic: e.target.value })} className="input-field" required />
            </div>
            <div>
              <label className="label-text">Difficulty</label>
              <select value={manualForm.difficulty} onChange={(e) => setManualForm({ ...manualForm, difficulty: e.target.value as DifficultyLevel })} className="input-field">
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
            </div>
          </div>
          <div>
            <label className="label-text">Question Prompt</label>
            <textarea rows={2} value={manualForm.prompt} onChange={(e) => setManualForm({ ...manualForm, prompt: e.target.value })} className="input-field" required />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {(['A', 'B', 'C', 'D'] as OptionKey[]).map((key) => {
              const field = `option_${key.toLowerCase()}` as 'option_a' | 'option_b' | 'option_c' | 'option_d'
              return (
                <div key={key}>
                  <label className="label-text">Option {key}</label>
                  <input value={manualForm[field]} onChange={(e) => setManualForm({ ...manualForm, [field]: e.target.value })} className="input-field" required />
                </div>
              )
            })}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="label-text">Correct Answer</label>
              <select value={manualForm.correct_option} onChange={(e) => setManualForm({ ...manualForm, correct_option: e.target.value as OptionKey })} className="input-field">
                {(['A', 'B', 'C', 'D'] as OptionKey[]).map((k) => <option key={k} value={k}>{k}</option>)}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="label-text">Explanation</label>
              <input value={manualForm.explanation} onChange={(e) => setManualForm({ ...manualForm, explanation: e.target.value })} className="input-field" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <input type="checkbox" checked={manualForm.auto_approve} onChange={(e) => setManualForm({ ...manualForm, auto_approve: e.target.checked })} className="rounded" />
            Mark as Approved immediately
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setManualOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Question</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
