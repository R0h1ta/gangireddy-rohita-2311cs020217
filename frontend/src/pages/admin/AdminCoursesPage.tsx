import React, { useEffect, useState } from 'react'
import { Plus, Trash2, UserMinus, UserPlus, Users } from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type { Course, Enrollment, User } from '../../types'
import { Alert, Breadcrumb, LoadingSpinner, Modal } from '../../components/UI'

export function AdminCoursesPage() {
  const [courses, setCourses] = useState<Course[]>([])
  const [instructors, setInstructors] = useState<User[]>([])
  const [students, setStudents] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [form, setForm] = useState({
    code: '',
    title: '',
    description: '',
    department: 'Computer Science',
    instructor_id: '',
  })

  // Enrollment modal
  const [enrollCourse, setEnrollCourse] = useState<Course | null>(null)
  const [enrollments, setEnrollments] = useState<Enrollment[]>([])
  const [addStudentId, setAddStudentId] = useState('')

  const loadAll = async () => {
    try {
      const [cList, iList, sList] = await Promise.all([
        apiFetch<Course[]>('/api/courses'),
        apiFetch<User[]>('/api/admin/users?role=instructor'),
        apiFetch<User[]>('/api/admin/users?role=student'),
      ])
      setCourses(cList)
      setInstructors(iList)
      setStudents(sList)
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const openEnrollModal = async (course: Course) => {
    setEnrollCourse(course)
    setError('')
    try {
      const rows = await apiFetch<Enrollment[]>(`/api/courses/${course.id}/enrollments`)
      setEnrollments(rows)
      const enrolledIds = new Set(rows.map((r) => r.student_id))
      const firstAvailable = students.find((s) => !enrolledIds.has(s.id))
      setAddStudentId(firstAvailable ? String(firstAvailable.id) : '')
    } catch (e: any) {
      setError(e.message)
    }
  }

  const handleCreateCourse = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    try {
      await apiFetch('/api/courses', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          instructor_id: form.instructor_id ? Number(form.instructor_id) : null,
        }),
      })
      setCreateOpen(false)
      setForm({ code: '', title: '', description: '', department: 'Computer Science', instructor_id: '' })
      setSuccess('Course created successfully.')
      await loadAll()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const handleEnroll = async () => {
    if (!enrollCourse || !addStudentId) return
    try {
      await apiFetch(`/api/courses/${enrollCourse.id}/enrollments`, {
        method: 'POST',
        body: JSON.stringify({ student_id: Number(addStudentId) }),
      })
      await openEnrollModal(enrollCourse)
      await loadAll()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const handleUnenroll = async (studentId: number) => {
    if (!enrollCourse) return
    try {
      await apiFetch(`/api/courses/${enrollCourse.id}/enrollments/${studentId}`, { method: 'DELETE' })
      await openEnrollModal(enrollCourse)
      await loadAll()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const handleDeleteCourse = async (c: Course) => {
    if (!confirm(`Delete course ${c.code} and all its materials/assessments?`)) return
    try {
      await apiFetch(`/api/courses/${c.id}`, { method: 'DELETE' })
      setCourses((prev) => prev.filter((x) => x.id !== c.id))
    } catch (e: any) {
      setError(e.message)
    }
  }

  if (loading) return <LoadingSpinner label="Loading courses..." />

  const enrolledIds = new Set(enrollments.map((e) => e.student_id))
  const unenrolledStudents = students.filter((s) => !enrolledIds.has(s.id))

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Admin', to: '/admin' }, { label: 'Courses & Enrolment' }]} />
          <h1 className="text-2xl font-bold text-navy">Courses & Enrolment</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Create courses, assign instructors, and manage student enrolments (strictly enforced in backend).
          </p>
        </div>
        <button onClick={() => setCreateOpen(true)} className="btn-primary self-start sm:self-auto">
          <Plus className="h-4 w-4" /> Create Course
        </button>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}
      {success && <Alert type="success" message={success} onDismiss={() => setSuccess('')} />}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {courses.map((c) => (
          <div key={c.id} className="card p-5 flex flex-col justify-between gap-4">
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="rounded-lg bg-navy px-2.5 py-0.5 text-xs font-semibold text-white">
                  {c.code}
                </span>
                <span className="text-xs text-slate-500">{c.department}</span>
              </div>
              <h2 className="text-lg font-semibold text-navy">{c.title}</h2>
              <p className="text-xs text-slate-500 mt-1 line-clamp-2">{c.description}</p>
              <p className="text-xs text-slate-600 mt-3">
                Instructor: <span className="font-semibold text-navy">{c.instructor_name || 'Unassigned'}</span>
              </p>
              <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-600">
                <span className="rounded-md bg-slate-100 px-2 py-0.5">{c.enrolled_count} students</span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5">{c.material_count} materials</span>
                <span className="rounded-md bg-slate-100 px-2 py-0.5">{c.assessment_count} tests</span>
              </div>
            </div>
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
              <button onClick={() => openEnrollModal(c)} className="btn-amber py-1.5 px-3 text-xs">
                <Users className="h-3.5 w-3.5" /> Manage Enrolment
              </button>
              <button onClick={() => handleDeleteCourse(c)} className="btn-danger py-1.5 px-2.5 text-xs" title="Delete course">
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Create Course Modal */}
      <Modal open={createOpen} title="Create Course" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreateCourse} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Course Code</label>
              <input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="e.g., CS401" className="input-field" required />
            </div>
            <div>
              <label className="label-text">Department</label>
              <input value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} className="input-field" required />
            </div>
          </div>
          <div>
            <label className="label-text">Course Title</label>
            <input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g., Operating Systems" className="input-field" required />
          </div>
          <div>
            <label className="label-text">Description</label>
            <textarea rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="input-field" />
          </div>
          <div>
            <label className="label-text">Assign Instructor</label>
            <select value={form.instructor_id} onChange={(e) => setForm({ ...form, instructor_id: e.target.value })} className="input-field">
              <option value="">Unassigned</option>
              {instructors.map((i) => <option key={i.id} value={i.id}>{i.full_name} ({i.email})</option>)}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create Course</button>
          </div>
        </form>
      </Modal>

      {/* Enrollments Modal */}
      <Modal
        open={!!enrollCourse}
        title={enrollCourse ? `Enrolments — ${enrollCourse.code}` : 'Enrolments'}
        onClose={() => setEnrollCourse(null)}
      >
        <div className="space-y-4">
          <div className="flex gap-2">
            <select value={addStudentId} onChange={(e) => setAddStudentId(e.target.value)} className="input-field flex-1">
              <option value="">Select student to enroll...</option>
              {unenrolledStudents.map((s) => (
                <option key={s.id} value={s.id}>{s.full_name} ({s.email})</option>
              ))}
            </select>
            <button onClick={handleEnroll} disabled={!addStudentId} className="btn-primary shrink-0">
              <UserPlus className="h-4 w-4" /> Enroll
            </button>
          </div>

          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 max-h-72 overflow-y-auto">
            {enrollments.length === 0 ? (
              <p className="p-6 text-center text-sm text-slate-500">No students enrolled yet.</p>
            ) : (
              enrollments.map((en) => (
                <div key={en.id} className="flex items-center justify-between px-4 py-3 text-sm">
                  <div>
                    <p className="font-medium text-navy">{en.student_name}</p>
                    <p className="text-xs text-slate-500">{en.student_email}</p>
                  </div>
                  <button onClick={() => handleUnenroll(en.student_id)} className="btn-danger py-1 px-2.5 text-xs">
                    <UserMinus className="h-3.5 w-3.5" /> Remove
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </Modal>
    </div>
  )
}
