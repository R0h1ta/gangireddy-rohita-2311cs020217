import { useEffect, useState } from 'react'
import { Award, Download, LayoutGrid, Table2 } from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type { StudentOverallReport } from '../../types'
import { Alert, LoadingSpinner, StatusBadge } from '../../components/UI'
import { BrandMark } from '../../components/BrandMark'
import { LearningProgressChart } from '../../components/LearningProgressChart'

function bandClass(band: string) {
  switch (band) {
    case 'Excellent':
    case 'Strong':
    case 'Completed':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200'
    case 'Satisfactory':
    case 'In Progress':
      return 'bg-amberbrand-light text-amber-900 border-amberbrand/50'
    case 'Needs Improvement':
    case 'Just Started':
      return 'bg-rose-50 text-rose-700 border-rose-200'
    default:
      return 'bg-slate-100 text-slate-600 border-slate-200'
  }
}

export function StudentReportPage() {
  const [report, setReport] = useState<StudentOverallReport | null>(null)
  const [viewMode, setViewMode] = useState<'table' | 'card'>('table')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    apiFetch<StudentOverallReport>('/api/analytics/student/report')
      .then(setReport)
      .catch((e) => setError(e.message || 'Failed to load performance report'))
      .finally(() => setLoading(false))
  }, [])

  if (loading) return <LoadingSpinner label="Generating your performance report..." />
  if (error || !report) return <Alert type="error" message={error || 'Report unavailable'} />

  const initials = report.full_name
    .split(' ')
    .filter((w) => w && !/^(dr|prof|mr|mrs|ms)\.?$/i.test(w))
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || '')
    .join('')

  return (
    <div className="space-y-6">
      {/* Top Report Header */}
      <div className="card p-6 sm:p-8 space-y-6">
        <div className="flex items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <BrandMark className="h-11 w-11 rounded-2xl" />
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-amberbrand-dark">LearnLens</p>
              <h1 className="text-xl sm:text-2xl font-bold text-navy">Student Performance Report</h1>
            </div>
          </div>
          <span className={`inline-flex rounded-full border px-3 py-1 text-xs font-bold ${bandClass(report.overall_band)}`}>
            {report.overall_band}
          </span>
        </div>

        {/* Profile Identity Summary Card */}
        <div className="rounded-2xl border border-slate-200 bg-slate-50/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy-50 text-xl font-bold text-navy border border-navy/15">
              {report.avatar_url ? (
                <img src={report.avatar_url} alt={report.full_name} className="h-full w-full object-cover" />
              ) : (
                initials || 'U'
              )}
            </div>
            <div>
              <h2 className="text-lg font-bold text-navy">{report.full_name}</h2>
              <p className="text-xs text-slate-500">{report.email}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  {report.total_courses} Enrolled Course(s)
                </span>
                <span className="rounded-full bg-navy-50 border border-navy/15 px-2.5 py-0.5 text-[11px] font-semibold text-navy">
                  CodeSpaces Solved: {report.coding_solved_count}/{report.coding_total_count}
                </span>
              </div>
            </div>
          </div>
          <div className="text-xs text-slate-500 sm:text-right">
            <p>Member since: <strong className="text-navy">{new Date(report.member_since).toLocaleDateString()}</strong></p>
            <p className="mt-1">Active Study Alerts: <strong className="text-navy">{report.active_recommendations_count}</strong></p>
          </div>
        </div>

        {/* Action Toolbar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <button onClick={() => window.print()} className="btn-primary">
            <Download className="h-4 w-4" /> Download PDF Report
          </button>
          <button
            onClick={() => setViewMode((v) => (v === 'table' ? 'card' : 'table'))}
            className="btn-secondary text-xs"
          >
            {viewMode === 'table' ? <><LayoutGrid className="h-3.5 w-3.5" /> Switch to Card View</> : <><Table2 className="h-3.5 w-3.5" /> Switch to Table View</>}
          </button>
        </div>
      </div>

      {/* Section 1: Test Overview */}
      <section className="card p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-bold text-navy flex items-center gap-2 border-l-4 border-navy pl-3">
          Test Overview
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border border-slate-200 rounded-xl overflow-hidden">
            <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-4 py-3 border-b border-slate-200">Category</th>
                <th className="px-4 py-3 border-b border-slate-200">Tests Assigned</th>
                <th className="px-4 py-3 border-b border-slate-200">Tests Completed</th>
                <th className="px-4 py-3 border-b border-slate-200">Questions Attempted</th>
                <th className="px-4 py-3 border-b border-slate-200">Average Score</th>
                <th className="px-4 py-3 border-b border-slate-200">Pass Rate</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-white">
                <td className="px-4 py-3 font-semibold text-navy">Assessments</td>
                <td className="px-4 py-3">{report.tests_assigned}</td>
                <td className="px-4 py-3">{report.tests_completed}</td>
                <td className="px-4 py-3">{report.questions_attempted}</td>
                <td className="px-4 py-3 font-semibold text-navy">{report.average_score_pct !== null ? `${report.average_score_pct}%` : '—'}</td>
                <td className="px-4 py-3">{report.pass_rate_pct !== null ? `${report.pass_rate_pct}%` : '—'}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-slate-500">Overall assessment performance across all enrolled courses (released results).</p>
      </section>

      {/* Learning Progress Trend Chart */}
      <LearningProgressChart assessments={report.assessments} />

      {/* Section 2: Overall Course Learning Progress */}
      <section className="card p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-bold text-navy flex items-center gap-2 border-l-4 border-navy pl-3">
          Overall Course Learning Progress
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border border-slate-200">
            <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
              <tr>
                <th className="px-4 py-3 border-b border-slate-200">Total Courses</th>
                <th className="px-4 py-3 border-b border-slate-200">Materials Available</th>
                <th className="px-4 py-3 border-b border-slate-200">Course Status</th>
                <th className="px-4 py-3 border-b border-slate-200">Overall Progress</th>
                <th className="px-4 py-3 border-b border-slate-200">Band</th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-white">
                <td className="px-4 py-3 font-semibold text-navy">{report.total_courses}</td>
                <td className="px-4 py-3">{report.total_materials}</td>
                <td className="px-4 py-3">{report.courses_completed} completed</td>
                <td className="px-4 py-3 font-semibold text-navy">{report.overall_progress_pct}%</td>
                <td className="px-4 py-3">
                  <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${bandClass(report.overall_band)}`}>
                    {report.overall_band}
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      {/* Section 3: Course Progress */}
      <section className="card p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-bold text-navy flex items-center gap-2 border-l-4 border-navy pl-3">
          Course Progress
        </h2>
        {viewMode === 'table' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-slate-200">
              <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3 border-b border-slate-200">Course Name</th>
                  <th className="px-4 py-3 border-b border-slate-200">Materials</th>
                  <th className="px-4 py-3 border-b border-slate-200">Completed</th>
                  <th className="px-4 py-3 border-b border-slate-200">Progress</th>
                  <th className="px-4 py-3 border-b border-slate-200">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.courses.map((c) => (
                  <tr key={c.course_id} className="bg-white">
                    <td className="px-4 py-3 font-semibold text-navy">
                      {c.course_code} — {c.course_title}
                    </td>
                    <td className="px-4 py-3">{c.materials_count}</td>
                    <td className="px-4 py-3">{c.assessments_completed}/{c.assessments_total}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <div className="h-2 w-24 rounded-full bg-slate-200 overflow-hidden">
                          <div className="h-full rounded-full bg-navy" style={{ width: `${c.progress_pct}%` }} />
                        </div>
                        <span className="text-xs font-medium text-slate-600">{c.progress_pct}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${bandClass(c.status)}`}>
                        {c.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {report.courses.map((c) => (
              <div key={c.course_id} className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-md bg-navy px-2 py-0.5 text-[11px] font-bold text-white">{c.course_code}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${bandClass(c.status)}`}>{c.status}</span>
                </div>
                <p className="font-semibold text-navy text-sm">{c.course_title}</p>
                <div className="flex items-center gap-2">
                  <div className="h-2 flex-1 rounded-full bg-slate-200 overflow-hidden">
                    <div className="h-full rounded-full bg-amberbrand" style={{ width: `${c.progress_pct}%` }} />
                  </div>
                  <span className="text-xs font-bold text-navy">{c.progress_pct}%</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Section 4: Assessment Report */}
      <section className="card p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-bold text-navy flex items-center gap-2 border-l-4 border-navy pl-3">
          Assessment Report
        </h2>
        {report.assessments.length === 0 ? (
          <p className="text-sm text-slate-500 py-6 text-center">No published assessments yet.</p>
        ) : viewMode === 'table' ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-slate-200">
              <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-3 border-b border-slate-200">Assessment Name</th>
                  <th className="px-4 py-3 border-b border-slate-200">Completion Date</th>
                  <th className="px-4 py-3 border-b border-slate-200">Status</th>
                  <th className="px-4 py-3 border-b border-slate-200">Max Marks</th>
                  <th className="px-4 py-3 border-b border-slate-200">Obtained</th>
                  <th className="px-4 py-3 border-b border-slate-200">Score (%)</th>
                  <th className="px-4 py-3 border-b border-slate-200">Performance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {report.assessments.map((a) => (
                  <tr key={a.assessment_id} className="bg-white">
                    <td className="px-4 py-3">
                      <p className="font-semibold text-navy">{a.assessment_title}</p>
                      <p className="text-xs text-slate-500">{a.course_code}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {a.completed_at ? new Date(a.completed_at).toLocaleDateString() : 'N/A'}
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={a.status} /></td>
                    <td className="px-4 py-3">{a.max_marks}</td>
                    <td className="px-4 py-3">{a.marks_obtained !== null ? a.marks_obtained : 'N/A'}</td>
                    <td className="px-4 py-3 font-semibold text-navy">{a.score_pct !== null ? `${a.score_pct}%` : '—'}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-[11px] font-semibold whitespace-nowrap ${bandClass(a.performance_band)}`}>
                        {a.performance_band}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {report.assessments.map((a) => (
              <div key={a.assessment_id} className="rounded-xl border border-slate-200 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-navy">{a.course_code}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${bandClass(a.performance_band)}`}>
                    {a.performance_band}
                  </span>
                </div>
                <p className="font-semibold text-navy text-sm">{a.assessment_title}</p>
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <StatusBadge status={a.status} />
                  <span className="font-bold text-navy">{a.score_pct !== null ? `${a.marks_obtained}/${a.max_marks} (${a.score_pct}%)` : '—'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <p className="text-center text-[11px] text-slate-400 pb-4 flex items-center justify-center gap-1">
        <Award className="h-3.5 w-3.5" /> Generated live from LearnLens academic records.
      </p>
    </div>
  )
}
