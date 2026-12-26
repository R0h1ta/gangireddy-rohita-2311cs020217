import React, { useRef, useState } from 'react'
import {
  Calendar,
  Code2,
  GraduationCap,
  Heart,
  Info,
  KeyRound,
  Languages,
  Link2,
  Mail,
  Plus,
  Trash2,
  Upload,
  User as UserIcon,
  X,
} from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { apiFetch } from '../lib/api'
import type { UserProfile } from '../types'
import { Alert } from '../components/UI'

type SectionId =
  | 'about'
  | 'contact'
  | 'education'
  | 'skills'
  | 'languages'
  | 'interests'
  | 'password'

function compressImageToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('Could not read image file.'))
    reader.onload = () => {
      const img = new Image()
      img.onerror = () => reject(new Error('Invalid image file.'))
      img.onload = () => {
        const size = 256
        const canvas = document.createElement('canvas')
        canvas.width = size
        canvas.height = size
        const ctx = canvas.getContext('2d')
        if (!ctx) return reject(new Error('Canvas unavailable.'))
        // Center-crop square
        const minSide = Math.min(img.width, img.height)
        const sx = (img.width - minSide) / 2
        const sy = (img.height - minSide) / 2
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size)
        resolve(canvas.toDataURL('image/jpeg', 0.85))
      }
      img.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

