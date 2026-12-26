import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronRight,
  Circle,
  Code2,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Home,
  Layers,
  Link2,
  PlayCircle,
  Search,
  Sparkles,
  TrendingUp,
} from 'lucide-react'
import { apiFetch, downloadWithAuth } from '../../lib/api'
import type { Course, CourseCurriculum, CurriculumLesson, Material } from '../../types'
import { Alert, EmptyState, LoadingSpinner, Modal } from '../../components/UI'
import { MarkdownView } from '../../components/MarkdownView'

const COVER_GRADIENTS = [
  'from-navy via-navy-light to-indigo-900',
  'from-slate-900 via-navy to-blue-900',
  'from-navy-dark via-navy to-amber-700',
]

type CourseTab = 'curriculum' | 'progress' | 'notes'

function lessonIcon(type: CurriculumLesson['lesson_type']) {
  if (type === 'video') return <PlayCircle className="h-4 w-4 text-rose-600 shrink-0" />
  if (type === 'link') return <Link2 className="h-4 w-4 text-indigo-600 shrink-0" />
  if (type === 'practice') return <Code2 className="h-4 w-4 text-amberbrand-dark shrink-0" />
  return <FileText className="h-4 w-4 text-navy shrink-0" />
}

function lessonLabel(type: CurriculumLesson['lesson_type']) {
  if (type === 'video') return 'Video'
  if (type === 'link') return 'Resource'
  if (type === 'practice') return 'Practice'
  return 'Reading'
}

