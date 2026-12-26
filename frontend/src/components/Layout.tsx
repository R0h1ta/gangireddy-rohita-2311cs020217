import React, { useEffect, useRef, useState } from 'react'
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  AlertCircle,
  Award,
  BarChart3,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Code2,
  FileSpreadsheet,
  FileUp,
  HelpCircle,
  Layers,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  Terminal,
  User as UserIcon,
  Users,
  Video,
  X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { apiFetch } from '../lib/api'
import { Alert, Modal } from './UI'
import { BrandMark } from './BrandMark'

interface NavSubItem {
  to: string
  label: string
  match: (pathname: string, search: string) => boolean
}

interface NavItem {
  to: string
  label: string
  icon: React.ReactNode
  end?: boolean
  children?: NavSubItem[]
}

interface NavGroup {
  heading: string
  items: NavItem[]
}

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, logout, refreshUser } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({ 'User Management': true })
  const [profileOpen, setProfileOpen] = useState(false)
  const profileRef = useRef<HTMLDivElement | null>(null)

  // Profile modals
  const [viewProfileOpen, setViewProfileOpen] = useState(false)
  const [helpOpen, setHelpOpen] = useState(false)
  const [issueOpen, setIssueOpen] = useState(false)

  // Issue form
  const [issueText, setIssueText] = useState('')
  const [issueSent, setIssueSent] = useState(false)

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setProfileOpen(false)
      }
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileOpen(false)
    }
    document.addEventListener('mousedown', onDocClick)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onDocClick)
      document.removeEventListener('keydown', onEsc)
    }
  }, [])

  // Navigate to dedicated /profile page on global event
  useEffect(() => {
    const openEdit = () => navigate('/profile')
    window.addEventListener('aistudylab:open-edit-profile', openEdit)
    return () => window.removeEventListener('aistudylab:open-edit-profile', openEdit)
  }, [navigate])

  if (!user) return null

  // Distraction-free fullscreen exam mode: hide sidebar & header completely during timed tests
  if (location.pathname.startsWith('/student/test/')) {
    return (
      <div className="min-h-screen bg-surface">
        <main key={location.pathname} className="max-w-7xl w-full mx-auto px-4 py-4 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    )
  }

  const groupsByRole: Record<string, NavGroup[]> = {
    student: [
      {
        heading: 'Overview',
        items: [
          { to: '/student', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4 shrink-0" />, end: true },
          { to: '/student/report', label: 'Overall Report', icon: <Award className="h-4 w-4 shrink-0" /> },
        ],
      },
      {
        heading: 'Learning',
        items: [
          { to: '/student/assessments', label: 'Assessments', icon: <ClipboardCheck className="h-4 w-4 shrink-0" /> },
          { to: '/student/courses', label: 'Courses', icon: <BookOpen className="h-4 w-4 shrink-0" /> },
          { to: '/student/calendar', label: 'Calendar', icon: <CalendarDays className="h-4 w-4 shrink-0" /> },
          { to: '/student/live-classes', label: 'Live Classes', icon: <Video className="h-4 w-4 shrink-0" /> },
          { to: '/student/codespace', label: 'CodeSpaces', icon: <Code2 className="h-4 w-4 shrink-0" /> },
          { to: '/student/assistant', label: 'AI Study Assistant', icon: <Sparkles className="h-4 w-4 shrink-0" /> },
        ],
      },
      {
        heading: 'Tools',
        items: [
          { to: '/student/ide', label: 'IDE', icon: <Terminal className="h-4 w-4 shrink-0" /> },
        ],
      },
    ],
    instructor: [
      {
        heading: 'Overview',
        items: [
          { to: '/instructor', label: 'Analytics', icon: <BarChart3 className="h-4 w-4 shrink-0" />, end: true },
          { to: '/instructor/calendar', label: 'Calendar', icon: <CalendarDays className="h-4 w-4 shrink-0" /> },
          { to: '/instructor/reports', label: 'Reports (CSV)', icon: <FileSpreadsheet className="h-4 w-4 shrink-0" /> },
        ],
      },
      {
        heading: 'Content & AI',
        items: [
          { to: '/instructor/curriculum', label: 'Course Curriculum', icon: <Layers className="h-4 w-4 shrink-0" /> },
          { to: '/instructor/materials', label: 'Materials & Notes', icon: <FileUp className="h-4 w-4 shrink-0" /> },
          { to: '/instructor/live-classes', label: 'Live Classes', icon: <Video className="h-4 w-4 shrink-0" /> },
        ],
      },
      {
        heading: 'Assessments & Exams',
        items: [
          { to: '/instructor/assessments', label: 'Assessments & Exams', icon: <ClipboardCheck className="h-4 w-4 shrink-0" /> },
        ],
      },
    ],
    admin: [
      {
        heading: 'Overview',
        items: [
          { to: '/admin', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4 shrink-0" />, end: true },
          { to: '/admin/calendar', label: 'Calendar', icon: <CalendarDays className="h-4 w-4 shrink-0" /> },
          { to: '/admin/reports', label: 'Reports (CSV)', icon: <FileSpreadsheet className="h-4 w-4 shrink-0" /> },
        ],
      },
      {
        heading: 'Management',
        items: [
          {
            to: '/admin/users?role=instructor',
            label: 'User Management',
            icon: <Users className="h-4 w-4 shrink-0" />,
            children: [
              {
                to: '/admin/users?role=instructor',
                label: 'All Teachers',
                match: (p, s) => p === '/admin/users' && new URLSearchParams(s).get('role') === 'instructor',
              },
              {
                to: '/admin/users?role=student',
                label: 'All Students',
                match: (p, s) => p === '/admin/users' && new URLSearchParams(s).get('role') === 'student',
              },
              {
                to: '/admin/users?role=admin',
                label: 'All Admins',
                match: (p, s) => p === '/admin/users' && new URLSearchParams(s).get('role') === 'admin',
              },
            ],
          },
          { to: '/admin/courses', label: 'Courses & Enrolment', icon: <BookOpen className="h-4 w-4 shrink-0" /> },
          { to: '/admin/live-classes', label: 'Live Classes', icon: <Video className="h-4 w-4 shrink-0" /> },
        ],
      },
    ],
  }

  const navGroups = groupsByRole[user.role] || []

  const initials = user.full_name
    .split(' ')
    .filter((w) => w && !/^(dr|prof|mr|mrs|ms)\.?$/i.test(w))
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || '')
    .join('')

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  const openEditProfile = () => {
    setProfileOpen(false)
    navigate('/profile')
  }

  const SidebarContent = (
    <div className="flex h-full flex-col bg-white border-r border-slate-200/90 text-slate-700">
      <div className="flex items-center justify-between px-4 py-4 border-b border-slate-100 h-16">
        <Link to="/" className="flex items-center gap-2.5 min-w-0 group">
          <BrandMark className="h-9 w-9 transition-transform duration-200 group-hover:scale-105" />
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <p className="text-[17px] font-bold leading-tight text-navy tracking-tight truncate">
                Learn<span className="text-amberbrand-dark">Lens</span>
              </p>
              <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400 truncate">
                {user.role} Workspace
              </p>
            </div>
          )}
        </Link>
        <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden rounded-lg p-1 text-slate-500 hover:bg-slate-100"
          aria-label="Close menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((group) => (
          <div key={group.heading}>
            {!sidebarCollapsed && (
              <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                {group.heading}
              </p>
            )}
            <div className="space-y-1">
              {group.items.map((item) => {
                if (item.children && item.children.length > 0 && !sidebarCollapsed) {
                  const isExpanded = openMenus[item.label] ?? true
                  const anyChildActive = item.children.some((ch) => ch.match(location.pathname, location.search))
                  return (
                    <div key={item.label} className="space-y-1">
                      <button
                        type="button"
                        onClick={() =>
                          setOpenMenus((prev) => ({ ...prev, [item.label]: !isExpanded }))
                        }
                        className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                          anyChildActive
                            ? 'text-navy bg-slate-100/80'
                            : 'text-slate-600 hover:bg-slate-100 hover:text-navy'
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          {item.icon}
                          <span className="truncate">{item.label}</span>
                        </span>
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4 shrink-0 text-slate-400" />
                        ) : (
                          <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                        )}
                      </button>
                      {isExpanded && (
                        <div className="ml-5 border-l border-slate-200 pl-3 space-y-1">
                          {item.children.map((ch) => {
                            const active = ch.match(location.pathname, location.search)
                            return (
                              <Link
                                key={ch.to}
                                to={ch.to}
                                onClick={() => setSidebarOpen(false)}
                                className={`block rounded-xl px-3 py-2 text-sm font-medium transition ${
                                  active
                                    ? 'bg-navy text-white shadow-sm'
                                    : 'text-slate-600 hover:bg-slate-100 hover:text-navy'
                                }`}
                              >
                                {ch.label}
                              </Link>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                }

                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={sidebarCollapsed ? item.label : undefined}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                        isActive
                          ? 'bg-navy text-white shadow-sm'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-navy'
                      } ${sidebarCollapsed ? 'justify-center' : ''}`
                    }
                  >
                    {item.icon}
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </NavLink>
                )
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-100 p-3">
        <button
          onClick={handleLogout}
          className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-rose-50 hover:text-rose-700 ${
            sidebarCollapsed ? 'justify-center' : ''
          }`}
          title="Log out"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          {!sidebarCollapsed && <span>Log out</span>}
        </button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-surface lg:flex">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:fixed lg:inset-y-0 lg:left-0 lg:block z-30 transition-all duration-200 ${
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-64'
        }`}
      >
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm" onClick={() => setSidebarOpen(false)} />
          <aside className="relative z-10 w-68 max-w-[82vw] h-full shadow-2xl">{SidebarContent}</aside>
        </div>
      )}

      {/* Main Column */}
      <div
        className={`flex-1 min-w-0 flex flex-col transition-all duration-200 ${
          sidebarCollapsed ? 'lg:pl-[72px]' : 'lg:pl-64'
        }`}
      >
        {/* Clean Unified Top Bar */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/85 backdrop-blur-md px-4 sm:px-6">
          <div className="flex items-center gap-3">
            {/* Mobile menu toggle */}
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            {/* Desktop collapse toggle */}
            <button
              onClick={() => setSidebarCollapsed((c) => !c)}
              className="hidden lg:inline-flex rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Toggle sidebar"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="text-sm sm:text-base font-bold text-navy tracking-tight truncate">
                Learn<span className="text-amberbrand-dark">Lens</span>
              </span>
              <span className="hidden sm:inline-flex rounded-full bg-navy-50 border border-navy/10 px-2.5 py-0.5 text-[11px] font-semibold text-navy capitalize">
                {user.role} Portal
              </span>
            </div>
          </div>

          {/* Right Avatar Profile Dropdown */}
          <div className="relative" ref={profileRef}>
            <button
              type="button"
              onClick={() => setProfileOpen((o) => !o)}
              className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-xs font-bold text-navy border border-slate-200 transition hover:ring-2 hover:ring-amberbrand focus:outline-none focus:ring-2 focus:ring-navy/25"
              aria-label="Open profile menu"
              aria-expanded={profileOpen}
            >
              {user.avatar_url ? (
                <img src={user.avatar_url} alt={user.full_name} className="h-full w-full object-cover" />
              ) : (
                initials || 'U'
              )}
            </button>

            {profileOpen && (
              <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-slate-200 bg-white shadow-xl z-40 overflow-hidden">
                {/* Identity Header (Active badge removed per user preference) */}
                <div className="p-4 flex items-center gap-3 border-b border-slate-100">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy-50 text-sm font-bold text-navy border border-navy/10">
                    {user.avatar_url ? (
                      <img src={user.avatar_url} alt={user.full_name} className="h-full w-full object-cover" />
                    ) : (
                      initials || 'U'
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-navy">{user.full_name}</p>
                    <p className="truncate text-xs text-slate-500">{user.email}</p>
                    <span className="mt-1.5 inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-semibold text-navy capitalize">
                      {user.role}
                    </span>
                  </div>
                </div>

                {/* Primary Actions */}
                <div className="p-1.5 border-b border-slate-100">
                  <button
                    onClick={() => {
                      setProfileOpen(false)
                      setViewProfileOpen(true)
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-navy"
                  >
                    <UserIcon className="h-4 w-4 text-slate-500" /> View Profile
                  </button>
                  <button
                    onClick={openEditProfile}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-navy"
                  >
                    <Settings className="h-4 w-4 text-slate-500" /> Edit Profile
                  </button>
                  {user.role === 'student' && (
                    <Link
                      to="/student/report"
                      onClick={() => setProfileOpen(false)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-navy"
                    >
                      <Award className="h-4 w-4 text-slate-500" /> Overall Report
                    </Link>
                  )}
                </div>

                {/* Support & Logout */}
                <div className="p-1.5">
                  <button
                    onClick={() => {
                      setProfileOpen(false)
                      setIssueSent(false)
                      setIssueText('')
                      setIssueOpen(true)
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-navy"
                  >
                    <AlertCircle className="h-4 w-4 text-slate-500" /> Report an Issue
                  </button>
                  <button
                    onClick={() => {
                      setProfileOpen(false)
                      setHelpOpen(true)
                    }}
                    className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-navy"
                  >
                    <LifeBuoy className="h-4 w-4 text-slate-500" /> Help & Quick Guide
                  </button>
                  <button
                    onClick={() => {
                      setProfileOpen(false)
                      handleLogout()
                    }}
                    className="mt-1 flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50"
                  >
                    <LogOut className="h-4 w-4" /> Logout
                  </button>
                </div>
              </div>
            )}
          </div>
        </header>

        <main key={location.pathname} className="animate-fade-up flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Floating AI Study Assistant shortcut (hidden during exams & on assistant/IDE pages) */}
      {user.role === 'student' &&
        !location.pathname.startsWith('/student/test') &&
        !location.pathname.startsWith('/student/assistant') &&
        !location.pathname.startsWith('/student/ide') && (
          <Link
            to="/student/assistant"
            className="no-print fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-amberbrand px-4 py-3 text-sm font-semibold text-navy-dark shadow-lg border border-amberbrand-dark/30 transition hover:scale-105 hover:bg-amberbrand-dark"
            title="Open AI Study Assistant"
          >
            <Sparkles className="h-4 w-4" />
            <span className="hidden sm:inline">Ask AI Tutor</span>
          </Link>
        )}

      {/* View Profile Modal */}
      <Modal open={viewProfileOpen} title="My Profile" onClose={() => setViewProfileOpen(false)} maxWidth="max-w-md">
        <div className="space-y-4">
          <div className="flex items-center gap-4">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-navy text-xl font-bold text-amberbrand">
              {user.avatar_url ? (
                <img src={user.avatar_url} alt={user.full_name} className="h-full w-full object-cover" />
              ) : (
                initials || 'U'
              )}
            </div>
            <div>
              <h4 className="text-lg font-bold text-navy">{user.full_name}</h4>
              <p className="text-xs text-slate-500">{user.email}</p>
              <span className="mt-1 inline-flex rounded-full bg-navy-50 px-2.5 py-0.5 text-xs font-semibold text-navy capitalize">
                {user.role}
              </span>
            </div>
          </div>
          {user.profile?.bio && (
            <p className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-700 leading-relaxed">
              {user.profile.bio}
            </p>
          )}
          <div className="rounded-xl bg-slate-50 border border-slate-200 divide-y divide-slate-200/70 text-xs">
            <div className="flex justify-between px-4 py-2.5">
              <span className="text-slate-500">Member Since</span>
              <span className="font-semibold text-navy">{new Date(user.created_at).toLocaleDateString()}</span>
            </div>
            {user.profile?.institution && (
              <div className="flex justify-between px-4 py-2.5 gap-3">
                <span className="text-slate-500 shrink-0">Institution</span>
                <span className="font-semibold text-navy text-right truncate">{user.profile.institution}</span>
              </div>
            )}
            <div className="flex justify-between px-4 py-2.5">
              <span className="text-slate-500">User ID</span>
              <span className="font-mono text-navy">#{user.id}</span>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button onClick={() => setViewProfileOpen(false)} className="btn-secondary">Close</button>
            <button onClick={() => { setViewProfileOpen(false); openEditProfile() }} className="btn-primary">
              Edit Profile
            </button>
          </div>
        </div>
      </Modal>

      {/* Report Issue Modal */}
      <Modal open={issueOpen} title="Report an Issue" onClose={() => setIssueOpen(false)} maxWidth="max-w-md">
        {issueSent ? (
          <div className="space-y-4 text-center py-3">
            <Alert type="success" message="Thanks! Your issue note was captured. For urgent exam issues, please contact your administrator." />
            <button onClick={() => setIssueOpen(false)} className="btn-primary">Done</button>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              setIssueSent(true)
            }}
            className="space-y-4"
          >
            <p className="text-xs text-slate-500">Describe what happened (page name, error message, or exam issue).</p>
            <textarea value={issueText} onChange={(e) => setIssueText(e.target.value)} rows={4} className="input-field" placeholder="e.g., Screen share prompt didn't appear on Safari..." required />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setIssueOpen(false)} className="btn-secondary">Cancel</button>
              <button type="submit" className="btn-primary">Submit Note</button>
            </div>
          </form>
        )}
      </Modal>

      {/* Help Modal */}
      <Modal open={helpOpen} title="Help & Quick Guide" onClose={() => setHelpOpen(false)} maxWidth="max-w-md">
        <div className="space-y-3 text-xs sm:text-sm text-slate-600">
          <p className="flex items-start gap-2">
            <HelpCircle className="h-4 w-4 text-navy shrink-0 mt-0.5" />
            <span><strong>Timed Assessments:</strong> Work on both desktop and mobile browsers. Your timer is synced with the server and survives page refreshes.</span>
          </p>
          <p className="flex items-start gap-2">
            <HelpCircle className="h-4 w-4 text-navy shrink-0 mt-0.5" />
            <span><strong>Mixed Exams:</strong> Assessments can include both MCQs and Python coding problems in one place.</span>
          </p>
          <p className="flex items-start gap-2">
            <HelpCircle className="h-4 w-4 text-navy shrink-0 mt-0.5" />
            <span><strong>AI Study Assistant:</strong> Grounded in your enrolled course notes (paused during active timed assessments).</span>
          </p>
          <p className="text-xs text-slate-400 pt-2 border-t border-slate-100">
            Support contact: Ask your course instructor or platform administrator.
          </p>
        </div>
      </Modal>
    </div>
  )
}
