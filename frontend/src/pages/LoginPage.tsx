import React, { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { wakeBackend } from '../lib/api'
import { Alert } from '../components/UI'
import { BrandMark } from '../components/BrandMark'

const DEMO_ACCOUNTS = [
  { role: 'Student', name: 'Aanya Kulkarni', email: 'student@learnlens.demo', pass: 'StudyPass123!' },
  { role: 'Instructor', name: 'Aditi Menon', email: 'instructor@learnlens.demo', pass: 'TeachPass123!' },
  { role: 'Admin', name: 'Elena Brooks', email: 'admin@learnlens.demo', pass: 'AdminPass123!' },
]

export function LoginPage() {
  const { login } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPass, setShowPass] = useState(false)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [slowLogin, setSlowLogin] = useState(false)

  // Silently wake a sleeping backend the moment the sign-in screen opens
  useEffect(() => {
    wakeBackend()
  }, [])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    setSlowLogin(false)
    const slowTimer = window.setTimeout(() => setSlowLogin(true), 4000)
    try {
      const user = await login(email.trim(), password)
      if (user.role === 'admin') navigate('/admin')
      else if (user.role === 'instructor') navigate('/instructor')
      else navigate('/student')
    } catch (err: any) {
      setError(err.message || 'Sign in failed. Please check your credentials.')
    } finally {
      window.clearTimeout(slowTimer)
      setSlowLogin(false)
      setSubmitting(false)
    }
  }

  const fillDemo = (acc: (typeof DEMO_ACCOUNTS)[number]) => {
    setEmail(acc.email)
    setPassword(acc.pass)
    setError('')
  }

  return (
    <div className="min-h-screen bg-[#F4F6FB] flex items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-[960px] rounded-3xl overflow-hidden bg-white border border-slate-200/75 shadow-[0_20px_60px_rgba(31,42,92,0.08)] grid grid-cols-1 lg:grid-cols-12">
        {/* Left Backdrop Panel — Name + One-Line Sentence + Illustrated Mountains */}
        <div className="lg:col-span-6 relative bg-[#EEF1F8] min-h-[300px] sm:min-h-[360px] lg:min-h-[600px] flex flex-col justify-between overflow-hidden">
          <img
            src="/login-backdrop.jpg"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-bottom select-none pointer-events-none"
          />

          <div className="relative z-10 p-8 sm:p-10 lg:p-12 space-y-10 sm:space-y-14">
            <div className="flex items-center gap-2.5">
              <BrandMark className="h-9 w-9" variant="navy" />
              <span className="text-xl font-bold tracking-tight text-navy-dark">LearnLens</span>
            </div>

            <h1 className="text-3xl sm:text-[2.35rem] font-bold leading-[1.15] tracking-tight text-navy-dark max-w-xs">
              See learning clearly.
            </h1>
          </div>
        </div>

        {/* Right Sign-In Panel */}
        <div className="lg:col-span-6 p-7 sm:p-10 lg:p-12 flex flex-col justify-center bg-white">
          <div className="w-full max-w-[360px] mx-auto">
            <h2 className="text-2xl sm:text-[1.75rem] font-bold text-navy-dark tracking-tight">
              Welcome back
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">
              Sign in to your learning workspace.
            </p>

            {error && (
              <div className="mt-4">
                <Alert type="error" message={error} onDismiss={() => setError('')} />
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-navy-dark mb-1.5" htmlFor="email">
                  Email address
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-800 placeholder-slate-400 transition focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
                  autoComplete="email"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-navy-dark mb-1.5" htmlFor="password">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 pr-10 text-sm text-slate-800 placeholder-slate-400 transition focus:border-navy focus:outline-none focus:ring-2 focus:ring-navy/15"
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-navy px-4 py-3 text-sm font-semibold text-white transition hover:bg-navy-light focus:outline-none focus:ring-2 focus:ring-navy/25 disabled:opacity-60 mt-1"
              >
                {submitting ? (slowLogin ? 'Waking up server...' : 'Signing in...') : (
                  <>Sign in <ArrowRight className="h-4 w-4" /></>
                )}
              </button>

              {submitting && slowLogin && (
                <p className="text-xs text-slate-500 text-center leading-relaxed bg-amberbrand-light/50 border border-amberbrand/40 rounded-xl px-3 py-2">
                  The server is starting up after inactivity. This first sign-in can take up to a minute — thank you for waiting.
                </p>
              )}
            </form>

            {/* Always-visible evaluator test accounts list */}
            <div className="mt-7 pt-5 border-t border-slate-200/80">
              <p className="text-xs font-medium text-slate-500">Evaluator test accounts</p>
              <div className="mt-3 divide-y divide-slate-200/70 rounded-lg border border-slate-200 bg-white overflow-hidden">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.role}
                    type="button"
                    onClick={() => fillDemo(acc)}
                    className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs transition hover:bg-slate-50"
                  >
                    <div>
                      <span className="font-semibold text-navy">{acc.role}</span>
                      <span className="ml-2 text-slate-500">{acc.name}</span>
                    </div>
                    <span className="text-[11px] font-medium text-navy/70">Use</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
