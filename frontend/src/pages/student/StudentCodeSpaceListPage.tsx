import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, CheckCircle2, Code2, Search } from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type { CodingProblemSummary } from '../../types'
import { Alert, Breadcrumb, DifficultyBadge, EmptyState, LoadingSpinner } from '../../components/UI'

export function StudentCodeSpaceListPage() {
  const [problems, setProblems] = useState<CodingProblemSummary[]>([])
  const [search, setSearch] = useState('')
  const [difficulty, setDifficulty] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const load = async () => {
      try {
        const qs = new URLSearchParams()
        if (search.trim()) qs.set('search', search.trim())
        if (difficulty) qs.set('difficulty', difficulty)
        setProblems(await apiFetch<CodingProblemSummary[]>(`/api/codespace/problems?${qs}`))
      } catch (err: any) {
        setError(err.message || 'Failed to load coding challenges')
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [search, difficulty])

  if (loading) return <LoadingSpinner label="Loading CodeSpaces challenges..." />

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Dashboard', to: '/student' }, { label: 'CodeSpaces' }]} />
          <h1 className="text-2xl font-bold text-navy flex items-center gap-2">
            <Code2 className="h-6 w-6 text-amberbrand-dark" /> LearnLens CodeSpaces
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Write Python solutions in the browser editor and run them against real sample and hidden test cases.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search title or topic..."
              className="input-field pl-9 py-2 sm:w-56"
            />
          </div>
          <select value={difficulty} onChange={(e) => setDifficulty(e.target.value)} className="input-field py-2 sm:w-36">
            <option value="">All Levels</option>
            <option value="easy">Easy</option>
            <option value="medium">Medium</option>
            <option value="hard">Hard</option>
          </select>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      {problems.length === 0 ? (
        <EmptyState
          icon={<Code2 className="h-6 w-6" />}
          title="No coding problems available yet"
          description="Approved Python challenges from your enrolled courses will appear here."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {problems.map((p) => (
            <div key={p.id} className="card p-5 flex flex-col justify-between gap-4 hover:border-navy/30 transition">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className="rounded-lg bg-navy px-2.5 py-0.5 text-xs font-semibold text-white">
                      {p.course_code}
                    </span>
                    <DifficultyBadge level={p.difficulty} />
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      Python
                    </span>
                  </div>
                  {p.solved && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Solved
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-semibold text-navy">{p.title}</h2>
                <p className="text-xs text-slate-500 mt-1">
                  Topic: <span className="font-medium text-slate-700">{p.topic}</span> · {p.visible_test_count} sample + {p.hidden_test_count} hidden tests
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                <div className="text-xs text-slate-500">
                  {p.best_score_pct !== null ? (
                    <>Best: <span className={`font-semibold ${p.best_score_pct >= 100 ? 'text-emerald-700' : p.best_score_pct >= 50 ? 'text-navy' : 'text-rose-600'}`}>{p.best_score_pct}%</span> · {p.submissions_count} run(s)</>
                  ) : (
                    'Not attempted yet'
                  )}
                </div>
                <Link to={`/student/codespace/${p.id}`} className="btn-primary py-2 text-xs">
                  Open Editor <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
