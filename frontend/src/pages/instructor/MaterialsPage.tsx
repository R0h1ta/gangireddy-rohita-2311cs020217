import React, { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Download, FileText, FileUp, Send, Sparkles, Trash2, Wand2 } from 'lucide-react'
import { apiFetch, downloadWithAuth } from '../../lib/api'
import type { AINotesGenerateResponse, Course, DifficultyLevel, Material } from '../../types'
import { Alert, Breadcrumb, EmptyState, LoadingSpinner, StatusBadge } from '../../components/UI'
import { MarkdownView } from '../../components/MarkdownView'

export function MaterialsPage() {
  const [courses, setCourses] = useState<Course[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [loading, setLoading] = useState(true)
  const [mode, setMode] = useState<'upload' | 'ai_notes'>('ai_notes')
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // File Upload form state
  const [courseId, setCourseId] = useState<string>('')
  const [title, setTitle] = useState('')
  const [topic, setTopic] = useState('')
  const [description, setDescription] = useState('')
  const [autoGenerate, setAutoGenerate] = useState(true)
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('medium')
  const [mcqCount, setMcqCount] = useState(4)
  const [file, setFile] = useState<File | null>(null)

  // AI Notes Assistant state
  const [notesLevel, setNotesLevel] = useState<'beginner' | 'undergraduate' | 'advanced'>('undergraduate')
  const [notesPrompt, setNotesPrompt] = useState('')
  const [draftMarkdown, setDraftMarkdown] = useState('')
  const [draftView, setDraftView] = useState<'preview' | 'edit'>('preview')
  const [refinePrompt, setRefinePrompt] = useState('')
  const [generatingNotes, setGeneratingNotes] = useState(false)
  const [publishingNotes, setPublishingNotes] = useState(false)

  const loadData = async () => {
    try {
      const [cList, mList] = await Promise.all([
        apiFetch<Course[]>('/api/courses'),
        apiFetch<Material[]>('/api/materials'),
      ])
      setCourses(cList)
      setMaterials(mList)
      if (!courseId && cList.length > 0) setCourseId(String(cList[0].id))
    } catch (err: any) {
      setError(err.message || 'Failed to load materials')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!file || !courseId) {
      setError('Please select a course and choose a file to upload.')
      return
    }
    setUploading(true)
    setError('')
    setSuccess('')
    try {
      const form = new FormData()
      form.append('course_id', courseId)
      form.append('title', title.trim())
      form.append('topic', topic.trim())
      form.append('description', description.trim())
      form.append('auto_generate_mcqs', String(autoGenerate))
      form.append('difficulty', difficulty)
      form.append('mcq_count', String(mcqCount))
      form.append('file', file)

      const created = await apiFetch<Material>('/api/materials/upload', {
        method: 'POST',
        body: form,
      })

      setMaterials((prev) => [created, ...prev])
      setTitle('')
      setTopic('')
      setDescription('')
      setFile(null)

      if (created.ai_generation_status === 'completed') {
        setSuccess(
          `Uploaded "${created.title}" and auto-generated ${created.ai_questions_generated} draft MCQs for your review!`
        )
      } else if (created.ai_generation_error) {
        setSuccess(`Uploaded "${created.title}". Note: ${created.ai_generation_error}`)
      } else {
        setSuccess(`Uploaded "${created.title}" successfully.`)
      }
    } catch (err: any) {
      setError(err.message || 'Upload failed')
    } finally {
      setUploading(false)
    }
  }

  const handleGenerateNotes = async (isRefine = false) => {
    if (!courseId || !title.trim() || !topic.trim()) {
      setError('Please select a course and enter both a Notes Title and Topic/Chapter.')
      return
    }
    if (!isRefine && !notesPrompt.trim()) {
      setError('Tell the AI assistant what you want included in the notes.')
      return
    }
    if (isRefine && !refinePrompt.trim()) {
      setError('Enter what you want the AI to change, add, or simplify.')
      return
    }
    setGeneratingNotes(true)
    setError('')
    setSuccess('')
    try {
      const res = await apiFetch<AINotesGenerateResponse>('/api/assistant/teacher/generate-notes', {
        method: 'POST',
        body: JSON.stringify({
          course_id: Number(courseId),
          title: title.trim(),
          topic: topic.trim(),
          instructions: notesPrompt.trim(),
          level: notesLevel,
          existing_draft: isRefine ? draftMarkdown : null,
          refine_instruction: isRefine ? refinePrompt.trim() : null,
        }),
      })
      setDraftMarkdown(res.content_markdown)
      if (isRefine) setRefinePrompt('')
      setSuccess(
        isRefine
          ? 'Draft updated by AI! Review below and click "Save & Share with Students" when ready.'
          : 'AI drafted your study notes! Edit freely, refine with AI, or click "Save & Share with Students".'
      )
    } catch (err: any) {
      setError(err.message || 'AI notes generation failed')
    } finally {
      setGeneratingNotes(false)
    }
  }

  const handlePublishNotes = async () => {
    if (!courseId || !title.trim() || !topic.trim() || draftMarkdown.trim().length < 20) {
      setError('Generate or write study notes before sharing with students.')
      return
    }
    setPublishingNotes(true)
    setError('')
    setSuccess('')
    try {
      const created = await apiFetch<Material>('/api/assistant/teacher/publish-notes', {
        method: 'POST',
        body: JSON.stringify({
          course_id: Number(courseId),
          title: title.trim(),
          topic: topic.trim(),
          description: description.trim(),
          content_markdown: draftMarkdown.trim(),
          auto_generate_mcqs: autoGenerate,
          difficulty,
          mcq_count: mcqCount,
        }),
      })
      setMaterials((prev) => [created, ...prev])
      setTitle('')
      setTopic('')
      setDescription('')
      setNotesPrompt('')
      setDraftMarkdown('')
      setRefinePrompt('')

      if (created.ai_generation_status === 'completed') {
        setSuccess(
          `Shared "${created.title}" with enrolled students and auto-drafted ${created.ai_questions_generated} AI MCQs for review!`
        )
      } else {
        setSuccess(`Shared "${created.title}" with enrolled students!`)
      }
    } catch (err: any) {
      setError(err.message || 'Failed to publish notes')
    } finally {
      setPublishingNotes(false)
    }
  }

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this learning material?')) return
    try {
      await apiFetch(`/api/materials/${id}`, { method: 'DELETE' })
      setMaterials((prev) => prev.filter((m) => m.id !== id))
    } catch (err: any) {
      setError(err.message)
    }
  }

  if (loading) return <LoadingSpinner label="Loading materials..." />

  const courseMap = Object.fromEntries(courses.map((c) => [c.id, c]))

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Analytics', to: '/instructor' }, { label: 'Materials & Notes' }]} />
          <h1 className="text-2xl font-bold text-navy">Materials & AI Notes Assistant</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Let AI draft chapter notes from your instructions, or upload PDF/DOCX/TXT/MD files. Draft MCQs are generated automatically for review.
          </p>
        </div>
        <div className="inline-flex rounded-xl bg-white border border-slate-200 p-1 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setMode('ai_notes')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              mode === 'ai_notes' ? 'bg-navy text-white shadow-sm' : 'text-slate-600 hover:text-navy'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" /> AI Notes Assistant
          </button>
          <button
            type="button"
            onClick={() => setMode('upload')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
              mode === 'upload' ? 'bg-navy text-white shadow-sm' : 'text-slate-600 hover:text-navy'
            }`}
          >
            <FileUp className="h-3.5 w-3.5" /> Upload File
          </button>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}
      {success && <Alert type="success" message={success} onDismiss={() => setSuccess('')} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Creator / Upload Panel */}
        <div className="lg:col-span-5">
          {mode === 'ai_notes' ? (
            <div className="card p-5 space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <Wand2 className="h-5 w-5 text-amberbrand-dark" />
                <h2 className="text-base font-semibold text-navy">AI Notes Creator</h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="label-text">Course</label>
                  <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="input-field" required>
                    {courses.map((c) => (
                      <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label-text">Depth / Level</label>
                  <select value={notesLevel} onChange={(e) => setNotesLevel(e.target.value as any)} className="input-field">
                    <option value="beginner">Beginner</option>
                    <option value="undergraduate">Undergraduate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="label-text">Notes Title</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Chapter 4: Dijkstra's Shortest Path" className="input-field" />
              </div>

              <div>
                <label className="label-text">Topic / Chapter</label>
                <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g., Trees & Graphs" className="input-field" />
              </div>

              <div>
                <label className="label-text">Tell AI what to include in the notes</label>
                <textarea
                  value={notesPrompt}
                  onChange={(e) => setNotesPrompt(e.target.value)}
                  rows={3}
                  placeholder="e.g., Explain how Dijkstra's algorithm works, include pseudocode, a step-by-step worked example with a 4-node graph, time complexity, and when NOT to use it."
                  className="input-field"
                />
              </div>

              <button
                type="button"
                onClick={() => handleGenerateNotes(false)}
                disabled={generatingNotes}
                className="btn-amber w-full"
              >
                <Sparkles className="h-4 w-4" />
                {generatingNotes ? 'Drafting notes with AI...' : 'Generate Notes with AI'}
              </button>

              {draftMarkdown && (
                <div className="space-y-3 pt-3 border-t border-slate-100">
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label className="label-text mb-0">Review Draft Study Handout</label>
                      <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                        <button
                          type="button"
                          onClick={() => setDraftView('preview')}
                          className={`rounded-md px-2.5 py-1 transition ${
                            draftView === 'preview' ? 'bg-white text-navy shadow-sm' : 'text-slate-500 hover:text-navy'
                          }`}
                        >
                          Preview
                        </button>
                        <button
                          type="button"
                          onClick={() => setDraftView('edit')}
                          className={`rounded-md px-2.5 py-1 transition ${
                            draftView === 'edit' ? 'bg-white text-navy shadow-sm' : 'text-slate-500 hover:text-navy'
                          }`}
                        >
                          Edit Markdown
                        </button>
                      </div>
                    </div>
                    {draftView === 'preview' ? (
                      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 max-h-80 overflow-y-auto">
                        <MarkdownView content={draftMarkdown} />
                      </div>
                    ) : (
                      <textarea
                        value={draftMarkdown}
                        onChange={(e) => setDraftMarkdown(e.target.value)}
                        rows={10}
                        className="input-field font-mono text-xs leading-relaxed"
                      />
                    )}
                  </div>

                  {/* Follow-up AI Refine */}
                  <div className="flex gap-2">
                    <input
                      value={refinePrompt}
                      onChange={(e) => setRefinePrompt(e.target.value)}
                      placeholder="Ask AI to refine (e.g., add 2 more examples, make simpler)..."
                      className="input-field py-2 text-xs flex-1"
                    />
                    <button
                      type="button"
                      onClick={() => handleGenerateNotes(true)}
                      disabled={generatingNotes}
                      className="btn-secondary py-2 px-3 text-xs shrink-0"
                    >
                      <Wand2 className="h-3.5 w-3.5" /> Refine
                    </button>
                  </div>

                  <div className="rounded-xl bg-amberbrand-light/50 border border-amberbrand/40 p-3 space-y-2.5">
                    <label className="flex items-center gap-2 text-xs font-semibold text-navy cursor-pointer">
                      <input
                        type="checkbox"
                        checked={autoGenerate}
                        onChange={(e) => setAutoGenerate(e.target.checked)}
                        className="rounded"
                      />
                      Also auto-generate draft MCQs from these notes
                    </label>
                    {autoGenerate && (
                      <div className="grid grid-cols-2 gap-2">
                        <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)} className="input-field py-1.5 text-xs">
                          <option value="easy">Easy</option>
                          <option value="medium">Medium</option>
                          <option value="hard">Hard</option>
                        </select>
                        <input type="number" min={1} max={10} value={mcqCount} onChange={(e) => setMcqCount(Number(e.target.value))} className="input-field py-1.5 text-xs" />
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={handlePublishNotes}
                    disabled={publishingNotes}
                    className="btn-primary w-full"
                  >
                    <Send className="h-4 w-4" />
                    {publishingNotes ? 'Saving & sharing...' : 'Save & Share with Students'}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleUpload} className="card p-5 space-y-4 h-fit">
              <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                <FileUp className="h-5 w-5 text-navy" />
                <h2 className="text-base font-semibold text-navy">Upload New Material</h2>
              </div>

              <div>
                <label className="label-text">Course</label>
                <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="input-field" required>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="label-text">Title</label>
                <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Week 4: Graph Shortest Paths" className="input-field" required />
              </div>

              <div>
                <label className="label-text">Topic</label>
                <input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g., Trees & Graphs" className="input-field" required />
              </div>

              <div>
                <label className="label-text">Description (optional)</label>
                <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="Brief summary for students" className="input-field" />
              </div>

              <div>
                <label className="label-text">File (PDF, DOCX, TXT, MD — max 10MB)</label>
                <input
                  type="file"
                  accept=".pdf,.docx,.txt,.md"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-navy-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-navy hover:file:bg-navy/15"
                  required
                />
              </div>

              <div className="rounded-xl bg-amberbrand-light/50 border border-amberbrand/40 p-3.5 space-y-3">
                <label className="flex items-center gap-2 text-xs font-semibold text-navy cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoGenerate}
                    onChange={(e) => setAutoGenerate(e.target.checked)}
                    className="rounded border-slate-300 text-navy focus:ring-navy"
                  />
                  <Sparkles className="h-3.5 w-3.5 text-amberbrand-dark" />
                  Auto-generate draft MCQs on upload
                </label>
                {autoGenerate && (
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="text-[11px] font-medium text-slate-600">Difficulty</label>
                      <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as DifficultyLevel)} className="input-field py-1.5 text-xs">
                        <option value="easy">Easy</option>
                        <option value="medium">Medium</option>
                        <option value="hard">Hard</option>
                      </select>
                    </div>
                    <div>
                      <label className="text-[11px] font-medium text-slate-600">Count</label>
                      <input type="number" min={1} max={10} value={mcqCount} onChange={(e) => setMcqCount(Number(e.target.value))} className="input-field py-1.5 text-xs" />
                    </div>
                  </div>
                )}
              </div>

              <button type="submit" disabled={uploading} className="btn-primary w-full">
                {uploading ? 'Uploading & generating MCQs...' : 'Upload Material'}
              </button>
            </form>
          )}
        </div>

        {/* Right: Existing Shared Materials List */}
        <div className="lg:col-span-7 space-y-4">
          {materials.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-6 w-6" />}
              title="No materials shared yet"
              description="Use the AI Notes Assistant to draft chapter notes or upload your first lecture file."
            />
          ) : (
            materials.map((m) => {
              const c = courseMap[m.course_id]
              return (
                <div key={m.id} className="card p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="rounded-xl bg-navy-50 p-2.5 text-navy shrink-0">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-navy px-2 py-0.5 text-[11px] font-semibold text-white">
                          {c?.code || `Course #${m.course_id}`}
                        </span>
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                          {m.topic}
                        </span>
                        <StatusBadge status={m.ai_generation_status} />
                      </div>
                      <h3 className="mt-1.5 font-semibold text-navy">{m.title}</h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {m.file_name.replace(/\.(md|txt)$/i, '.pdf')} · {m.ai_questions_generated} AI draft(s) generated
                      </p>
                      {m.ai_generation_error && (
                        <p className="mt-1 text-xs text-amber-800">{m.ai_generation_error}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {m.ai_questions_generated > 0 && (
                      <Link to="/instructor/assessments?tab=mcq-bank" className="btn-amber py-1.5 px-3 text-xs">
                        Review Qs
                      </Link>
                    )}
                    <button
                      onClick={() => downloadWithAuth(`/api/materials/${m.id}/download`, m.file_name.replace(/\.(md|txt)$/i, '.pdf'))}
                      className="btn-secondary py-1.5 px-2.5 text-xs"
                      title="Download PDF"
                    >
                      <Download className="h-4 w-4" />
                    </button>
                    <button onClick={() => handleDelete(m.id)} className="btn-danger py-1.5 px-2.5 text-xs" title="Delete">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
