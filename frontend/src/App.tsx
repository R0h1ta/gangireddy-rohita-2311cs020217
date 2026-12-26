import React, { Suspense, lazy } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './contexts/AuthContext'
import { AppLayout } from './components/Layout'
import { LoadingSpinner } from './components/UI'
import type { UserRole } from './types'

import { LoginPage } from './pages/LoginPage'
import { ProfilePage } from './pages/ProfilePage'
import { CalendarPage } from './pages/CalendarPage'
import { LiveClassesPage } from './pages/LiveClassesPage'
import { LiveClassRoomPage } from './pages/LiveClassRoomPage'
import { StudentDashboardPage } from './pages/student/StudentDashboardPage'
import { StudentReportPage } from './pages/student/StudentReportPage'
import { StudentCoursesPage } from './pages/student/StudentCoursesPage'
import { StudentAssessmentsPage } from './pages/student/StudentAssessmentsPage'
import { TimedTestPage } from './pages/student/TimedTestPage'
import { ResultPage } from './pages/student/ResultPage'
import { StudentCodeSpaceListPage } from './pages/student/StudentCodeSpaceListPage'
import { StudentAssistantPage } from './pages/student/StudentAssistantPage'
const StudentCodeSpaceIdePage = lazy(() =>
  import('./pages/student/StudentCodeSpaceIdePage').then((m) => ({ default: m.StudentCodeSpaceIdePage }))
)
const StudentIdePage = lazy(() =>
  import('./pages/student/StudentIdePage').then((m) => ({ default: m.StudentIdePage }))
)

import { InstructorDashboardPage } from './pages/instructor/InstructorDashboardPage'
import { InstructorCurriculumPage } from './pages/instructor/InstructorCurriculumPage'
import { MaterialsPage } from './pages/instructor/MaterialsPage'
import { InstructorAssessmentsPage } from './pages/instructor/InstructorAssessmentsPage'
import { ReportsPage } from './pages/instructor/ReportsPage'

import { AdminDashboardPage } from './pages/admin/AdminDashboardPage'
import { AdminUsersPage } from './pages/admin/AdminUsersPage'
import { AdminCoursesPage } from './pages/admin/AdminCoursesPage'

function ConnectionRetryCard({
  message,
  onRetry,
  onLogout,
}: {
  message: string
  onRetry: () => void
  onLogout: () => void
}) {
  return (
    <div className="min-h-screen bg-surface flex items-center justify-center p-4">
      <div className="card max-w-md w-full p-7 text-center space-y-4 shadow-lg">
        <h1 className="text-xl font-bold text-navy">Still Connecting to Server</h1>
        <p className="text-sm text-slate-600 leading-relaxed">{message}</p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button onClick={onRetry} className="btn-primary px-5">
            Retry Connection
          </button>
          <button onClick={onLogout} className="btn-secondary">
            Back to Sign In
          </button>
        </div>
      </div>
    </div>
  )
}

function HomeRedirect() {
  const { user, loading, slowStart, authError, refreshUser, logout } = useAuth()
  if (loading) {
    return (
      <LoadingSpinner
        label={slowStart ? 'Waking up the server — almost ready...' : 'Loading LearnLens...'}
      />
    )
  }
  if (!user && authError) {
    return <ConnectionRetryCard message={authError} onRetry={refreshUser} onLogout={logout} />
  }
  if (!user) return <Navigate to="/login" replace />
  if (user.role === 'admin') return <Navigate to="/admin" replace />
  if (user.role === 'instructor') return <Navigate to="/instructor" replace />
  return <Navigate to="/student" replace />
}