export function StudentCoursesPage() {
  const [params, setParams] = useSearchParams()
  const [courses, setCourses] = useState<Course[]>([])
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(() => {
    const q = params.get('course')
    return q ? Number(q) : null
  })
  const [activeTab, setActiveTab] = useState<CourseTab>('curriculum')
  const [curriculum, setCurriculum] = useState<CourseCurriculum | null>(null)
  const [activeChapterId, setActiveChapterId] = useState<number | null>(null)
  const [materials, setMaterials] = useState<Material[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [courseLoading, setCourseLoading] = useState(false)
  const [error, setError] = useState('')
  const [togglingId, setTogglingId] = useState<number | null>(null)
  const [activeLesson, setActiveLesson] = useState<CurriculumLesson | null>(null)
  const [preview, setPreview] = useState<{ title: string; topic: string; text: string } | null>(null)

  useEffect(() => {
    apiFetch<Course[]>('/api/courses')
      .then(setCourses)
      .catch((err: any) => setError(err.message || 'Failed to load enrolled courses'))
      .finally(() => setLoading(false))
  }, [])

  const loadCourseData = async (cid: number, searchStr = '') => {
    setCourseLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams({ course_id: String(cid) })
      if (searchStr.trim()) qs.set('search', searchStr.trim())
      const [currData, matData] = await Promise.all([
        apiFetch<CourseCurriculum>(`/api/curriculum/courses/${cid}`),
        apiFetch<Material[]>(`/api/materials?${qs}`),
      ])
      setCurriculum(currData)
      setMaterials(matData)
      if (currData.chapters.length > 0) {
        setActiveChapterId((prev) =>
          prev && currData.chapters.some((ch) => ch.id === prev) ? prev : currData.chapters[0].id
        )
      } else {
        setActiveChapterId(null)
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load course details')
    } finally {
      setCourseLoading(false)
    }
  }

  useEffect(() => {
    if (!selectedCourseId) return
    loadCourseData(selectedCourseId, search)
  }, [selectedCourseId])

  useEffect(() => {
    if (!selectedCourseId) return
    const qs = new URLSearchParams({ course_id: String(selectedCourseId) })
    if (search.trim()) qs.set('search', search.trim())
    apiFetch<Material[]>(`/api/materials?${qs}`).then(setMaterials).catch(() => {})
  }, [search])

  const openCourse = (id: number) => {
    setSelectedCourseId(id)
    setActiveTab('curriculum')
    setParams({ course: String(id) })
  }

  const backToGrid = () => {
    setSelectedCourseId(null)
    setCurriculum(null)
    setActiveChapterId(null)
    setSearch('')
    setParams({})
  }

  const toggleLessonComplete = async (lesson: CurriculumLesson, e?: React.MouseEvent) => {
    e?.stopPropagation()
    if (!selectedCourseId || togglingId === lesson.id) return
    const nextVal = !lesson.completed
    setTogglingId(lesson.id)
    setError('')
    try {
      await apiFetch(`/api/curriculum/lessons/${lesson.id}/progress`, {
        method: 'POST',
        body: JSON.stringify({ completed: nextVal }),
      })
      if (activeLesson?.id === lesson.id) {
        setActiveLesson({ ...activeLesson, completed: nextVal })
      }
      // Refresh curriculum to recompute chapter/module/course percentages cleanly
      const updated = await apiFetch<CourseCurriculum>(`/api/curriculum/courses/${selectedCourseId}`)
      setCurriculum(updated)
    } catch (err: any) {
      setError(err.message || 'Could not update progress')
    } finally {
      setTogglingId(null)
    }
  }

  const openPreview = async (mat: Material) => {
    try {
      const content = await apiFetch<{ title: string; topic: string; extracted_text: string }>(
        `/api/materials/${mat.id}/content`
      )
      setPreview({
        title: content.title,
        topic: content.topic,
        text: content.extracted_text || 'No text preview available. Use Download to open the file.',
      })
    } catch (err: any) {
      setError(err.message)
    }
  }

  if (loading) return <LoadingSpinner label="Loading your courses..." />

  const activeCourse = courses.find((c) => c.id === selectedCourseId)
  const activeChapter = curriculum?.chapters.find((ch) => ch.id === activeChapterId) || null
  const activeChapterIndex = curriculum
    ? curriculum.chapters.findIndex((ch) => ch.id === activeChapterId)
    : -1

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <div className="flex items-center gap-1.5 text-xs text-slate-500">
        <Home className="h-3.5 w-3.5" />
        <Link to="/student" className="hover:text-navy">Home</Link>
        <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
        <button onClick={backToGrid} className={activeCourse ? 'hover:text-navy' : 'font-semibold text-navy'}>
          Courses
        </button>
        {activeCourse && (
          <>
            <ChevronRight className="h-3.5 w-3.5 text-slate-300" />
            <span className="font-semibold text-navy truncate">{activeCourse.title}</span>
          </>
        )}
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      {/* Grid View — My Learning */}
      {!activeCourse ? (
        <div className="space-y-5">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-navy-50 p-2 text-navy">
              <BookOpen className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-navy">My Learning</h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Continue where you left off and explore your enrolled courses.
              </p>
            </div>
          </div>

          {courses.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-6 w-6" />}
              title="No enrolled courses yet"
              description="Ask your administrator to enroll you in a course to access materials and assessments."
            />
          ) : (
            <div className="space-y-4">
              <h2 className="text-base font-bold text-navy">Learning now</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {courses.map((c, idx) => (
                  <div key={c.id} className="card card-hover overflow-hidden flex flex-col">
                    <div className={`h-36 bg-gradient-to-br ${COVER_GRADIENTS[idx % COVER_GRADIENTS.length]} p-5 flex flex-col justify-between relative overflow-hidden`}>
                      <div className="absolute -right-8 -top-8 h-32 w-32 rounded-full bg-amberbrand/20 blur-2xl" />
                      <span className="relative z-10 self-start rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-bold text-navy">
                        Course {idx + 1} · {c.code}
                      </span>
                      <div className="relative z-10">
                        <p className="text-xl font-bold text-white leading-tight line-clamp-2">{c.title}</p>
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                      <div>
                        <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                          {c.description || 'Explore structured chapters, notes, and guided practice exercises.'}
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-500">
                          <span className="rounded-md bg-slate-100 px-2 py-0.5">{c.material_count} notes</span>
                          <span className="rounded-md bg-slate-100 px-2 py-0.5">{c.assessment_count} tests</span>
                        </div>
                      </div>
                      <button onClick={() => openCourse(c.id)} className="btn-primary w-full py-2.5 text-sm">
                        Continue <ArrowRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Structured Course Workspace (Matches Sample Design!) */
        <div className="space-y-5">
          {/* Course Header Card */}
          <div className="card p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <div className="h-14 w-14 rounded-2xl bg-gradient-to-br from-navy to-navy-light text-amberbrand flex flex-col items-center justify-center shrink-0 shadow-sm">
                  <span className="text-[10px] font-bold uppercase tracking-wider opacity-90">
                    {activeCourse.code.slice(0, 2)}
                  </span>
                  <BookOpen className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl sm:text-2xl font-bold text-navy truncate">{activeCourse.title}</h1>
                    <span className="rounded-full bg-navy-50 border border-navy/10 px-2.5 py-0.5 text-[11px] font-semibold text-navy">
                      {activeCourse.code}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {curriculum ? `${curriculum.chapters_count} chapter${curriculum.chapters_count === 1 ? '' : 's'} · ${curriculum.lessons_count} lesson${curriculum.lessons_count === 1 ? '' : 's'}` : 'Loading curriculum...'}
                    {' · '}Instructor: {activeCourse.instructor_name || 'TBA'}
                  </p>
                </div>
              </div>
              <button onClick={backToGrid} className="btn-secondary py-2 text-xs self-start sm:self-auto shrink-0">
                <ArrowLeft className="h-3.5 w-3.5" /> All Courses
              </button>
            </div>

            {/* Course Tabs */}
            <div className="flex flex-wrap items-center gap-1 border-t border-slate-100 pt-3">
              {(
                [
                  { id: 'curriculum', label: 'Curriculum', icon: <Layers className="h-3.5 w-3.5" /> },
                  { id: 'progress', label: 'Progress', icon: <TrendingUp className="h-3.5 w-3.5" /> },
                  { id: 'notes', label: `Notes & Downloads (${materials.length})`, icon: <FileText className="h-3.5 w-3.5" /> },
                ] as Array<{ id: CourseTab; label: string; icon: React.ReactNode }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition ${
                    activeTab === tab.id
                      ? 'bg-navy-50 text-navy border border-navy/15'
                      : 'text-slate-500 hover:text-navy hover:bg-slate-50'
                  }`}
                >
                  {tab.icon} {tab.label}
                </button>
              ))}
            </div>
          </div>

          {courseLoading ? (
            <LoadingSpinner label="Loading course curriculum..." />
          ) : activeTab === 'curriculum' ? (
            curriculum && curriculum.chapters.length > 0 ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Left Chapters Sidebar */}
                <div className="lg:col-span-4 card p-4 h-fit space-y-2">
                  <div className="flex items-center gap-2 px-1 pb-2 border-b border-slate-100">
                    <BookOpen className="h-4 w-4 text-navy" />
                    <h2 className="text-sm font-bold text-navy">Chapters</h2>
                    <span className="ml-auto text-xs font-semibold text-navy">
                      {Math.round(curriculum.progress_pct)}%
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {curriculum.chapters.map((ch, idx) => {
                      const isActive = ch.id === activeChapterId
                      return (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => setActiveChapterId(ch.id)}
                          className={`w-full text-left rounded-xl p-3 border transition ${
                            isActive
                              ? 'bg-navy-50 border-navy/25'
                              : 'bg-white border-transparent hover:bg-slate-50'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className={`text-xs sm:text-sm font-semibold truncate ${isActive ? 'text-navy' : 'text-slate-700'}`}>
                              {idx + 1}. {ch.title}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-500 shrink-0">
                              {Math.round(ch.progress_pct)}%
                            </span>
                          </div>
                          <div className="mt-2 h-1.5 w-full rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${ch.progress_pct >= 100 ? 'bg-emerald-500' : 'bg-navy'}`}
                              style={{ width: `${ch.progress_pct}%` }}
                            />
                          </div>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Right Chapter Content (Modules & Lessons) */}
                <div className="lg:col-span-8 card p-5 sm:p-6 space-y-5">
                  {activeChapter ? (
                    <>
                      <div className="border-b border-slate-100 pb-3">
                        <h2 className="text-xl font-bold text-navy">
                          {activeChapterIndex + 1}. {activeChapter.title}
                        </h2>
                        {activeChapter.description && (
                          <p className="text-xs sm:text-sm text-slate-500 mt-1">{activeChapter.description}</p>
                        )}
                      </div>

                      {activeChapter.modules.length === 0 ? (
                        <p className="text-sm text-slate-500 py-8 text-center">
                          No modules have been added to this chapter yet.
                        </p>
                      ) : (
                        <div className="space-y-4">
                          {activeChapter.modules.map((mod) => (
                            <div
                              key={mod.id}
                              className="rounded-2xl border border-slate-200 bg-white overflow-hidden"
                            >
                              <div className="px-4 py-3 bg-slate-50/70 border-b border-slate-100 flex items-center justify-between gap-3">
                                <h3 className="text-sm font-bold text-navy">{mod.title}</h3>
                                <div className="flex items-center gap-2 shrink-0">
                                  <div className="hidden sm:block h-1.5 w-20 rounded-full bg-slate-200 overflow-hidden">
                                    <div
                                      className={`h-full rounded-full transition-all ${mod.progress_pct >= 100 ? 'bg-emerald-500' : 'bg-amberbrand-dark'}`}
                                      style={{ width: `${mod.progress_pct}%` }}
                                    />
                                  </div>
                                  <span className="text-[11px] font-medium text-slate-500">
                                    {Math.round(mod.progress_pct)}% complete
                                  </span>
                                </div>
                              </div>

                              <div className="divide-y divide-slate-100">
                                {mod.lessons.length === 0 ? (
                                  <p className="px-4 py-3 text-xs text-slate-400">No lessons yet.</p>
                                ) : (
                                  mod.lessons.map((les) => (
                                    <div
                                      key={les.id}
                                      onClick={() => setActiveLesson(les)}
                                      role="button"
                                      tabIndex={0}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter' || e.key === ' ') setActiveLesson(les)
                                      }}
                                      className="flex items-center justify-between gap-3 px-4 py-3.5 hover:bg-slate-50/90 transition cursor-pointer"
                                    >
                                      <div className="flex items-center gap-3 min-w-0">
                                        <button
                                          type="button"
                                          onClick={(e) => toggleLessonComplete(les, e)}
                                          disabled={togglingId === les.id}
                                          className="shrink-0 rounded-full p-0.5 hover:scale-110 transition"
                                          title={les.completed ? 'Mark as incomplete' : 'Mark as complete'}
                                        >
                                          {les.completed ? (
                                            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                                          ) : (
                                            <Circle className="h-5 w-5 text-slate-300 hover:text-navy" />
                                          )}
                                        </button>
                                        {lessonIcon(les.lesson_type)}
                                        <span
                                          className={`text-sm font-medium truncate ${
                                            les.completed ? 'text-slate-500 line-through' : 'text-navy'
                                          }`}
                                        >
                                          {les.title}
                                        </span>
                                      </div>
                                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 shrink-0">
                                        {lessonLabel(les.lesson_type)}
                                      </span>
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
            ) : (
              <EmptyState
                icon={<Layers className="h-6 w-6" />}
                title="No structured chapters yet"
                description="Your instructor hasn't organized chapters yet. Check the Notes & Downloads tab for uploaded study materials."
                action={
                  <button onClick={() => setActiveTab('notes')} className="btn-primary text-xs">
                    Open Notes &amp; Downloads ({materials.length})
                  </button>
                }
              />
            )
          ) : activeTab === 'progress' ? (
            <div className="card p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-navy">Overall Course Progress</h2>
                  <p className="text-xs text-slate-500">
                    {curriculum?.completed_count || 0} of {curriculum?.lessons_count || 0} lessons completed
                  </p>
                </div>
                <span className="text-3xl font-bold text-navy">
                  {Math.round(curriculum?.progress_pct || 0)}%
                </span>
              </div>
              <div className="h-3 w-full rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-navy to-amberbrand transition-all"
                  style={{ width: `${curriculum?.progress_pct || 0}%` }}
                />
              </div>

              <div className="space-y-2.5 pt-2">
                {(curriculum?.chapters || []).map((ch, idx) => (
                  <div
                    key={ch.id}
                    className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-navy truncate">
                        Chapter {idx + 1}: {ch.title}
                      </p>
                      <p className="text-xs text-slate-500">
                        {ch.completed_count}/{ch.total_count} lessons completed
                      </p>
                    </div>
                    <div className="flex items-center gap-3 sm:w-52 shrink-0">
                      <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${ch.progress_pct >= 100 ? 'bg-emerald-500' : 'bg-navy'}`}
                          style={{ width: `${ch.progress_pct}%` }}
                        />
                      </div>
                      <span className="text-xs font-bold text-navy w-10 text-right">
                        {Math.round(ch.progress_pct)}%
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Notes & Downloads Tab (preserves full existing notes/PDF access!) */
            <div className="card p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <h2 className="text-base font-bold text-navy">All Course Notes &amp; Downloads</h2>
                <div className="relative w-full sm:w-64">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search chapter notes..."
                    className="input-field pl-9 py-2"
                  />
                </div>
              </div>

              {materials.length === 0 ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  No learning materials found for this course yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {materials.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-slate-200 p-4 hover:bg-slate-50/70 transition"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="rounded-xl bg-navy-50 p-2.5 text-navy shrink-0">
                          <FileText className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="font-semibold text-navy truncate">{m.title}</h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Topic: <span className="font-medium text-slate-700">{m.topic}</span> ·{' '}
                            {m.file_name.replace(/\.(md|txt)$/i, '.pdf')}
                          </p>
                          {m.description && (
                            <p className="text-xs text-slate-500 mt-1 line-clamp-2">{m.description}</p>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {m.has_text && (
                          <button onClick={() => openPreview(m)} className="btn-secondary py-1.5 px-3 text-xs">
                            <Eye className="h-3.5 w-3.5" /> Read
                          </button>
                        )}
                        <button
                          onClick={() =>
                            downloadWithAuth(
                              `/api/materials/${m.id}/download`,
                              m.file_name.replace(/\.(md|txt)$/i, '.pdf')
                            )
                          }
                          className="btn-primary py-1.5 px-3 text-xs"
                        >
                          <Download className="h-3.5 w-3.5" /> Download PDF
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Lesson Reader Modal */}
      <Modal
        open={Boolean(activeLesson)}
        title={activeLesson?.title || ''}
        onClose={() => setActiveLesson(null)}
        maxWidth="max-w-3xl"
      >
        {activeLesson && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-navy-50 px-2.5 py-1 text-xs font-semibold text-navy">
                  {lessonIcon(activeLesson.lesson_type)} {lessonLabel(activeLesson.lesson_type)}
                </span>
                {activeLesson.material_topic && (
                  <span className="rounded-full bg-amberbrand-light px-2.5 py-1 text-xs font-semibold text-amber-900">
                    {activeLesson.material_topic}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {activeLesson.material_id && (
                  <button
                    type="button"
                    onClick={() =>
                      downloadWithAuth(
                        `/api/materials/${activeLesson.material_id}/download`,
                        (activeLesson.material_file_name || 'study_notes').replace(/\.(md|txt)$/i, '.pdf')
                      )
                    }
                    className="btn-secondary py-1.5 px-3 text-xs"
                  >
                    <Download className="h-3.5 w-3.5" /> PDF
                  </button>
                )}
                {selectedCourseId && (
                  <Link
                    to={`/student/assistant?course_id=${selectedCourseId}&topic=${encodeURIComponent(activeLesson.material_topic || activeLesson.title)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-light transition"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amberbrand" /> Ask AI Tutor
                  </Link>
                )}
              </div>
            </div>

            {activeLesson.resource_url && (
              <a
                href={activeLesson.resource_url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-3 rounded-xl border border-indigo-200 bg-indigo-50/70 px-4 py-3 text-xs font-semibold text-indigo-900 hover:bg-indigo-50 transition"
              >
                <span className="truncate">Open attached resource: {activeLesson.resource_url}</span>
                <ExternalLink className="h-4 w-4 shrink-0" />
              </a>
            )}

            {activeLesson.coding_problem_id && (
              <div className="rounded-xl border border-amberbrand/50 bg-amberbrand-light/50 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-navy">
                  <p className="font-bold">Coding Practice: {activeLesson.coding_problem_title || activeLesson.title}</p>
                  <p className="text-slate-600 mt-0.5">Solve this Python challenge inside the interactive CodeSpace editor.</p>
                </div>
                <Link
                  to={`/student/codespace/${activeLesson.coding_problem_id}`}
                  className="btn-amber py-2 px-3.5 text-xs"
                >
                  <Code2 className="h-3.5 w-3.5" /> Solve in CodeSpace
                </Link>
              </div>
            )}

            {activeLesson.content_markdown && (
              <div className="rounded-xl bg-slate-50/70 border border-slate-200 p-5 max-h-[55vh] overflow-y-auto">
                <MarkdownView content={activeLesson.content_markdown} />
              </div>
            )}

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setActiveLesson(null)}
                className="btn-secondary text-xs"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => toggleLessonComplete(activeLesson)}
                disabled={togglingId === activeLesson.id}
                className={activeLesson.completed ? 'btn-secondary text-xs' : 'btn-primary text-xs'}
              >
                <CheckCircle2 className="h-4 w-4" />
                {activeLesson.completed ? 'Mark Incomplete' : 'Mark as Complete'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Material Preview Modal */}
      <Modal open={!!preview} title={preview?.title || ''} onClose={() => setPreview(null)} maxWidth="max-w-3xl">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <span className="text-xs font-semibold text-amber-900 bg-amberbrand-light inline-block px-2.5 py-1 rounded-full">
            Topic: {preview?.topic}
          </span>
          {selectedCourseId && preview && (
            <Link
              to={`/student/assistant?course_id=${selectedCourseId}&topic=${encodeURIComponent(preview.topic)}`}
              className="inline-flex items-center gap-1.5 rounded-lg bg-navy px-3 py-1.5 text-xs font-semibold text-white hover:bg-navy-light transition"
            >
              <Sparkles className="h-3.5 w-3.5 text-amberbrand" /> Ask AI Tutor about this
            </Link>
          )}
        </div>
        <div className="rounded-xl bg-slate-50/70 border border-slate-200 p-5 sm:p-6 max-h-[66vh] overflow-y-auto">
          {preview?.text ? <MarkdownView content={preview.text} /> : null}
        </div>
      </Modal>
    </div>
  )
}
