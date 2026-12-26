import React, { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  CalendarClock,
  CheckCircle2,
  MessageSquare,
  Play,
  Plus,
  Radio,
  Square,
  Trash2,
  Video,
} from 'lucide-react'
import { apiFetch } from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import type { Course, LiveClassItem, LiveMeetingMode } from '../types'
import { Alert, Breadcrumb, EmptyState, LoadingSpinner, Modal } from '../components/UI'

function defaultScheduleValue(): string {
  const d = new Date(Date.now() + 30 * 60_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

export function LiveClassesPage() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const canSchedule = user?.role === 'instructor' || user?.role === 'admin'

  const [courses, setCourses] = useState<Course[]>([])
  const [classes, setClasses] = useState<LiveClassItem[]>([])
  const [courseFilter, setCourseFilter] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  // Schedule Modal
  const [modalOpen, setModalOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [formCourseId, setFormCourseId] = useState('')
  const [formTitle, setFormTitle] = useState('')
  const [formDesc, setFormDesc] = useState('')
  const [formWhen, setFormWhen] = useState(defaultScheduleValue())
  const [formDuration, setFormDuration] = useState(60)
  const [formMode, setFormMode] = useState<LiveMeetingMode>('jitsi')
  const [formUrl, setFormUrl] = useState('')

  const loadData = async () => {
    try {
      const qs = courseFilter ? `?course_id=${courseFilter}` : ''
      const [cList, lcList] = await Promise.all([
        apiFetch<Course[]>('/api/courses'),
        apiFetch<LiveClassItem[]>(`/api/live-classes${qs}`),
      ])
      setCourses(cList)
      setClasses(lcList)
      if (!formCourseId && cList.length > 0) setFormCourseId(String(cList[0].id))
    } catch (err: any) {
      setError(err.message || 'Failed to load live classes.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [courseFilter])

  const openModal = () => {
    setFormTitle('')
    setFormDesc('')
    setFormWhen(defaultScheduleValue())
    setFormDuration(60)
    setFormMode('jitsi')
    setFormUrl('')
    if (!formCourseId && courses[0]) setFormCourseId(String(courses[0].id))
    setModalOpen(true)
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formCourseId || !formTitle.trim()) return
    setSaving(true)
    setError('')
    setSuccess('')
    try {
      const created = await apiFetch<LiveClassItem>('/api/live-classes', {
        method: 'POST',
        body: JSON.stringify({
          course_id: Number(formCourseId),
          title: formTitle.trim(),
          description: formDesc.trim(),
          scheduled_at: new Date(formWhen).toISOString(),
          duration_minutes: formDuration,
          meeting_mode: formMode,
          meeting_url: formMode === 'custom' ? formUrl.trim() : null,
        }),
      })
      setModalOpen(false)
      setSuccess(`Scheduled live class "${created.title}".`)
      await loadData()
    } catch (err: any) {
      setError(err.message || 'Could not schedule live class.')
    } finally {
      setSaving(false)
    }
  }

  const updateStatus = async (lc: LiveClassItem, status: 'live' | 'ended') => {
    setError('')
    try {
      await apiFetch(`/api/live-classes/${lc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      if (status === 'live') {
        navigate(`/live-class/${lc.id}`)
      } else {
        setSuccess(`Ended "${lc.title}". Students can still review the Q&A chat.`)
        await loadData()
      }
    } catch (err: any) {
      setError(err.message || 'Could not update class status.')
    }
  }

  const handleDelete = async (lc: LiveClassItem) => {
    if (!confirm(`Delete "${lc.title}" and its Q&A chat history?`)) return
    try {
      await apiFetch(`/api/live-classes/${lc.id}`, { method: 'DELETE' })
      setClasses((prev) => prev.filter((x) => x.id !== lc.id))
      setSuccess('Live class deleted.')
    } catch (err: any) {
      setError(err.message || 'Could not delete live class.')
    }
  }

  if (loading) return <LoadingSpinner label="Loading live classes..." />

  const homePath = user?.role === 'admin' ? '/admin' : user?.role === 'instructor' ? '/instructor' : '/student'
  const liveNow = classes.filter((c) => c.status === 'live')
  const upcoming = classes.filter((c) => c.status === 'scheduled')
  const past = classes.filter((c) => c.status === 'ended')

  const renderCard = (lc: LiveClassItem) => {
    const dt = new Date(lc.scheduled_at)
    const isLive = lc.status === 'live'
    const isEnded = lc.status === 'ended'
    return (
      <div
        key={lc.id}
        className={`card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
          isLive ? 'border-rose-300 ring-1 ring-rose-200 bg-rose-50/20' : ''
        }`}
      >
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            {isLive ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-0.5 text-[11px] font-bold text-white animate-pulse">
                <Radio className="h-3 w-3" /> LIVE NOW
              </span>
            ) : isEnded ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                <CheckCircle2 className="h-3 w-3" /> Ended
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-amberbrand-light px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                <CalendarClock className="h-3 w-3" /> Scheduled
              </span>
            )}
            <span className="rounded-md bg-navy px-2 py-0.5 text-[11px] font-semibold text-white">
              {lc.course_code}
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {lc.meeting_mode === 'jitsi' ? 'Built-in Video Room' : 'External Meeting Link'}
            </span>
          </div>

          <h3 className="text-lg font-bold text-navy">{lc.title}</h3>
          {lc.description && <p className="text-xs text-slate-600 line-clamp-2">{lc.description}</p>}

          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500 pt-0.5">
            <span>
              {dt.toLocaleString([], {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
              })}{' '}
              · {lc.duration_minutes} mins
            </span>
            {lc.instructor_name && <span>Host: <strong className="text-slate-700">{lc.instructor_name}</strong></span>}
            <span className="inline-flex items-center gap-1">
              <MessageSquare className="h-3.5 w-3.5" /> {lc.message_count} chat msg{lc.message_count === 1 ? '' : 's'}
            </span>
            {lc.unanswered_questions_count > 0 && (
              <span className="rounded-full bg-amberbrand-light border border-amberbrand/50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                {lc.unanswered_questions_count} unanswered Q{lc.unanswered_questions_count === 1 ? '' : 's'}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {lc.can_manage && !isLive && !isEnded && (
            <button onClick={() => updateStatus(lc, 'live')} className="btn-amber py-2 px-3.5 text-xs">
              <Play className="h-3.5 w-3.5" /> Go Live
            </button>
          )}
          <Link
            to={`/live-class/${lc.id}`}
            className={isLive ? 'btn-primary py-2 px-4 text-xs bg-rose-600 hover:bg-rose-700' : 'btn-primary py-2 px-3.5 text-xs'}
          >
            <Video className="h-3.5 w-3.5" />
            {isLive ? 'Join Live Class' : isEnded ? 'View Q&A Chat' : 'Open Room'}
          </Link>
          {lc.can_manage && isLive && (
            <button onClick={() => updateStatus(lc, 'ended')} className="btn-secondary py-2 px-3 text-xs">
              <Square className="h-3.5 w-3.5" /> End
            </button>
          )}
          {lc.can_manage && (
            <button onClick={() => handleDelete(lc)} className="btn-danger py-2 px-2.5 text-xs" title="Delete class">
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Dashboard', to: homePath }, { label: 'Live Classes' }]} />
          <h1 className="text-2xl font-bold text-navy flex items-center gap-2">
            <Video className="h-6 w-6 text-amberbrand-dark" /> Live Classes &amp; Q&amp;A
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {canSchedule
              ? 'Host live video classes and answer student questions in real time inside one classroom.'
              : 'Join live classes for your enrolled courses and ask questions in the real-time Q&A chat.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={courseFilter}
            onChange={(e) => setCourseFilter(e.target.value)}
            className="input-field py-2 text-xs sm:w-48"
          >
            <option value="">All Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
            ))}
          </select>
          {canSchedule && (
            <button onClick={openModal} className="btn-amber py-2 px-4 text-xs">
              <Plus className="h-4 w-4" /> Schedule Live Class
            </button>
          )}
        </div>
      </div>

      {success && <Alert type="success" message={success} onDismiss={() => setSuccess('')} />}
      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      {classes.length === 0 ? (
        <EmptyState
          icon={<Video className="h-6 w-6" />}
          title="No live classes scheduled yet"
          description={
            canSchedule
              ? 'Click Schedule Live Class to launch a built-in video room or share a Google Meet / Zoom link with live Q&A chat.'
              : 'When your instructor schedules a live class for an enrolled course, it will appear here.'
          }
          action={
            canSchedule ? (
              <button onClick={openModal} className="btn-primary text-xs">
                <Plus className="h-4 w-4" /> Schedule First Live Class
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-6">
          {liveNow.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-rose-700 flex items-center gap-2">
                <Radio className="h-4 w-4 animate-pulse" /> Live Now ({liveNow.length})
              </h2>
              <div className="space-y-3">{liveNow.map(renderCard)}</div>
            </section>
          )}

          {upcoming.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-navy">
                Upcoming Classes ({upcoming.length})
              </h2>
              <div className="space-y-3">{upcoming.map(renderCard)}</div>
            </section>
          )}

          {past.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
                Past Classes &amp; Q&amp;A Archive ({past.length})
              </h2>
              <div className="space-y-3">{past.map(renderCard)}</div>
            </section>
          )}
        </div>
      )}

      {/* Schedule Live Class Modal */}
      <Modal open={modalOpen} title="Schedule Live Class" onClose={() => setModalOpen(false)} maxWidth="max-w-lg">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="label-text">Course</label>
            <select value={formCourseId} onChange={(e) => setFormCourseId(e.target.value)} className="input-field" required>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="label-text">Class Title</label>
            <input
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="e.g., Doubt Clearing Session: Dynamic Programming"
              className="input-field"
              required
              minLength={2}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Date &amp; Time</label>
              <input
                type="datetime-local"
                value={formWhen}
                onChange={(e) => setFormWhen(e.target.value)}
                className="input-field"
                required
              />
            </div>
            <div>
              <label className="label-text">Duration (mins)</label>
              <input
                type="number"
                min={5}
                max={480}
                value={formDuration}
                onChange={(e) => setFormDuration(Number(e.target.value))}
                className="input-field"
                required
              />
            </div>
          </div>

          <div>
            <label className="label-text">Video Room Mode</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFormMode('jitsi')}
                className={`rounded-xl border p-3 text-left text-xs transition ${
                  formMode === 'jitsi'
                    ? 'border-navy bg-navy-50 text-navy font-semibold'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <p className="font-bold">Built-in Live Room</p>
                <p className="text-[11px] font-normal text-slate-500 mt-0.5">Auto-created video room embedded right beside Q&amp;A chat.</p>
              </button>
              <button
                type="button"
                onClick={() => setFormMode('custom')}
                className={`rounded-xl border p-3 text-left text-xs transition ${
                  formMode === 'custom'
                    ? 'border-navy bg-navy-50 text-navy font-semibold'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <p className="font-bold">Custom Meeting Link</p>
                <p className="text-[11px] font-normal text-slate-500 mt-0.5">Paste Google Meet, Zoom, Teams, or YouTube Live URL.</p>
              </button>
            </div>
          </div>

          {formMode === 'custom' && (
            <div>
              <label className="label-text">Meeting URL</label>
              <input
                type="url"
                value={formUrl}
                onChange={(e) => setFormUrl(e.target.value)}
                placeholder="https://meet.google.com/..."
                className="input-field"
                required
              />
            </div>
          )}

          <div>
            <label className="label-text">Agenda / Description (optional)</label>
            <textarea
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              rows={2}
              placeholder="Topics covered, slides to review beforehand, etc."
              className="input-field"
            />
          </div>

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setModalOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" disabled={saving} className="btn-primary">
              {saving ? 'Scheduling...' : 'Schedule Class'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
