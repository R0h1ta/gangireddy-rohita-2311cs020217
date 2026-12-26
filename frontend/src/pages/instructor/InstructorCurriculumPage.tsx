import React, { useEffect, useState } from 'react'
import {
  BookOpen,
  Code2,
  FileText,
  Layers,
  Link2,
  Pencil,
  PlayCircle,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type {
  CodingProblemSummary,
  Course,
  CourseCurriculum,
  CurriculumChapter,
  CurriculumLesson,
  CurriculumModule,
  LessonType,
  Material,
} from '../../types'
import { Alert, Breadcrumb, EmptyState, LoadingSpinner, Modal } from '../../components/UI'

function lessonIcon(type: LessonType) {
  if (type === 'video') return <PlayCircle className="h-4 w-4 text-rose-600 shrink-0" />
  if (type === 'link') return <Link2 className="h-4 w-4 text-indigo-600 shrink-0" />
  if (type === 'practice') return <Code2 className="h-4 w-4 text-amberbrand-dark shrink-0" />
  return <FileText className="h-4 w-4 text-navy shrink-0" />
}

export function InstructorCurriculumPage() {
  const [courses, setCourses] = useState<Course[]>([])
  const [courseId, setCourseId] = useState<string>('')
  const [curriculum, setCurriculum] = useState<CourseCurriculum | null>(null)
  const [activeChapterId, setActiveChapterId] = useState<number | null>(null)
  const [courseMaterials, setCourseMaterials] = useState<Material[]>([])
  const [courseCoding, setCourseCoding] = useState<CodingProblemSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [organizing, setOrganizing] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Chapter modal
  const [chModal, setChModal] = useState(false)
  const [editingCh, setEditingCh] = useState<CurriculumChapter | null>(null)
  const [chTitle, setChTitle] = useState('')
  const [chDesc, setChDesc] = useState('')

  // Module modal
  const [modModal, setModModal] = useState(false)
  const [editingMod, setEditingMod] = useState<CurriculumModule | null>(null)
  const [modTitle, setModTitle] = useState('')

  // Lesson modal
  const [lesModal, setLesModal] = useState(false)
  const [lesModuleId, setLesModuleId] = useState<number | null>(null)
  const [editingLes, setEditingLes] = useState<CurriculumLesson | null>(null)
  const [lesTitle, setLesTitle] = useState('')
  const [lesType, setLesType] = useState<LessonType>('note')
  const [lesMatId, setLesMatId] = useState('')
  const [lesCodingId, setLesCodingId] = useState('')
  const [lesUrl, setLesUrl] = useState('')
  const [lesMarkdown, setLesMarkdown] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    apiFetch<Course[]>('/api/courses')
      .then((list) => {
        setCourses(list)
        if (list.length > 0) setCourseId(String(list[0].id))
      })
      .catch((err: any) => setError(err.message || 'Failed to load courses'))
      .finally(() => setLoading(false))
  }, [])

  const loadCurriculum = async (cid: string) => {
    if (!cid) return
    setError('')
    try {
      const [curr, mats, cps] = await Promise.all([
        apiFetch<CourseCurriculum>(`/api/curriculum/courses/${cid}`),
        apiFetch<Material[]>(`/api/materials?course_id=${cid}`),
        apiFetch<CodingProblemSummary[]>(`/api/codespace/problems?course_id=${cid}`).catch(() => []),
      ])
      setCurriculum(curr)
      setCourseMaterials(mats)
      setCourseCoding(cps.filter((p) => p.status === 'approved'))
      if (curr.chapters.length > 0) {
        setActiveChapterId((prev) =>
          prev && curr.chapters.some((ch) => ch.id === prev) ? prev : curr.chapters[0].id
        )
      } else {
        setActiveChapterId(null)
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load curriculum')
    }
  }

  useEffect(() => {
    if (courseId) loadCurriculum(courseId)
  }, [courseId])

  const handleAutoOrganize = async () => {
    if (!courseId) return
    setOrganizing(true)
    setError('')
    setSuccess('')
    try {
      const res = await apiFetch<CourseCurriculum>(
        `/api/curriculum/courses/${courseId}/auto-organize`,
        { method: 'POST' }
      )
      setCurriculum(res)
      if (res.chapters.length > 0) setActiveChapterId(res.chapters[0].id)
      setSuccess(`Organized existing notes & practice problems into ${res.chapters_count} structured chapter(s)!`)
    } catch (err: any) {
      setError(err.message || 'Auto-organize failed.')
    } finally {
      setOrganizing(false)
    }
  }

  // Chapter CRUD
  const openAddChapter = () => {
    setEditingCh(null)
    setChTitle('')
    setChDesc('')
    setChModal(true)
  }
  const openEditChapter = (ch: CurriculumChapter) => {
    setEditingCh(ch)
    setChTitle(ch.title)
    setChDesc(ch.description)
    setChModal(true)
  }
  const saveChapter = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!chTitle.trim() || !courseId) return
    setSaving(true)
    setError('')
    try {
      if (editingCh) {
        await apiFetch(`/api/curriculum/chapters/${editingCh.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ title: chTitle.trim(), description: chDesc.trim() }),
        })
        setSuccess('Chapter updated.')
      } else {
        const created = await apiFetch<CurriculumChapter>(
          `/api/curriculum/courses/${courseId}/chapters`,
          {
            method: 'POST',
            body: JSON.stringify({ title: chTitle.trim(), description: chDesc.trim() }),
          }
        )
        setActiveChapterId(created.id)
        setSuccess('Chapter added.')
      }
      setChModal(false)
      await loadCurriculum(courseId)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }
  const deleteChapter = async (ch: CurriculumChapter) => {
    if (!confirm(`Delete chapter "${ch.title}" and all its modules and lessons?`)) return
    try {
      await apiFetch(`/api/curriculum/chapters/${ch.id}`, { method: 'DELETE' })
      setSuccess('Chapter deleted.')
      await loadCurriculum(courseId)
    } catch (err: any) {
      setError(err.message)
    }
  }

  // Module CRUD
  const openAddModule = () => {
    if (!activeChapterId) return
    setEditingMod(null)
    setModTitle('')
    setModModal(true)
  }
  const openEditModule = (mod: CurriculumModule) => {
    setEditingMod(mod)
    setModTitle(mod.title)
    setModModal(true)
  }
  const saveModule = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!modTitle.trim() || !activeChapterId) return
    setSaving(true)
    setError('')
    try {
      if (editingMod) {
        await apiFetch(`/api/curriculum/modules/${editingMod.id}`, {
          method: 'PATCH',
          body: JSON.stringify({ title: modTitle.trim() }),
        })
        setSuccess('Module updated.')
      } else {
        await apiFetch(`/api/curriculum/chapters/${activeChapterId}/modules`, {
          method: 'POST',
          body: JSON.stringify({ title: modTitle.trim() }),
        })
        setSuccess('Module added.')
      }
      setModModal(false)
      await loadCurriculum(courseId)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }
  const deleteModule = async (mod: CurriculumModule) => {
    if (!confirm(`Delete module "${mod.title}" and its lessons?`)) return
    try {
      await apiFetch(`/api/curriculum/modules/${mod.id}`, { method: 'DELETE' })
      setSuccess('Module deleted.')
      await loadCurriculum(courseId)
    } catch (err: any) {
      setError(err.message)
    }
  }

  // Lesson CRUD
  const openAddLesson = (moduleId: number) => {
    setEditingLes(null)
    setLesModuleId(moduleId)
    setLesTitle('')
    setLesType('note')
    setLesMatId('')
    setLesCodingId('')
    setLesUrl('')
    setLesMarkdown('')
    setLesModal(true)
  }
  const openEditLesson = (les: CurriculumLesson) => {
    setEditingLes(les)
    setLesModuleId(les.module_id)
    setLesTitle(les.title)
    setLesType(les.lesson_type)
    setLesMatId(les.material_id ? String(les.material_id) : '')
    setLesCodingId(les.coding_problem_id ? String(les.coding_problem_id) : '')
    setLesUrl(les.resource_url || '')
    setLesMarkdown(les.content_markdown || '')
    setLesModal(true)
  }
  const saveLesson = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!lesTitle.trim() || !lesModuleId) return
    setSaving(true)
    setError('')
    try {
      const body = {
        title: lesTitle.trim(),
        lesson_type: lesType,
        material_id: lesMatId ? Number(lesMatId) : null,
        coding_problem_id: lesCodingId ? Number(lesCodingId) : null,
        resource_url: lesUrl.trim() || null,
        content_markdown: lesMarkdown.trim(),
      }
      if (editingLes) {
        await apiFetch(`/api/curriculum/lessons/${editingLes.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
        setSuccess('Lesson updated.')
      } else {
        await apiFetch(`/api/curriculum/modules/${lesModuleId}/lessons`, {
          method: 'POST',
          body: JSON.stringify(body),
        })
        setSuccess('Lesson added.')
      }
      setLesModal(false)
      await loadCurriculum(courseId)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }
  const deleteLesson = async (les: CurriculumLesson) => {
    if (!confirm(`Delete lesson "${les.title}"?`)) return
    try {
      await apiFetch(`/api/curriculum/lessons/${les.id}`, { method: 'DELETE' })
      setSuccess('Lesson deleted.')
      await loadCurriculum(courseId)
    } catch (err: any) {
      setError(err.message)
    }
  }

  if (loading) return <LoadingSpinner label="Loading curriculum builder..." />

  const activeChapter = curriculum?.chapters.find((ch) => ch.id === activeChapterId) || null
  const activeIdx = curriculum ? curriculum.chapters.findIndex((ch) => ch.id === activeChapterId) : -1

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Analytics', to: '/instructor' }, { label: 'Course Curriculum' }]} />
          <h1 className="text-2xl font-bold text-navy flex items-center gap-2">
            <Layers className="h-6 w-6 text-amberbrand-dark" /> Course Curriculum Builder
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Organize your courses into structured Chapters, Modules, and Lessons — link existing notes, videos, or coding practice sheets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={courseId}
            onChange={(e) => setCourseId(e.target.value)}
            className="input-field py-2 text-xs sm:w-56"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
          <button onClick={openAddChapter} className="btn-primary py-2 px-3.5 text-xs" disabled={!courseId}>
            <Plus className="h-4 w-4" /> Add Chapter
          </button>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}
      {success && <Alert type="success" message={success} onDismiss={() => setSuccess('')} />}

      {!curriculum || curriculum.chapters.length === 0 ? (
        <EmptyState
          icon={<BookOpen className="h-6 w-6" />}
          title="No chapters in this course yet"
          description="Build your course chapter by chapter, or auto-organize your existing notes and coding problems in one click."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button onClick={openAddChapter} className="btn-primary text-xs">
                <Plus className="h-4 w-4" /> Add First Chapter
              </button>
              {(courseMaterials.length > 0 || courseCoding.length > 0) && (
                <button
                  onClick={handleAutoOrganize}
                  disabled={organizing}
                  className="btn-amber text-xs"
                >
                  <Sparkles className="h-4 w-4" />
                  {organizing ? 'Organizing...' : 'Auto-Organize Existing Notes'}
                </button>
              )}
            </div>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Chapters List */}
          <div className="lg:col-span-4 card p-4 h-fit space-y-2">
            <div className="flex items-center justify-between px-1 pb-2 border-b border-slate-100">
              <h2 className="text-sm font-bold text-navy">
                Chapters ({curriculum.chapters.length})
              </h2>
              <button onClick={openAddChapter} className="text-xs font-semibold text-navy hover:underline">
                + Add
              </button>
            </div>
            <div className="space-y-1.5">
              {curriculum.chapters.map((ch, idx) => {
                const isActive = ch.id === activeChapterId
                return (
                  <div
                    key={ch.id}
                    onClick={() => setActiveChapterId(ch.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setActiveChapterId(ch.id)
                    }}
                    className={`group rounded-xl p-3 border transition cursor-pointer ${
                      isActive ? 'bg-navy-50 border-navy/25' : 'border-transparent hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-navy truncate">
                          {idx + 1}. {ch.title}
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {ch.modules.length} module{ch.modules.length === 1 ? '' : 's'} · {ch.total_count} lesson{ch.total_count === 1 ? '' : 's'}
                        </p>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            openEditChapter(ch)
                          }}
                          className="rounded-md p-1 text-slate-400 hover:text-navy hover:bg-white"
                          title="Edit chapter"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation()
                            deleteChapter(ch)
                          }}
                          className="rounded-md p-1 text-slate-400 hover:text-rose-600 hover:bg-white"
                          title="Delete chapter"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Right Chapter Modules & Lessons */}
          <div className="lg:col-span-8 card p-5 sm:p-6 space-y-5">
            {activeChapter ? (
              <>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="min-w-0">
                    <h2 className="text-xl font-bold text-navy truncate">
                      {activeIdx + 1}. {activeChapter.title}
                    </h2>
                    {activeChapter.description && (
                      <p className="text-xs text-slate-500 mt-0.5">{activeChapter.description}</p>
                    )}
                  </div>
                  <button onClick={openAddModule} className="btn-amber py-1.5 px-3 text-xs self-start sm:self-auto shrink-0">
                    <Plus className="h-3.5 w-3.5" /> Add Module
                  </button>
                </div>

                {activeChapter.modules.length === 0 ? (
                  <p className="text-sm text-slate-500 py-8 text-center rounded-xl border border-dashed border-slate-200">
                    No modules yet. Click <strong>+ Add Module</strong> (e.g., "Getting Started", "Core Concepts", "Practice Sheet 1").
                  </p>
                ) : (
                  <div className="space-y-4">
                    {activeChapter.modules.map((mod) => (
                      <div key={mod.id} className="rounded-2xl border border-slate-200 overflow-hidden">
                        <div className="px-4 py-3 bg-slate-50 border-b border-slate-100 flex items-center justify-between gap-2">
                          <h3 className="text-sm font-bold text-navy truncate">{mod.title}</h3>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => openAddLesson(mod.id)}
                              className="btn-secondary py-1 px-2.5 text-[11px]"
                            >
                              <Plus className="h-3 w-3" /> Add Lesson
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModule(mod)}
                              className="rounded-md p-1.5 text-slate-400 hover:text-navy hover:bg-white"
                              title="Edit module"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteModule(mod)}
                              className="rounded-md p-1.5 text-slate-400 hover:text-rose-600 hover:bg-white"
                              title="Delete module"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="divide-y divide-slate-100 bg-white">
                          {mod.lessons.length === 0 ? (
                            <p className="px-4 py-3 text-xs text-slate-400">
                              No lessons yet. Click <strong>+ Add Lesson</strong> to attach notes, videos, links, or practice problems.
                            </p>
                          ) : (
                            mod.lessons.map((les) => (
                              <div
                                key={les.id}
                                className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-slate-50/70"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {lessonIcon(les.lesson_type)}
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-navy truncate">{les.title}</p>
                                    <p className="text-[11px] text-slate-400 truncate">
                                      {les.lesson_type}
                                      {les.material_title ? ` · Linked note: ${les.material_title}` : ''}
                                      {les.coding_problem_title ? ` · Practice: ${les.coding_problem_title}` : ''}
                                      {les.resource_url ? ` · Link attached` : ''}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => openEditLesson(les)}
                                    className="rounded-md p-1.5 text-slate-400 hover:text-navy hover:bg-white"
                                    title="Edit lesson"
                                  >
                                    <Pencil className="h-3.5 w-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => deleteLesson(les)}
                                    className="rounded-md p-1.5 text-slate-400 hover:text-rose-600 hover:bg-white"
                                    title="Delete lesson"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* Chapter Modal */}
      <Modal open={chModal} title={editingCh ? 'Edit Chapter' : 'Add Chapter'} onClose={() => setChModal(false)} maxWidth="max-w-md">
        <form onSubmit={saveChapter} className="space-y-4">
          <div>
            <label className="label-text">Chapter Title</label>
            <input
              value={chTitle}
              onChange={(e) => setChTitle(e.target.value)}
              placeholder="e.g., Introduction to Trees & Graphs"
              className="input-field"
              required
              minLength={2}
            />
          </div>
          <div>
            <label className="label-text">Short Description (optional)</label>
            <textarea
              value={chDesc}
              onChange={(e) => setChDesc(e.target.value)}
              rows={2}
              placeholder="What students will master in this chapter..."
              className="input-field"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setChModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving...' : 'Save Chapter'}</button>
          </div>
        </form>
      </Modal>

      {/* Module Modal */}
      <Modal open={modModal} title={editingMod ? 'Edit Module' : 'Add Module'} onClose={() => setModModal(false)} maxWidth="max-w-md">
        <form onSubmit={saveModule} className="space-y-4">
          <div>
            <label className="label-text">Module / Section Title</label>
            <input
              value={modTitle}
              onChange={(e) => setModTitle(e.target.value)}
              placeholder="e.g., Getting Started or Practice Sheet 1"
              className="input-field"
              required
              minLength={2}
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setModModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving...' : 'Save Module'}</button>
          </div>
        </form>
      </Modal>

      {/* Lesson Modal */}
      <Modal open={lesModal} title={editingLes ? 'Edit Lesson' : 'Add Lesson'} onClose={() => setLesModal(false)} maxWidth="max-w-xl">
        <form onSubmit={saveLesson} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className="label-text">Lesson Title</label>
              <input
                value={lesTitle}
                onChange={(e) => setLesTitle(e.target.value)}
                placeholder="e.g., BFS Traversal Explained"
                className="input-field"
                required
                minLength={2}
              />
            </div>
            <div>
              <label className="label-text">Type</label>
              <select value={lesType} onChange={(e) => setLesType(e.target.value as LessonType)} className="input-field">
                <option value="note">Reading / Notes</option>
                <option value="video">Video</option>
                <option value="link">External Link</option>
                <option value="practice">Practice Sheet</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Link Existing Material (optional)</label>
              <select
                value={lesMatId}
                onChange={(e) => {
                  setLesMatId(e.target.value)
                  if (!lesTitle.trim() && e.target.value) {
                    const found = courseMaterials.find((m) => String(m.id) === e.target.value)
                    if (found) setLesTitle(found.title)
                  }
                }}
                className="input-field text-xs"
              >
                <option value="">None</option>
                {courseMaterials.map((m) => (
                  <option key={m.id} value={m.id}>{m.title}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Link Coding Problem (optional)</label>
              <select
                value={lesCodingId}
                onChange={(e) => {
                  setLesCodingId(e.target.value)
                  if (!lesTitle.trim() && e.target.value) {
                    const found = courseCoding.find((cp) => String(cp.id) === e.target.value)
                    if (found) setLesTitle(found.title)
                  }
                }}
                className="input-field text-xs"
              >
                <option value="">None</option>
                {courseCoding.map((cp) => (
                  <option key={cp.id} value={cp.id}>{cp.title}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="label-text">Video / Resource URL (optional)</label>
            <input
              value={lesUrl}
              onChange={(e) => setLesUrl(e.target.value)}
              placeholder="https://youtube.com/... or documentation link"
              className="input-field"
              type="url"
            />
          </div>

          <div>
            <label className="label-text">Custom Lesson Content / Markdown (optional)</label>
            <textarea
              value={lesMarkdown}
              onChange={(e) => setLesMarkdown(e.target.value)}
              rows={5}
              placeholder="Leave blank if linked to an existing material note above, or write custom lesson content here..."
              className="input-field font-mono text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setLesModal(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">{saving ? 'Saving...' : 'Save Lesson'}</button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
