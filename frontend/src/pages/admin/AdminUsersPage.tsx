import React, { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, Plus, Search, Trash2, Upload, UserCheck, UserX } from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type { User, UserRole } from '../../types'
import { useAuth } from '../../contexts/AuthContext'
import { Alert, Breadcrumb, LoadingSpinner, Modal } from '../../components/UI'

export function AdminUsersPage() {
  const { user: currentAdmin } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const urlRole = searchParams.get('role') || ''
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [roleFilter, setRoleFilter] = useState(urlRole)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const [createOpen, setCreateOpen] = useState(false)
  const [bulkOpen, setBulkOpen] = useState(false)
  const [bulkFile, setBulkFile] = useState<File | null>(null)
  const [bulkDefaultRole, setBulkDefaultRole] = useState<UserRole>('student')
  const [bulkDefaultPassword, setBulkDefaultPassword] = useState('Welcome@123')
  const [importing, setImporting] = useState(false)
  const [importResult, setImportResult] = useState<{
    created_count: number
    enrolled_count: number
    skipped_count: number
    errors: string[]
  } | null>(null)
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    password: '',
    role: (urlRole === 'instructor' || urlRole === 'admin' ? urlRole : 'student') as UserRole,
  })

  // Keep filter synced with sidebar navigation (?role=instructor / student / admin)
  useEffect(() => {
    setRoleFilter(urlRole)
    if (urlRole === 'instructor' || urlRole === 'student' || urlRole === 'admin') {
      setForm((prev) => ({ ...prev, role: urlRole }))
    }
  }, [urlRole])

  const handleRoleChange = (nextRole: string) => {
    setRoleFilter(nextRole)
    if (nextRole) setSearchParams({ role: nextRole }, { replace: true })
    else setSearchParams({}, { replace: true })
  }

  const pageMeta =
    roleFilter === 'instructor'
      ? { title: 'All Teachers', sub: 'Manage instructor accounts and course teaching assignments.', btn: 'Add Teacher' }
      : roleFilter === 'student'
      ? { title: 'All Students', sub: 'Manage student accounts, logins, and active access.', btn: 'Add Student' }
      : roleFilter === 'admin'
      ? { title: 'All Admins', sub: 'Manage administrator accounts across LearnLens.', btn: 'Add Admin' }
      : { title: 'User Management', sub: 'Create, filter, activate, or remove student, instructor, and admin accounts.', btn: 'Add User' }

  const loadUsers = async () => {
    try {
      const qs = new URLSearchParams()
      if (search.trim()) qs.set('search', search.trim())
      if (roleFilter) qs.set('role', roleFilter)
      setUsers(await apiFetch<User[]>(`/api/admin/users?${qs}`))
    } catch (e: any) {
      setError(e.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadUsers()
  }, [search, roleFilter])

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    try {
      await apiFetch('/api/admin/users', {
        method: 'POST',
        body: JSON.stringify(form),
      })
      setCreateOpen(false)
      setForm({
        full_name: '',
        email: '',
        password: '',
        role: (roleFilter === 'instructor' || roleFilter === 'admin' ? roleFilter : 'student') as UserRole,
      })
      setSuccess('User account created.')
      await loadUsers()
    } catch (e: any) {
      setError(e.message)
    }
  }

  const toggleActive = async (u: User) => {
    try {
      const updated = await apiFetch<User>(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: !u.is_active }),
      })
      setUsers((prev) => prev.map((x) => (x.id === u.id ? updated : x)))
    } catch (e: any) {
      setError(e.message)
    }
  }

  const handleDelete = async (u: User) => {
    if (!confirm(`Delete ${u.full_name} (${u.email})?`)) return
    try {
      await apiFetch(`/api/admin/users/${u.id}`, { method: 'DELETE' })
      setUsers((prev) => prev.filter((x) => x.id !== u.id))
    } catch (e: any) {
      setError(e.message)
    }
  }

  const downloadCsvTemplate = () => {
    const sample =
      'full_name,email,password,role,course_codes\n' +
      'Priya Nair,priya.nair@learnlens.demo,StudyPass123!,student,CS201;CS304\n' +
      'Rohan Das,rohan.das@learnlens.demo,,student,CS201\n' +
      'Dr. Kiran Rao,kiran.rao@learnlens.demo,,instructor,\n'
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'learnlens-bulk-users-template.csv'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!bulkFile) {
      setError('Please choose a CSV file to upload.')
      return
    }
    setImporting(true)
    setError('')
    setImportResult(null)
    try {
      const fd = new FormData()
      fd.append('file', bulkFile)
      fd.append('default_role', bulkDefaultRole)
      fd.append('default_password', bulkDefaultPassword)
      const res = await apiFetch<{
        created_count: number
        enrolled_count: number
        skipped_count: number
        errors: string[]
      }>('/api/admin/users/bulk-import', {
        method: 'POST',
        body: fd,
      })
      setImportResult(res)
      setBulkFile(null)
      setSuccess(`Imported ${res.created_count} user(s) and created ${res.enrolled_count} course enrolment(s).`)
      await loadUsers()
    } catch (err: any) {
      setError(err.message || 'Bulk import failed.')
    } finally {
      setImporting(false)
    }
  }

  if (loading) return <LoadingSpinner label="Loading users..." />

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Admin', to: '/admin' }, { label: 'User Management', to: '/admin/users' }, ...(roleFilter ? [{ label: pageMeta.title }] : [])]} />
          <h1 className="text-2xl font-bold text-navy">{pageMeta.title}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{pageMeta.sub}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setImportResult(null)
              setBulkFile(null)
              setBulkDefaultRole((roleFilter === 'instructor' || roleFilter === 'admin' ? roleFilter : 'student') as UserRole)
              setBulkOpen(true)
            }}
            className="btn-secondary"
          >
            <Upload className="h-4 w-4" /> Bulk Import CSV
          </button>
          <button onClick={() => setCreateOpen(true)} className="btn-primary">
            <Plus className="h-4 w-4" /> {pageMeta.btn}
          </button>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}
      {success && <Alert type="success" message={success} onDismiss={() => setSuccess('')} />}

      <div className="card p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name or email..." className="input-field pl-9 py-2" />
        </div>
        <select value={roleFilter} onChange={(e) => handleRoleChange(e.target.value)} className="input-field sm:w-48 py-2">
          <option value="">All Roles</option>
          <option value="instructor">Teachers (Instructors)</option>
          <option value="student">Students</option>
          <option value="admin">Admins</option>
        </select>
      </div>

      <div className="card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isSelf = u.id === currentAdmin?.id
                return (
                  <tr key={u.id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-medium text-navy">{u.full_name}</td>
                    <td className="px-4 py-3 text-slate-600">{u.email}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                        u.role === 'admin'
                          ? 'bg-navy text-white'
                          : u.role === 'instructor'
                          ? 'bg-amberbrand-light text-navy-dark'
                          : 'bg-slate-100 text-slate-700'
                      }`}>
                        {u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-semibold ${u.is_active ? 'text-emerald-700' : 'text-rose-600'}`}>
                        {u.is_active ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {!isSelf && (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            onClick={() => toggleActive(u)}
                            className="btn-secondary py-1 px-2.5 text-xs"
                            title={u.is_active ? 'Deactivate' : 'Activate'}
                          >
                            {u.is_active ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                          </button>
                          <button onClick={() => handleDelete(u)} className="btn-danger py-1 px-2.5 text-xs" title="Delete">
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Modal open={createOpen} title="Create New User" onClose={() => setCreateOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="label-text">Full Name</label>
            <input value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className="input-field" required />
          </div>
          <div>
            <label className="label-text">Email</label>
            <input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="input-field" required />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Role</label>
              <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })} className="input-field">
                <option value="student">Student</option>
                <option value="instructor">Instructor</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="label-text">Temporary Password (min 8 chars)</label>
              <input type="password" minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className="input-field" required />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="btn-secondary">Cancel</button>
            <button type="submit" className="btn-primary">Create User</button>
          </div>
        </form>
      </Modal>

      {/* Bulk CSV Import Modal */}
      <Modal open={bulkOpen} title="Bulk Import Users (CSV)" onClose={() => setBulkOpen(false)} maxWidth="max-w-lg">
        <form onSubmit={handleBulkImport} className="space-y-4">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 text-xs text-slate-600 space-y-2">
            <p>
              Upload a CSV file to create <strong>many students (or teachers) at once</strong> and optionally auto-enroll students into courses.
            </p>
            <p className="font-mono text-[11px] text-navy bg-white rounded-lg border border-slate-200 px-2.5 py-1.5">
              full_name, email, password, role, course_codes
            </p>
            <p className="text-[11px] text-slate-500">
              Separate multiple course codes with semicolons (e.g., <code>CS201;CS304</code>). Blank password/role use the defaults below.
            </p>
            <button
              type="button"
              onClick={downloadCsvTemplate}
              className="inline-flex items-center gap-1.5 font-semibold text-navy underline decoration-amberbrand underline-offset-2"
            >
              <Download className="h-3.5 w-3.5" /> Download Sample CSV Template
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="label-text">Default Role (if blank in CSV)</label>
              <select value={bulkDefaultRole} onChange={(e) => setBulkDefaultRole(e.target.value as UserRole)} className="input-field">
                <option value="student">Student</option>
                <option value="instructor">Instructor</option>
                <option value="admin">Admin</option>
              </select>
            </div>
            <div>
              <label className="label-text">Default Password (min 8 chars)</label>
              <input
                type="text"
                minLength={8}
                value={bulkDefaultPassword}
                onChange={(e) => setBulkDefaultPassword(e.target.value)}
                className="input-field"
                required
              />
            </div>
          </div>

          <div>
            <label className="label-text">CSV File (max 2MB)</label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={(e) => setBulkFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-600 file:mr-3 file:rounded-xl file:border-0 file:bg-navy-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-navy hover:file:bg-navy/15"
              required
            />
          </div>

          {importResult && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs space-y-2">
              <p className="font-bold text-emerald-900">
                Created: {importResult.created_count} · Auto-enrolled: {importResult.enrolled_count} · Skipped: {importResult.skipped_count}
              </p>
              {importResult.errors.length > 0 && (
                <ul className="list-disc pl-4 text-amber-900 space-y-0.5 max-h-28 overflow-y-auto">
                  {importResult.errors.map((errLine, idx) => (
                    <li key={idx}>{errLine}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button type="button" onClick={() => setBulkOpen(false)} className="btn-secondary">Close</button>
            <button type="submit" disabled={importing} className="btn-primary">
              <Upload className="h-4 w-4" />
              {importing ? 'Importing...' : 'Import Users'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