function TagEditor({
  items,
  onChange,
  placeholder,
}: {
  items: string[]
  onChange: (next: string[]) => void
  placeholder: string
}) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const val = draft.trim()
    if (!val || items.includes(val)) {
      setDraft('')
      return
    }
    onChange([...items, val])
    setDraft('')
  }
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          placeholder={placeholder}
          className="input-field flex-1"
        />
        <button type="button" onClick={add} className="btn-secondary shrink-0 px-4">
          <Plus className="h-4 w-4" /> Add
        </button>
      </div>
      {items.length === 0 ? (
        <p className="text-xs text-slate-400">No items added yet.</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {items.map((item) => (
            <span
              key={item}
              className="inline-flex items-center gap-1.5 rounded-full bg-navy-50 border border-navy/15 px-3 py-1 text-xs font-semibold text-navy"
            >
              {item}
              <button
                type="button"
                onClick={() => onChange(items.filter((x) => x !== item))}
                className="text-slate-400 hover:text-rose-600"
                aria-label={`Remove ${item}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  )
}

export function ProfilePage() {
  const { user, refreshUser } = useAuth()
  const [section, setSection] = useState<SectionId>('about')
  const fileRef = useRef<HTMLInputElement | null>(null)

  const initialProf: UserProfile = user?.profile || {}
  const [fullName, setFullName] = useState(user?.full_name || '')
  const [avatarUrl, setAvatarUrl] = useState<string | null>(user?.avatar_url || null)
  const [clearAvatar, setClearAvatar] = useState(false)
  const [profile, setProfile] = useState<UserProfile>({
    gender: initialProf.gender || '',
    dob: initialProf.dob || '',
    bio: initialProf.bio || '',
    phone: initialProf.phone || '',
    location: initialProf.location || '',
    institution: initialProf.institution || '',
    degree: initialProf.degree || '',
    roll_number: initialProf.roll_number || '',
    graduation_year: initialProf.graduation_year || '',
    github_url: initialProf.github_url || '',
    linkedin_url: initialProf.linkedin_url || '',
    portfolio_url: initialProf.portfolio_url || '',
    skills: initialProf.skills || [],
    languages: initialProf.languages || [],
    interests: initialProf.interests || [],
  })

  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  if (!user) return null

  const updateField = (key: keyof UserProfile, value: any) => {
    setProfile((prev) => ({ ...prev, [key]: value }))
  }

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setError('')
    try {
      const dataUrl = await compressImageToDataUrl(file)
      setAvatarUrl(dataUrl)
      setClearAvatar(false)
    } catch (err: any) {
      setError(err.message || 'Could not process image.')
    }
    e.target.value = ''
  }

  const handleSaveProfile = async () => {
    setError('')
    setSuccess('')
    if (!fullName.trim() || fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.')
      return
    }
    setSaving(true)
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          full_name: fullName.trim(),
          avatar_url: clearAvatar ? null : avatarUrl,
          clear_avatar: clearAvatar,
          profile,
        }),
      })
      await refreshUser()
      setClearAvatar(false)
      setSuccess('Profile changes saved!')
    } catch (err: any) {
      setError(err.message || 'Failed to save profile.')
    } finally {
      setSaving(false)
    }
  }

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setSuccess('')
    if (newPassword.length < 8) {
      setError('New password must be at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.')
      return
    }
    setSaving(true)
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      })
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
      setSuccess('Password updated successfully!')
    } catch (err: any) {
      setError(err.message || 'Could not change password.')
    } finally {
      setSaving(false)
    }
  }

  const menuGroups: { heading: string; items: { id: SectionId; label: string; icon: React.ReactNode }[] }[] = [
    {
      heading: 'Profile',
      items: [
        { id: 'about', label: 'About you', icon: <UserIcon className="h-4 w-4" /> },
        { id: 'contact', label: 'Contact Details', icon: <Mail className="h-4 w-4" /> },
        { id: 'education', label: 'Education', icon: <GraduationCap className="h-4 w-4" /> },
        { id: 'skills', label: 'Skills & Links', icon: <Code2 className="h-4 w-4" /> },
      ],
    },
    {
      heading: 'Preferences',
      items: [
        { id: 'languages', label: 'Languages', icon: <Languages className="h-4 w-4" /> },
        { id: 'interests', label: 'Interests', icon: <Heart className="h-4 w-4" /> },
        { id: 'password', label: 'Password Reset', icon: <KeyRound className="h-4 w-4" /> },
      ],
    },
  ]

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-navy">Edit Profile</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Keep your personal details, education, skills, and password up to date.
        </p>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}
      {success && <Alert type="success" message={success} onDismiss={() => setSuccess('')} />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Inner Sidebar (Matches reference!) */}
        <aside className="lg:col-span-3 card p-3 space-y-5">
          {menuGroups.map((g) => (
            <div key={g.heading}>
              <p className="px-3 mb-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                {g.heading}
              </p>
              <div className="space-y-1">
                {g.items.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id)
                      setError('')
                      setSuccess('')
                    }}
                    className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                      section === item.id
                        ? 'bg-navy text-white shadow-sm'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-navy'
                    }`}
                  >
                    {item.icon}
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </aside>

        {/* Right Form Cards */}
        <div className="lg:col-span-9 space-y-5">
          {section === 'about' && (
            <>
              {/* Profile Picture */}
              <div className="card p-6 space-y-4">
                <h2 className="text-base font-bold text-navy">Profile Picture</h2>
                <div className="flex flex-wrap items-center gap-5">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-dashed border-slate-300 bg-slate-100 text-slate-400 transition hover:border-navy hover:text-navy"
                  >
                    {avatarUrl ? (
                      <img src={avatarUrl} alt="Profile preview" className="h-full w-full object-cover" />
                    ) : (
                      <Upload className="h-7 w-7" />
                    )}
                  </button>
                  <div className="space-y-2">
                    <p className="text-sm text-slate-600">
                      Click to upload a square or portrait photo (JPG, PNG, or WebP).
                    </p>
                    <input ref={fileRef} type="file" accept="image/*" onChange={handlePhotoChange} className="hidden" />
                    <div className="flex flex-wrap gap-2">
                      <button type="button" onClick={() => fileRef.current?.click()} className="btn-secondary py-2 px-4 text-xs border-navy/30 text-navy">
                        Upload Photo
                      </button>
                      {avatarUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setAvatarUrl(null)
                            setClearAvatar(true)
                          }}
                          className="btn-danger py-2 px-3 text-xs"
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Personal Details */}
              <div className="card p-6 space-y-4">
                <h2 className="text-base font-bold text-navy flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                    <UserIcon className="h-4 w-4" />
                  </span>
                  Personal Details
                </h2>
                <div>
                  <label className="label-text">Full Name *</label>
                  <input value={fullName} onChange={(e) => setFullName(e.target.value)} className="input-field" required />
                </div>
                <div>
                  <label className="label-text">Gender</label>
                  <select value={profile.gender || ''} onChange={(e) => updateField('gender', e.target.value)} className="input-field">
                    <option value="">Select gender</option>
                    <option value="Female">Female</option>
                    <option value="Male">Male</option>
                    <option value="Non-binary">Non-binary</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>
              </div>

              {/* Birthday */}
              <div className="card p-6 space-y-4">
                <h2 className="text-base font-bold text-navy flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-50 text-navy">
                    <Calendar className="h-4 w-4" />
                  </span>
                  Birthday
                </h2>
                <div>
                  <label className="label-text">Date of Birth</label>
                  <input type="date" value={profile.dob || ''} onChange={(e) => updateField('dob', e.target.value)} className="input-field" />
                </div>
              </div>

              {/* About You / Bio */}
              <div className="card p-6 space-y-4">
                <h2 className="text-base font-bold text-navy flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amberbrand-light text-amber-800">
                    <Info className="h-4 w-4" />
                  </span>
                  About You
                </h2>
                <div>
                  <label className="label-text">Short Bio</label>
                  <textarea
                    rows={3}
                    maxLength={160}
                    value={profile.bio || ''}
                    onChange={(e) => updateField('bio', e.target.value)}
                    placeholder="Write a short intro about your studies or goals..."
                    className="input-field"
                  />
                  <p className="mt-1 text-xs text-slate-400">{(profile.bio || '').length}/160</p>
                </div>
              </div>

              <div className="flex justify-end">
                <button type="button" onClick={handleSaveProfile} disabled={saving} className="btn-primary px-6 py-2.5">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </>
          )}

          {section === 'contact' && (
            <div className="card p-6 space-y-4">
              <h2 className="text-base font-bold text-navy flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-50 text-navy">
                  <Mail className="h-4 w-4" />
                </span>
                Contact Details
              </h2>
              <div>
                <label className="label-text">Email Address (read-only)</label>
                <input value={user.email} disabled className="input-field bg-slate-50 text-slate-500 cursor-not-allowed" />
              </div>
              <div>
                <label className="label-text">Phone Number</label>
                <input value={profile.phone || ''} onChange={(e) => updateField('phone', e.target.value)} placeholder="+91 98765 43210" className="input-field" />
              </div>
              <div>
                <label className="label-text">City / Location</label>
                <input value={profile.location || ''} onChange={(e) => updateField('location', e.target.value)} placeholder="e.g., Hyderabad, India" className="input-field" />
              </div>
              <div className="flex justify-end pt-2">
                <button type="button" onClick={handleSaveProfile} disabled={saving} className="btn-primary px-6">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          )}

          {section === 'education' && (
            <div className="card p-6 space-y-4">
              <h2 className="text-base font-bold text-navy flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-50 text-navy">
                  <GraduationCap className="h-4 w-4" />
                </span>
                Education
              </h2>
              <div>
                <label className="label-text">Institution / University</label>
                <input value={profile.institution || ''} onChange={(e) => updateField('institution', e.target.value)} placeholder="e.g., Malla Reddy University" className="input-field" />
              </div>
              <div>
                <label className="label-text">Degree & Branch</label>
                <input value={profile.degree || ''} onChange={(e) => updateField('degree', e.target.value)} placeholder="e.g., B.Tech Computer Science & Engineering" className="input-field" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="label-text">Roll Number / ID</label>
                  <input value={profile.roll_number || ''} onChange={(e) => updateField('roll_number', e.target.value)} placeholder="e.g., 2311CS020217" className="input-field" />
                </div>
                <div>
                  <label className="label-text">Graduation Year</label>
                  <input value={profile.graduation_year || ''} onChange={(e) => updateField('graduation_year', e.target.value)} placeholder="e.g., 2027" className="input-field" />
                </div>
              </div>
              <div className="flex justify-end pt-2">
                <button type="button" onClick={handleSaveProfile} disabled={saving} className="btn-primary px-6">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          )}

          {section === 'skills' && (
            <>
              <div className="card p-6 space-y-4">
                <h2 className="text-base font-bold text-navy flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-50 text-navy">
                    <Code2 className="h-4 w-4" />
                  </span>
                  Skills
                </h2>
                <TagEditor
                  items={profile.skills || []}
                  onChange={(next) => updateField('skills', next)}
                  placeholder="Add a skill (e.g., Python, SQL, DSA) and press Enter"
                />
              </div>

              <div className="card p-6 space-y-4">
                <h2 className="text-base font-bold text-navy flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amberbrand-light text-amber-800">
                    <Link2 className="h-4 w-4" />
                  </span>
                  External Links
                </h2>
                <div>
                  <label className="label-text">GitHub URL</label>
                  <input type="url" value={profile.github_url || ''} onChange={(e) => updateField('github_url', e.target.value)} placeholder="https://github.com/username" className="input-field" />
                </div>
                <div>
                  <label className="label-text">LinkedIn URL</label>
                  <input type="url" value={profile.linkedin_url || ''} onChange={(e) => updateField('linkedin_url', e.target.value)} placeholder="https://linkedin.com/in/username" className="input-field" />
                </div>
                <div>
                  <label className="label-text">Portfolio URL</label>
                  <input type="url" value={profile.portfolio_url || ''} onChange={(e) => updateField('portfolio_url', e.target.value)} placeholder="https://your-portfolio.com" className="input-field" />
                </div>
              </div>

              <div className="flex justify-end">
                <button type="button" onClick={handleSaveProfile} disabled={saving} className="btn-primary px-6">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </>
          )}

          {section === 'languages' && (
            <div className="card p-6 space-y-4">
              <h2 className="text-base font-bold text-navy flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-navy-50 text-navy">
                  <Languages className="h-4 w-4" />
                </span>
                Languages
              </h2>
              <TagEditor
                items={profile.languages || []}
                onChange={(next) => updateField('languages', next)}
                placeholder="Add a language (e.g., English, Telugu, Hindi) and press Enter"
              />
              <div className="flex justify-end pt-2">
                <button type="button" onClick={handleSaveProfile} disabled={saving} className="btn-primary px-6">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          )}

          {section === 'interests' && (
            <div className="card p-6 space-y-4">
              <h2 className="text-base font-bold text-navy flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amberbrand-light text-amber-800">
                  <Heart className="h-4 w-4" />
                </span>
                Interests
              </h2>
              <TagEditor
                items={profile.interests || []}
                onChange={(next) => updateField('interests', next)}
                placeholder="Add an interest (e.g., AI/ML, Web Dev, Data Science) and press Enter"
              />
              <div className="flex justify-end pt-2">
                <button type="button" onClick={handleSaveProfile} disabled={saving} className="btn-primary px-6">
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </div>
          )}

          {section === 'password' && (
            <form onSubmit={handleChangePassword} className="card p-6 space-y-4">
              <h2 className="text-base font-bold text-navy flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-50 text-rose-700">
                  <KeyRound className="h-4 w-4" />
                </span>
                Password Reset
              </h2>
              <div>
                <label className="label-text">Current Password</label>
                <input type="password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className="input-field" required />
              </div>
              <div>
                <label className="label-text">New Password (min 8 characters)</label>
                <input type="password" minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="input-field" required />
              </div>
              <div>
                <label className="label-text">Confirm New Password</label>
                <input type="password" minLength={8} value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className="input-field" required />
              </div>
              <div className="flex justify-end pt-2">
                <button type="submit" disabled={saving} className="btn-primary px-6">
                  {saving ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
