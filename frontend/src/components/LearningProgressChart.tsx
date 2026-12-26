import { useMemo } from 'react'
import { TrendingDown, TrendingUp, Minus } from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { StudentReportAssessmentRow } from '../types'

interface ChartPoint {
  label: string
  title: string
  courseCode: string
  scorePct: number
  marksText: string
  dateText: string
}

export function LearningProgressChart({
  assessments,
  title = 'Learning Improvement',
  subtitle = 'Performance trend across successive released assessments',
}: {
  assessments: StudentReportAssessmentRow[]
  title?: string
  subtitle?: string
}) {
  const points = useMemo<ChartPoint[]>(() => {
    const released = assessments
      .filter((a) => a.score_pct !== null && a.completed_at !== null)
      .sort(
        (a, b) =>
          new Date(a.completed_at!).getTime() - new Date(b.completed_at!).getTime()
      )

    return released.map((a, idx) => ({
      label: `Test ${idx + 1}`,
      title: a.assessment_title,
      courseCode: a.course_code,
      scorePct: Math.round((a.score_pct ?? 0) * 10) / 10,
      marksText:
        a.marks_obtained !== null ? `${a.marks_obtained}/${a.max_marks}` : `${a.max_marks} marks`,
      dateText: new Date(a.completed_at!).toLocaleDateString([], {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      }),
    }))
  }, [assessments])

  const delta =
    points.length >= 2
      ? Math.round((points[points.length - 1].scorePct - points[0].scorePct) * 10) / 10
      : null

  return (
    <div className="card p-5 sm:p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-navy">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>

        {delta !== null && (
          <span
            className={`inline-flex items-center gap-1 self-start rounded-full border px-2.5 py-1 text-xs font-bold shrink-0 ${
              delta > 0
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : delta < 0
                ? 'bg-rose-50 text-rose-700 border-rose-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {delta > 0 ? (
              <TrendingUp className="h-3.5 w-3.5" />
            ) : delta < 0 ? (
              <TrendingDown className="h-3.5 w-3.5" />
            ) : (
              <Minus className="h-3.5 w-3.5" />
            )}
            {delta > 0 ? `+${delta}%` : delta < 0 ? `${delta}%` : 'Steady'} overall
          </span>
        )}
      </div>

      {points.length === 0 ? (
        <div className="py-10 text-center rounded-xl bg-slate-50 border border-dashed border-slate-200">
          <TrendingUp className="h-6 w-6 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-medium text-navy">No released results yet</p>
          <p className="text-xs text-slate-500 mt-0.5">
            Your progress trend will appear automatically as soon as your instructor releases assessment results.
          </p>
        </div>
      ) : (
        <>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={points} margin={{ top: 10, right: 16, left: -12, bottom: 4 }}>
                <defs>
                  <linearGradient id="learnlensProgressFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1F2A5C" stopOpacity={0.18} />
                    <stop offset="95%" stopColor="#1F2A5C" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="#e2e8f0"
                  strokeDasharray="4 4"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine
                  y={50}
                  stroke="#F2B632"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload || payload.length === 0) return null
                    const pt = payload[0].payload as ChartPoint
                    return (
                      <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-lg text-xs space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-navy">{pt.label}</span>
                          <span className="rounded bg-navy-50 px-1.5 py-0.5 text-[10px] font-semibold text-navy">
                            {pt.courseCode}
                          </span>
                        </div>
                        <p className="font-medium text-slate-700 max-w-[200px] leading-snug">
                          {pt.title}
                        </p>
                        <p className="text-slate-500">{pt.dateText}</p>
                        <p className="font-bold text-navy pt-0.5">
                          {pt.scorePct}% <span className="font-normal text-slate-500">({pt.marksText})</span>
                        </p>
                      </div>
                    )
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="scorePct"
                  stroke="#1F2A5C"
                  strokeWidth={2.5}
                  fill="url(#learnlensProgressFill)"
                  dot={{ r: 4.5, fill: '#F2B632', stroke: '#1F2A5C', strokeWidth: 2 }}
                  activeDot={{ r: 6.5, fill: '#F2B632', stroke: '#1F2A5C', strokeWidth: 2.5 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 border-t border-slate-100 pt-2.5">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-amberbrand" />
              50% mastery threshold
            </span>
            <span>
              {points.length === 1
                ? 'Complete one more released assessment to see your trend.'
                : `Tracking ${points.length} released assessments chronologically (${points[0].scorePct}% → ${points[points.length - 1].scorePct}%)`}
            </span>
          </div>
        </>
      )}
    </div>
  )
}
