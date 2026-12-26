import React, { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { apiFetch } from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import type { CalendarEventItem, CalendarEventType, Course } from '../types'
import { Alert, Breadcrumb, LoadingSpinner, Modal } from '../components/UI'

const EVENT_META: Record<
  CalendarEventType,
  { label: string; pill: string; dot: string; badge: string }
> = {
  quiz: {
    label: 'Quiz',
    pill: 'bg-amberbrand-light text-amber-900 border-amberbrand/50',
    dot: 'bg-amberbrand-dark',
    badge: 'bg-amberbrand-light text-amber-900',
  },
  deadline: {
    label: 'Deadline',
    pill: 'bg-rose-50 text-rose-800 border-rose-200',
    dot: 'bg-rose-500',
    badge: 'bg-rose-50 text-rose-700',
  },
  exam: {
    label: 'Exam',
    pill: 'bg-navy text-white border-navy',
    dot: 'bg-navy',
    badge: 'bg-navy text-white',
  },
  lecture: {
    label: 'Lecture',
    pill: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    dot: 'bg-indigo-500',
    badge: 'bg-indigo-50 text-indigo-700',
  },
  event: {
    label: 'Event',
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    dot: 'bg-emerald-500',
    badge: 'bg-emerald-50 text-emerald-700',
  },
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function toDateKey(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function toMonthParam(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`
}

function formatEventTime(item: CalendarEventItem): string {
  if (item.all_day) return 'All day'
  const d = new Date(item.event_date)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

export function CalendarPage() {
  const { user } = useAuth()
  const canCreate = user?.role === 'instructor' || user?.role === 'admin'
  const isAdmin = user?.role === 'admin'

  const today = useMemo(() => new Date(), [])
  const todayKey = toDateKey(today)

  const [viewYear, setViewYear] = useState(today.getFullYear())
  const [viewMonth, setViewMonth] = useState(today.getMonth())
  const [selectedKey, setSelectedKey] = useState(todayKey)

  const [courses, setCourses] = useState<Course[]>([])
  const [items, setItems] = useState<CalendarEventItem[]>([])
  const [upcoming, setUpcoming] = useState<CalendarEventItem[]>([])
  const [courseFilter, setCourseFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState<'all' | CalendarEventType>('all')
  const [showCourseQuizzes, setShowCourseQuizzes] = useState(!isAdmin)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Add/Edit Modal state
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<CalendarEventItem | null>(null)
  const [saving, setSaving] = useState(false)
  const [formTitle, setFormTitle] = useState('')
  const [formCourseId, setFormCourseId] = useState('')
  const [formType, setFormType] = useState<CalendarEventType>('deadline')
  const [formDate, setFormDate] = useState(todayKey)
  const [formTime, setFormTime] = useState('17:00')
  const [formAllDay, setFormAllDay] = useState(false)
  const [formDesc, setFormDesc] = useState('')

  const loadMonth = async () => {
    try {
      const includeQuizzes = !isAdmin || showCourseQuizzes || Boolean(courseFilter)
      const qs = new URLSearchParams({
        month: toMonthParam(viewYear, viewMonth),
        include_assessments: String(includeQuizzes),
      })
      if (courseFilter) qs.set('course_id', courseFilter)
      if (typeFilter !== 'all') qs.set('event_type', typeFilter)

      const upQs = new URLSearchParams({
        include_assessments: String(includeQuizzes),
      })
      if (courseFilter) upQs.set('course_id', courseFilter)

      const [monthData, allData] = await Promise.all([
        apiFetch<CalendarEventItem[]>(`/api/calendar?${qs}`),
        apiFetch<CalendarEventItem[]>(`/api/calendar?${upQs}`),
      ])
      const visibleMonth = includeQuizzes ? monthData : monthData.filter((it) => it.source !== 'assessment')
      const visibleAll = includeQuizzes ? allData : allData.filter((it) => it.source !== 'assessment')
      setItems(visibleMonth)
      const nowStart = new Date()
      nowStart.setHours(0, 0, 0, 0)
      setUpcoming(visibleAll.filter((it) => new Date(it.event_date) >= nowStart).slice(0, 6))
    } catch (err: any) {
      setError(err.message || 'Failed to load calendar events.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    apiFetch<Course[]>('/api/courses')
      .then((list) => {
        setCourses(list)
        if (!isAdmin && list.length > 0 && !formCourseId) {
          setFormCourseId(String(list[0].id))
        }
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    loadMonth()
  }, [viewYear, viewMonth, courseFilter, typeFilter, showCourseQuizzes])

  const eventsByDay = useMemo(() => {
    const map: Record<string, CalendarEventItem[]> = {}
    for (const item of items) {
      const key = toDateKey(new Date(item.event_date))
      if (!map[key]) map[key] = []
      map[key].push(item)
    }
    return map
  }, [items])

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay()
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate()
    const cells: Array<{ date: Date | null; key: string }> = []
    for (let i = 0; i < firstDay; i++) {
      cells.push({ date: null, key: `empty-${i}` })
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(viewYear, viewMonth, d)
      cells.push({ date: dt, key: toDateKey(dt) })
    }
    return cells
  }, [viewYear, viewMonth])

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1)
      setViewMonth(11)
    } else {
      setViewMonth((m) => m - 1)
    }
  }

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1)
      setViewMonth(0)
    } else {
      setViewMonth((m) => m + 1)
    }
  }

  const goToday = () => {
    setViewYear(today.getFullYear())
    setViewMonth(today.getMonth())
    setSelectedKey(todayKey)
  }

  const openCreateModal = (dateKey?: string) => {
    setEditing(null)
    setFormTitle('')
    setFormType('deadline')
    setFormDate(dateKey || selectedKey || todayKey)
    setFormTime('17:00')
    setFormAllDay(false)
    setFormDesc('')
    setFormCourseId(isAdmin ? '' : courses[0] ? String(courses[0].id) : '')
    setModalOpen(true)
  }

  const openEditModal = (item: CalendarEventItem) => {
    const dt = new Date(item.event_date)
    setEditing(item)
    setFormTitle(item.title)
    setFormType(item.event_type)
    setFormCourseId(item.course_id ? String(item.course_id) : '')
    setFormDate(toDateKey(dt))
    const hh = String(dt.getHours()).padStart(2, '0')
    const mm = String(dt.getMinutes()).padStart(2, '0')
    setFormTime(`${hh}:${mm}`)
    setFormAllDay(item.all_day)
    setFormDesc(item.description || '')
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formTitle.trim() || !formDate) return
    if (!isAdmin && !formCourseId) {
      setError('Please select a course for this event.')
      return
    }
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const localDate = formAllDay
        ? new Date(`${formDate}T00:00:00`)
        : new Date(`${formDate}T${formTime || '17:00'}:00`)
      const body = {
        course_id: formCourseId ? Number(formCourseId) : null,
        title: formTitle.trim(),
        description: formDesc.trim(),
        event_type: formType,
        event_date: localDate.toISOString(),
        all_day: formAllDay,
      }
      if (editing && editing.id !== null) {
        await apiFetch(`/api/calendar/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(body),
        })
        setSuccess('Calendar event updated.')
      } else {
        await apiFetch('/api/calendar', {
          method: 'POST',
          body: JSON.stringify(body),
        })
        setSuccess('Event added to the calendar.')
      }
      setModalOpen(false)
      setSelectedKey(formDate)
      await loadMonth()
    } catch (err: any) {
      setError(err.message || 'Could not save event.')
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async (item: CalendarEventItem) => {
    if (item.id === null) return
    if (!confirm(`Delete "${item.title}"?`)) return
    setError('')
    setSuccess('')
    try {
      await apiFetch(`/api/calendar/${item.id}`, { method: 'DELETE' })
      setSuccess('Event removed.')
      await loadMonth()
    } catch (err: any) {
      setError(err.message || 'Could not delete event.')
    }
  }

  if (loading) return <LoadingSpinner label="Loading academic calendar..." />

  const homePath = user?.role === 'admin' ? '/admin' : user?.role === 'instructor' ? '/instructor' : '/student'
  const assessmentsPath = user?.role === 'student' ? '/student/assessments' : '/instructor/assessments'
  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString([], {
    month: 'long',
    year: 'numeric',
  })
  const selectedEvents = eventsByDay[selectedKey] || []
  const selectedLabel = new Date(`${selectedKey}T00:00:00`).toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  })

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Dashboard', to: homePath }, { label: 'Calendar' }]} />
          <h1 className="text-2xl font-bold text-navy flex items-center gap-2">
            <CalendarIcon className="h-6 w-6 text-amberbrand-dark" /> Academic Calendar
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            {isAdmin
              ? 'Manage campus-wide and academic events. Filter by course or toggle course quizzes to inspect synced assessment deadlines.'
              : canCreate
              ? 'Mark lectures, topic deadlines, quizzes, and events. Assessment due dates sync automatically.'
              : 'Track upcoming classes, topic deadlines, quizzes, and campus events from your enrolled courses.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isAdmin && (
            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 cursor-pointer hover:bg-slate-50">
              <input
                type="checkbox"
                checked={showCourseQuizzes || Boolean(courseFilter)}
                disabled={Boolean(courseFilter)}
                onChange={(e) => setShowCourseQuizzes(e.target.checked)}
                className="rounded"
              />
              Show course quizzes
            </label>
          )}
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="input-field py-2 text-xs sm:w-48"
          >
            <option value="">All Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
          {canCreate && (
            <button onClick={() => openCreateModal()} className="btn-amber py-2 px-4 text-xs">
              <Plus className="h-4 w-4" /> Add Event
            </button>
          )}
        </div>
      </div>

      {/* Type filter chips */}
      <div className="flex flex-wrap items-center gap-2">
        {(['all', 'quiz', 'deadline', 'exam', 'lecture', 'event'] as const).map((t) => {
          const active = typeFilter === t
          return (
            <button
              key={t}
              type="button"
              onClick={() => setTypeFilter(t)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
                active
                  ? 'bg-navy text-white border-navy'
                  : 'bg-white text-slate-600 border-slate-200 hover:border-navy/30 hover:text-navy'
              }`}
            >
              {t !== 'all' && (
                <span
                  className={`h-2 w-2 rounded-full ${active ? 'bg-amberbrand' : EVENT_META[t].dot}`}
                />
              )}
              {t === 'all' ? 'All Events' : EVENT_META[t].label}
            </button>
          )
        })}
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}
      {success && <Alert type="success" message={success} onDismiss={() => setSuccess('')} />}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Monthly Grid */}
        <div className="xl:col-span-8 card p-4 sm:p-5">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h2 className="text-lg font-bold text-navy">{monthLabel}</h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={goToday}
                className="btn-secondary py-1.5 px-3 text-xs"
              >
                Today
              </button>
              <button
                type="button"
                onClick={prevMonth}
                className="btn-secondary p-1.5"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={nextMonth}
                className="btn-secondary p-1.5"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-1">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="py-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400"
              >
                {wd}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {calendarCells.map((cell) => {
              if (!cell.date) {
                return <div key={cell.key} className="min-h-[60px] sm:min-h-[96px] rounded-xl bg-slate-50/50" />
              }
              const dayEvents = eventsByDay[cell.key] || []
              const isToday = cell.key === todayKey
              const isSelected = cell.key === selectedKey
              return (
                <button
                  key={cell.key}
                  type="button"
                  onClick={() => setSelectedKey(cell.key)}
                  className={`min-h-[60px] sm:min-h-[96px] p-1.5 sm:p-2 rounded-xl border text-left flex flex-col justify-between transition ${
                    isSelected
                      ? 'border-navy bg-navy-50/70 ring-1 ring-navy/20'
                      : isToday
                      ? 'border-amberbrand bg-amberbrand-light/30'
                      : 'border-slate-200/80 bg-white hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold ${
                      isToday
                        ? 'bg-navy text-white'
                        : isSelected
                        ? 'text-navy font-bold'
                        : 'text-slate-700'
                    }`}
                  >
                    {cell.date.getDate()}
                  </span>

                  {/* Desktop pills */}
                  <div className="hidden sm:flex flex-col gap-1 w-full mt-1">
                    {dayEvents.slice(0, 2).map((ev) => (
                      <span
                        key={ev.key}
                        className={`truncate rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${EVENT_META[ev.event_type].pill}`}
                      >
                        {ev.title}
                      </span>
                    ))}
                    {dayEvents.length > 2 && (
                      <span className="text-[10px] font-semibold text-navy/70 px-1">
                        +{dayEvents.length - 2} more
                      </span>
                    )}
                  </div>

                  {/* Mobile dots */}
                  {dayEvents.length > 0 && (
                    <div className="flex sm:hidden flex-wrap gap-1 mt-1">
                      {dayEvents.slice(0, 3).map((ev) => (
                        <span
                          key={ev.key}
                          className={`h-1.5 w-1.5 rounded-full ${EVENT_META[ev.event_type].dot}`}
                        />
                      ))}
                    </div>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {/* Side Panel: Selected Day + Upcoming */}
        <div className="xl:col-span-4 space-y-5">
          <div className="card p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Selected Date
                </p>
                <h3 className="text-sm font-bold text-navy mt-0.5">{selectedLabel}</h3>
              </div>
              {canCreate && (
                <button
                  type="button"
                  onClick={() => openCreateModal(selectedKey)}
                  className="btn-secondary py-1.5 px-2.5 text-xs shrink-0"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              )}
            </div>

            {selectedEvents.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center rounded-xl bg-slate-50 border border-dashed border-slate-200">
                No events scheduled on this date.
              </p>
            ) : (
              <div className="space-y-2.5">
                {selectedEvents.map((ev) => (
                  <div
                    key={ev.key}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${EVENT_META[ev.event_type].badge}`}
                        >
                          {EVENT_META[ev.event_type].label}
                        </span>
                        <span className="rounded-md bg-white border border-slate-200 px-2 py-0.5 text-[10px] font-semibold text-navy">
                          {ev.course_code || 'Campus-wide'}
                        </span>
                      </div>
                      {ev.can_edit && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(ev)}
                            className="rounded-md p-1 text-slate-400 hover:text-navy hover:bg-white"
                            title="Edit event"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(ev)}
                            className="rounded-md p-1 text-slate-400 hover:text-rose-600 hover:bg-white"
                            title="Delete event"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-navy">{ev.title}</p>
                    {ev.description && (
                      <p className="text-xs text-slate-600 leading-relaxed">{ev.description}</p>
                    )}
                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1">
                        <Clock className="h-3 w-3" /> {formatEventTime(ev)}
                      </span>
                      {ev.source === 'assessment' ? (
                        <Link
                          to={assessmentsPath}
                          className="font-semibold text-navy underline decoration-amberbrand underline-offset-2"
                        >
                          Open Assessments →
                        </Link>
                      ) : (
                        ev.created_by_name && <span className="truncate">{ev.created_by_name}</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Upcoming list */}
          <div className="card p-5 space-y-3">
            <h3 className="text-sm font-bold text-navy">Upcoming Events & Deadlines</h3>
            {upcoming.length === 0 ? (
              <p className="text-xs text-slate-500">Nothing upcoming right now.</p>
            ) : (
              <div className="space-y-2">
                {upcoming.map((ev) => {
                  const dt = new Date(ev.event_date)
                  return (
                    <button
                      key={ev.key}
                      type="button"
                      onClick={() => {
                        setViewYear(dt.getFullYear())
                        setViewMonth(dt.getMonth())
                        setSelectedKey(toDateKey(dt))
                      }}
                      className="w-full flex items-center gap-3 rounded-xl border border-slate-100 hover:bg-slate-50 p-2.5 text-left transition"
                    >
                      <div className="h-10 w-10 rounded-lg bg-navy-50 text-navy flex flex-col items-center justify-center shrink-0">
                        <span className="text-[9px] font-bold uppercase leading-none">
                          {dt.toLocaleDateString([], { month: 'short' })}
                        </span>
                        <span className="text-sm font-bold leading-tight">{dt.getDate()}</span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold text-navy truncate">{ev.title}</p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {ev.course_code || 'Campus-wide'} · {EVENT_META[ev.event_type].label}
                        </p>
                      </div>
                      <span className={`h-2 w-2 rounded-full shrink-0 ${EVENT_META[ev.event_type].dot}`} />
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Add / Edit Event Modal */}
      <Modal
        open={modalOpen}
        title={editing ? 'Edit Calendar Event' : 'Add Calendar Event'}
        onClose={() => setModalOpen(false)}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="label-text">Event Title</label>
            <input
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g., Unit 3 Graphs Topic Deadline"
              className="input-field"
              required
              minLength={2}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Course</label>
              <select
                value={formCourseId}
                onChange={(e) => setFormCourseId(e.target.value)}
                className="input-field"
                required={!isAdmin}
              >
                {isAdmin && <option value="">Campus-wide (All Users)</option>}
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label-text">Event Type</label>
              <select
                value={formType}
                onChange={(e) => setFormType(e.target.value as CalendarEventType)}
                className="input-field"
              >
                <option value="deadline">Topic Deadline</option>
                <option value="quiz">Quiz</option>
                <option value="exam">Exam</option>
                <option value="lecture">Lecture / Session</option>
                <option value="event">General Event</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Date</label>
              <input
                type="date"
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="input-field"
                required
              />
            </div>
            <div>
              <label className="label-text">Time</label>
              <input
                type="time"
                value={formTime}
                onChange={(e) => setFormTime(e.target.value)}
                className="input-field"
                disabled={formAllDay}
              />
            </div>
          </div>

          <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={formAllDay}
              onChange={(e) => setFormAllDay(e.target.checked)}
              className="rounded"
            />
            All-day event
          </label>

          <div>
            <label className="label-text">Description / Instructions (optional)</label>
            <textarea
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              rows={3}
              placeholder="Add syllabus scope, preparation notes, or meeting link..."
              className="input-field"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">
              Cancel
            </button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Event'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
