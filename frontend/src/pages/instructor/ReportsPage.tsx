import { useEffect, useMemo, useState } from 'react'
import { Download, Search } from 'lucide-react'
import { apiFetch, downloadWithAuth } from '../../lib/api'
import type { Course, TopicStat } from '../../types'
import { Alert, Breadcrumb, LoadingSpinner } from '../../components/UI'
import { TopicPerformanceChart } from '../../components/TopicPerformanceChart'

interface StudentMatrixRow {
  student_id: number
  student_name: string
  student_email: string
  tests_taken: number
  average_score_pct: number | null
  topic_scores: Record<string, number | null>
  has_weak_topic: boolean
}

interface CourseReportMatrix {
  course_id: number
  course_code: string
  course_title: string
  topics: string[]
  topic_stats: TopicStat[]
  students: StudentMatrixRow[]
}

function pctTextClass(pct: number): string {
  if (pct < 50) return 'text-rose-700 font-bold'
  if (pct < 70) return 'text-amber-700 font-semibold'
  return 'text-emerald-700 font-semibold'
}

export function ReportsPage() {
  const [courses, setCourses] = useState<Course[]>([])
  const [courseId, setCourseId] = useState('')
  const [search, setSearch] = useState('')
  const [onlyWeak, setOnlyWeak] = useState(false)
  const [matrix, setMatrix] = useState<CourseReportMatrix | null>(null)
  const [loadingCourses, setLoadingCourses] = useState(true)
  const [loadingMatrix, setLoadingMatrix] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    apiFetch<Course[]>('/api/courses')
      .then((list) => {
        setCourses(list)
        if (list.length > 0) setCourseId(String(list[0].id))
      })
      .catch((e: any) => setError(e.message || 'Failed to load courses'))
      .finally(() => setLoadingCourses(false))
  }, [])

  useEffect(() => {
    if (!courseId) {
      setMatrix(null)
      return
    }
    setLoadingMatrix(true)
    setError('')
    apiFetch<CourseReportMatrix>(`/api/reports/course-matrix?course_id=${courseId}`)
      .then(setMatrix)
      .catch((e: any) => setError(e.message || 'Failed to load course report'))
      .finally(() => setLoadingMatrix(false))
  }, [courseId])

  const filteredStudents = useMemo(() => {
    if (!matrix) return []
    const q = search.trim().toLowerCase()
    return matrix.students.filter((s) => {
      if (onlyWeak && !s.has_weak_topic) return false
      if (q && !s.student_name.toLowerCase().includes(q) && !s.student_email.toLowerCase().includes(q)) {
        return false
      }
      return true
    })
  }, [matrix, search, onlyWeak])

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

  if (loadingCourses) return <LoadingSpinner label="Loading reports..." />

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Overview', to: '/' }, { label: 'Reports' }]} />
          <h1 className="text-2xl font-bold text-navy">Reports</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Topic-wise and student-wise performance for a course.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button onClick={exportTopics} className="btn-secondary py-2 px-3.5 text-xs">
            <Download className="h-3.5 w-3.5" /> Topics CSV
          </button>
          <button onClick={exportAttempts} className="btn-secondary py-2 px-3.5 text-xs">
            <Download className="h-3.5 w-3.5" /> Download report (CSV)
          </button>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      {/* Filter Bar */}
      <div className="card p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <select
          value={courseId}
          onChange={(e) => setCourseId(e.target.value)}
          className="input-field lg:w-72 py-2 text-sm"
        >
          {courses.length === 0 && <option value="">No courses available</option>}
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.code} · {c.title}
            </option>
          ))}
        </select>

        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search students"
            className="input-field pl-9 py-2 text-sm"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-700 cursor-pointer select-none whitespace-nowrap px-1">
          <input
            type="checkbox"
            checked={onlyWeak}
            onChange={(e) => setOnlyWeak(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-navy focus:ring-navy"
          />
          Only students with a topic below 50%
        </label>
      </div>

      {loadingMatrix ? (
        <LoadingSpinner label="Calculating course analytics..." />
      ) : !matrix ? (
        <div className="card p-10 text-center text-sm text-slate-500">
          Select a course to view topic-wise analytics and student performance.
        </div>
      ) : (
        <>
          {/* Whole-Class Topic-wise Bar Chart */}
          <TopicPerformanceChart
            topics={matrix.topic_stats}
            title="Topic-wise performance (whole class)"
            subtitle="Share of questions answered correctly in submitted assessments. Dashed line = 50%"
            detailsTo=""
          />

          {/* Student Performance by Topic Heatmap Table */}
          <div className="card overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100">
              <h2 className="text-base font-bold text-navy">Student performance by topic</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Red cells are below 50%: these students receive learning recommendations for that topic.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50/80 border-b border-slate-100 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5 min-w-[200px]">Student</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">Tests Taken</th>
                    <th className="px-4 py-3.5 text-center whitespace-nowrap">Average</th>
                    {matrix.topics.map((topic) => (
                      <th key={topic} className="px-4 py-3.5 text-center whitespace-nowrap">
                        {topic}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredStudents.length === 0 ? (
                    <tr>
                      <td
                        colSpan={3 + matrix.topics.length}
                        className="px-5 py-10 text-center text-sm text-slate-500"
                      >
                        {matrix.students.length === 0
                          ? 'No students enrolled in this course yet.'
                          : onlyWeak
                          ? 'No students currently have a topic below 50%.'
                          : 'No students match your search.'}
                      </td>
                    </tr>
                  ) : (
                    filteredStudents.map((s) => (
                      <tr key={s.student_id} className="hover:bg-slate-50/60 transition">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-navy leading-snug">{s.student_name}</p>
                          <p className="text-xs text-slate-500 mt-0.5">{s.student_email}</p>
                        </td>
                        <td className="px-4 py-3.5 text-center font-medium text-slate-700 whitespace-nowrap">
                          {s.tests_taken}
                        </td>
                        <td className="px-4 py-3.5 text-center whitespace-nowrap">
                          {s.average_score_pct !== null ? (
                            <span className={pctTextClass(s.average_score_pct)}>
                              {s.average_score_pct}%
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        {matrix.topics.map((topic) => {
                          const val = s.topic_scores[topic]
                          const isWeak = val !== null && val !== undefined && val < 50
                          return (
                            <td
                              key={topic}
                              className={`px-4 py-3.5 text-center whitespace-nowrap ${
                                isWeak ? 'bg-rose-50' : ''
                              }`}
                            >
                              {val !== null && val !== undefined ? (
                                <span className={pctTextClass(val)}>{val}%</span>
                              ) : (
                                <span className="text-slate-400">—</span>
                              )}
                            </td>
                          )
                        })}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
