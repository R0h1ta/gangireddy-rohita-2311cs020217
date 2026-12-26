import { useEffect, useState } from 'react'
import { Download, FileSpreadsheet, Search } from 'lucide-react'
import { apiFetch, downloadWithAuth } from '../../lib/api'
import type { Course } from '../../types'
import { Alert, Breadcrumb } from '../../components/UI'

export function ReportsPage() {
  const [courses, setCourses] = useState<Course[]>([])
  const [courseId, setCourseId] = useState('')
  const [search, setSearch] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    apiFetch<Course[]>('/api/courses')
      .then(setCourses)
      .catch((e) => setError(e.message))
  }, [])

  const exportAttempts = async () => {
    setError('')
    try {
      const qs = new URLSearchParams()
      if (courseId) qs.set('course_id', courseId)
      if (search.trim()) qs.set('search', search.trim())
      await downloadWithAuth(`/api/reports/attempts.csv?${qs}`, 'learnlens-performance-report.csv')
    } catch (e: any) {
      setError(e.message)
    }
  }

  const exportTopics = async () => {
    setError('')
    try {
      const qs = new URLSearchParams()
      if (courseId) qs.set('course_id', courseId)
      await downloadWithAuth(`/api/reports/topics.csv?${qs}`, 'learnlens-topic-analysis.csv')
    } catch (e: any) {
      setError(e.message)
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Breadcrumb items={[{ label: 'Overview', to: '/' }, { label: 'Reports (CSV)' }]} />
        <h1 className="text-2xl font-bold text-navy">Reports & CSV Exports</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Download real-time performance reports and topic-wise analytics.
        </p>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      <div className="card p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="label-text">Filter by Course</label>
          <select value={courseId} onChange={(e) => setCourseId(e.target.value)} className="input-field">
            <option value="">All Accessible Courses</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title}</option>)}
          </select>
        </div>
        <div>
          <label className="label-text">Search Student / Assessment (Attempts CSV)</label>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter by name, email, or quiz..." className="input-field pl-9" />
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="card p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-navy-50 p-3 text-navy">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-navy">Student Performance Report (CSV)</h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Includes attempt ID, course, assessment, student name/email, status, raw score, percentage, pass/fail, start and submit timestamps.
              </p>
            </div>
          </div>
          <button onClick={exportAttempts} className="btn-primary self-start">
            <Download className="h-4 w-4" /> Download Attempts CSV
          </button>
        </div>

        <div className="card p-6 flex flex-col justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-amberbrand-light p-3 text-amber-800">
              <FileSpreadsheet className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-navy">Topic-Wise Analysis Report (CSV)</h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Aggregated accuracy per topic across graded attempts, automatically flagging topics below the 50% mastery threshold.
              </p>
            </div>
          </div>
          <button onClick={exportTopics} className="btn-amber self-start">
            <Download className="h-4 w-4" /> Download Topics CSV
          </button>
        </div>
      </div>
    </div>
  )
}