function ProtectedRoute({
  roles,
  children,
}: {
  roles: UserRole[]
  children: React.ReactNode
}) {
  const { user, loading, slowStart, authError, refreshUser, logout } = useAuth()
  if (loading) {
    return (
      <LoadingSpinner
        label={slowStart ? 'Waking up the server — almost ready...' : 'Loading LearnLens...'}
      />
    )
  }
  if (!user && authError) {
    return <ConnectionRetryCard message={authError} onRetry={refreshUser} onLogout={logout} />
  }
  if (!user) return <Navigate to="/login" replace />
  if (!roles.includes(user.role)) return <Navigate to="/" replace />
  return <AppLayout>{children}</AppLayout>
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<HomeRedirect />} />
          <Route path="/profile" element={<ProtectedRoute roles={['student', 'instructor', 'admin']}><ProfilePage /></ProtectedRoute>} />

          {/* Student Routes */}
          <Route path="/student" element={<ProtectedRoute roles={['student']}><StudentDashboardPage /></ProtectedRoute>} />
          <Route path="/student/report" element={<ProtectedRoute roles={['student']}><StudentReportPage /></ProtectedRoute>} />
          <Route path="/student/courses" element={<ProtectedRoute roles={['student']}><StudentCoursesPage /></ProtectedRoute>} />
          <Route path="/student/calendar" element={<ProtectedRoute roles={['student']}><CalendarPage /></ProtectedRoute>} />
          <Route path="/student/live-classes" element={<ProtectedRoute roles={['student']}><LiveClassesPage /></ProtectedRoute>} />
          <Route path="/live-class/:classId" element={<ProtectedRoute roles={['student', 'instructor', 'admin']}><LiveClassRoomPage /></ProtectedRoute>} />
          <Route path="/student/assessments" element={<ProtectedRoute roles={['student']}><StudentAssessmentsPage /></ProtectedRoute>} />
          <Route path="/student/test/:assessmentId" element={<ProtectedRoute roles={['student']}><TimedTestPage /></ProtectedRoute>} />
          <Route path="/student/results/:attemptId" element={<ProtectedRoute roles={['student', 'instructor', 'admin']}><ResultPage /></ProtectedRoute>} />
          <Route path="/student/codespace" element={<ProtectedRoute roles={['student']}><StudentCodeSpaceListPage /></ProtectedRoute>} />
          <Route path="/student/assistant" element={<ProtectedRoute roles={['student']}><StudentAssistantPage /></ProtectedRoute>} />
          <Route
            path="/student/ide"
            element={
              <ProtectedRoute roles={['student']}>
                <Suspense fallback={<LoadingSpinner label="Loading Python IDE..." />}>
                  <StudentIdePage />
                </Suspense>
              </ProtectedRoute>
            }
          />
          <Route
            path="/student/codespace/:problemId"
            element={
              <ProtectedRoute roles={['student']}>
                <Suspense fallback={<LoadingSpinner label="Loading Monaco Editor..." />}>
                  <StudentCodeSpaceIdePage />
                </Suspense>
              </ProtectedRoute>
            }
          />

          {/* Instructor Routes */}
          <Route path="/instructor" element={<ProtectedRoute roles={['instructor', 'admin']}><InstructorDashboardPage /></ProtectedRoute>} />
          <Route path="/instructor/materials" element={<ProtectedRoute roles={['instructor', 'admin']}><MaterialsPage /></ProtectedRoute>} />
          <Route path="/instructor/curriculum" element={<ProtectedRoute roles={['instructor', 'admin']}><InstructorCurriculumPage /></ProtectedRoute>} />
          <Route path="/instructor/calendar" element={<ProtectedRoute roles={['instructor', 'admin']}><CalendarPage /></ProtectedRoute>} />
          <Route path="/instructor/live-classes" element={<ProtectedRoute roles={['instructor', 'admin']}><LiveClassesPage /></ProtectedRoute>} />
          <Route path="/instructor/questions" element={<Navigate to="/instructor/assessments?tab=mcq-bank" replace />} />
          <Route path="/instructor/assessments" element={<ProtectedRoute roles={['instructor', 'admin']}><InstructorAssessmentsPage /></ProtectedRoute>} />
          <Route path="/instructor/codespace" element={<Navigate to="/instructor/assessments?tab=coding-bank" replace />} />
          <Route path="/instructor/reports" element={<ProtectedRoute roles={['instructor', 'admin']}><ReportsPage /></ProtectedRoute>} />

          {/* Admin Routes */}
          <Route path="/admin" element={<ProtectedRoute roles={['admin']}><AdminDashboardPage /></ProtectedRoute>} />
          <Route path="/admin/users" element={<ProtectedRoute roles={['admin']}><AdminUsersPage /></ProtectedRoute>} />
          <Route path="/admin/courses" element={<ProtectedRoute roles={['admin']}><AdminCoursesPage /></ProtectedRoute>} />
          <Route path="/admin/calendar" element={<ProtectedRoute roles={['admin']}><CalendarPage /></ProtectedRoute>} />
          <Route path="/admin/live-classes" element={<ProtectedRoute roles={['admin']}><LiveClassesPage /></ProtectedRoute>} />
          <Route path="/admin/reports" element={<ProtectedRoute roles={['admin']}><ReportsPage /></ProtectedRoute>} />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
