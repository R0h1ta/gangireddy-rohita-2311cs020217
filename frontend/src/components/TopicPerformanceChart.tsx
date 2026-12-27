import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { TopicStat } from '../types'

interface TopicChartRow {
  label: string
  topic: string
  courseCode: string | null
  accuracyPct: number
  correctCount: number
  questionsAnswered: number
  needsAttention: boolean
}

function getBarColor(pct: number): string {
  if (pct < 50) return '#DC2626' // Red — needs attention (<50%)
  if (pct < 70) return '#D97706' // Amber — developing (50–69%)
  return '#059669' // Emerald — strong (70%+)
}

export function TopicPerformanceChart({
  topics,
  title = 'Topic-wise performance',
  subtitle = 'From released results. Dashed line = 50%',
  detailsTo = '/student/report',
}: {
  topics: TopicStat[]
  title?: string
  subtitle?: string
  detailsTo?: string
}) {
  const rows = useMemo<TopicChartRow[]>(() => {
    return topics.map((t) => ({
      label: t.course_code ? `${t.course_code} · ${t.topic}` : t.topic,
      topic: t.topic,
      courseCode: t.course_code,
      accuracyPct: Math.round(t.accuracy_pct * 10) / 10,
      correctCount: t.correct_count,
      questionsAnswered: t.questions_answered,
      needsAttention: t.needs_attention,
    }))
  }, [topics])

  const chartHeight = Math.max(220, rows.length * 46 + 48)

  return (
    <div className="card p-5 sm:p-6 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-navy">{title}</h2>
          <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p>
        </div>
        {detailsTo && (
          <Link
            to={detailsTo}
            className="btn-secondary py-1.5 px-3 text-xs shrink-0"
          >
            Details
          </Link>
        )}
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/60 py-10 px-4 text-center">
          <p className="text-sm font-medium text-navy">No released topic scores yet</p>
          <p className="text-xs text-slate-500 mt-1">
            Complete an assessment and wait for results to be released to see your topic-wise breakdown.
          </p>
        </div>
      ) : (
        <div className="border-t border-slate-100 pt-4">
          <div style={{ width: '100%', height: chartHeight }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={rows}
                layout="vertical"
                margin={{ top: 6, right: 20, left: 10, bottom: 6 }}
                barCategoryGap="30%"
              >
                <CartesianGrid
                  stroke="#E2E8F0"
                  horizontal={false}
                  vertical={true}
                />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tickFormatter={(v) => `${v}%`}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#64748B', fontSize: 12 }}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={165}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#334155', fontSize: 12 }}
                />
                <ReferenceLine
                  x={50}
                  stroke="#94A3B8"
                  strokeDasharray="4 4"
                  strokeWidth={1.5}
                />
                <Tooltip
                  cursor={{ fill: '#F1F5F9', opacity: 0.7 }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null
                    const row = payload[0].payload as TopicChartRow
                    return (
                      <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-lg text-xs">
                        <p className="font-semibold text-navy">{row.label}</p>
                        <p className="mt-1 text-slate-700">
                          Score:{' '}
                          <span
                            className="font-bold"
                            style={{ color: getBarColor(row.accuracyPct) }}
                          >
                            {row.accuracyPct}%
                          </span>
                        </p>
                        <p className="text-slate-500 mt-0.5">
                          {row.correctCount}/{row.questionsAnswered} questions correct
                        </p>
                      </div>
                    )
                  }}
                />
                <Bar
                  dataKey="accuracyPct"
                  radius={[0, 6, 6, 0]}
                  maxBarSize={22}
                >
                  {rows.map((entry, idx) => (
                    <Cell key={`${entry.label}-${idx}`} fill={getBarColor(entry.accuracyPct)} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  )
}
