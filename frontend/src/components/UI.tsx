import React from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { AlertCircle, CheckCircle2, ChevronRight, Clock, Home, Sparkles } from 'lucide-react'

export interface BreadcrumbItem {
  label: string
  to?: string
}

export function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className="no-print flex flex-wrap items-center gap-1.5 text-xs text-slate-500 mb-2">
      <Home className="h-3.5 w-3.5 text-slate-400 shrink-0" />
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1
        return (
          <React.Fragment key={`${item.label}-${idx}`}>
            {idx > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-300 shrink-0" />}
            {item.to && !isLast ? (
              <Link to={item.to} className="hover:text-navy transition">
                {item.label}
              </Link>
            ) : (
              <span className={isLast ? 'font-semibold text-navy' : 'text-slate-500'}>{item.label}</span>
            )}
          </React.Fragment>
        )
      })}
    </nav>
  )
}

export function StatCard({
  label,
  value,
  sub,
  icon,
  accent = 'navy',
}: {
  label: string
  value: string | number
  sub?: string
  icon: React.ReactNode
  accent?: 'navy' | 'amber' | 'emerald' | 'rose'
}) {
  const accentStyles = {
    navy: {
      icon: 'bg-navy/10 text-navy ring-1 ring-navy/10',
      bar: 'from-navy to-navy-light',
    },
    amber: {
      icon: 'bg-amberbrand-light text-amber-800 ring-1 ring-amberbrand/30',
      bar: 'from-amberbrand to-amberbrand-dark',
    },
    emerald: {
      icon: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70',
      bar: 'from-emerald-500 to-teal-500',
    },
    rose: {
      icon: 'bg-rose-50 text-rose-700 ring-1 ring-rose-200/70',
      bar: 'from-rose-500 to-pink-500',
    },
  }[accent]

  return (
    <div className="card group relative overflow-hidden p-5 flex items-start justify-between gap-3 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(31,42,92,0.08)]">
      <div className={`absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${accentStyles.bar} opacity-75 group-hover:opacity-100 transition-opacity`} />
      <div className="min-w-0">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{label}</p>
        <p className="mt-1.5 text-2xl font-bold text-navy tabular-nums truncate">{value}</p>
        {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
      </div>
      <div className={`shrink-0 rounded-xl p-2.5 transition-transform duration-200 group-hover:scale-105 ${accentStyles.icon}`}>{icon}</div>
    </div>
  )
}

export function StatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    approved: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    completed: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    submitted: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    auto_submitted: 'bg-amberbrand-light text-amber-900 border-amberbrand/40',
    pending_review: 'bg-amberbrand-light text-amber-900 border-amberbrand/40',
    pending: 'bg-slate-100 text-slate-600 border-slate-200',
    in_progress: 'bg-blue-50 text-blue-700 border-blue-200',
    draft: 'bg-slate-100 text-slate-600 border-slate-200',
    closed: 'bg-slate-200 text-slate-700 border-slate-300',
    rejected: 'bg-rose-50 text-rose-700 border-rose-200',
    failed: 'bg-rose-50 text-rose-700 border-rose-200',
    skipped_unconfigured: 'bg-amberbrand-light text-amber-900 border-amberbrand/40',
    skipped_no_text: 'bg-slate-100 text-slate-600 border-slate-200',
    skipped: 'bg-slate-100 text-slate-600 border-slate-200',
  }
  const labels: Record<string, string> = {
    pending_review: 'Pending Review',
    auto_submitted: 'Auto-Submitted',
    in_progress: 'In Progress',
    skipped_unconfigured: 'AI Key Unset',
    skipped_no_text: 'No Text',
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize whitespace-nowrap ${
        styles[status] || 'bg-slate-100 text-slate-600 border-slate-200'
      }`}
    >
      {labels[status] || status.replace(/_/g, ' ')}
    </span>
  )
}

export function DifficultyBadge({ level }: { level: string }) {
  const map: Record<string, string> = {
    easy: 'bg-emerald-50 text-emerald-700',
    medium: 'bg-amberbrand-light text-amber-900',
    hard: 'bg-rose-50 text-rose-700',
  }
  return (
    <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${map[level] || 'bg-slate-100 text-slate-600'}`}>
      {level}
    </span>
  )
}

export function SourceBadge({ source }: { source: string }) {
  if (source === 'ai') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-navy-50 px-2 py-0.5 text-[11px] font-medium text-navy">
        <Sparkles className="h-3 w-3 text-amberbrand-dark" /> AI Generated
      </span>
    )
  }
  return (
    <span className="inline-flex rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
      Manual
    </span>
  )
}

export function Alert({
  type = 'error',
  message,
  onDismiss,
}: {
  type?: 'error' | 'success' | 'info'
  message: string
  onDismiss?: () => void
}) {
  const cfg = {
    error: { cls: 'bg-rose-50 border-rose-300 text-rose-800 shadow-2xl', icon: <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" /> },
    success: { cls: 'bg-emerald-50 border-emerald-200 text-emerald-800', icon: <CheckCircle2 className="h-4 w-4 shrink-0" /> },
    info: { cls: 'bg-amberbrand-light border-amberbrand/50 text-navy', icon: <Clock className="h-4 w-4 shrink-0" /> },
  }[type]

  const banner = (
    <div
      role={type === 'error' ? 'alert' : 'status'}
      className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${cfg.cls}`}
    >
      <div className="flex items-start gap-2.5">
        <span className="mt-0.5">{cfg.icon}</span>
        <span className="font-medium">{message}</span>
      </div>
      {onDismiss && (
        <button onClick={onDismiss} className="text-xs font-semibold opacity-75 hover:opacity-100 shrink-0">
          Dismiss
        </button>
      )}
    </div>
  )

  // Float error alerts above ALL modals & backdrops so they are never hidden or blurred behind a popup
  if (type === 'error' && typeof document !== 'undefined') {
    return createPortal(
      <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[100] w-[calc(100%-2rem)] max-w-lg animate-fade-up">
        {banner}
      </div>,
      document.body
    )
  }

  return banner
}

export function LoadingSpinner({ label = 'Loading...' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-slate-500">
      <div className="h-8 w-8 animate-spin rounded-full border-4 border-navy/15 border-t-navy" />
      <p className="mt-3 text-sm">{label}</p>
    </div>
  )
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode
  title: string
  description: string
  action?: React.ReactNode
}) {
  return (
    <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
      <div className="rounded-2xl bg-navy-50 p-3 text-navy">{icon}</div>
      <h3 className="mt-4 text-base font-semibold text-navy">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-slate-500">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean
  title: string
  onClose: () => void
  children: React.ReactNode
  maxWidth?: string
}) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
      <div className={`card w-full ${maxWidth} max-h-[90vh] overflow-y-auto p-6 shadow-xl`}>
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-4">
          <h3 className="text-lg font-semibold text-navy">{title}</h3>
          <button
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
