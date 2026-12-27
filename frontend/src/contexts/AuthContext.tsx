import React, { createContext, useContext, useEffect, useState } from 'react'
import { ApiError, apiFetch, getToken, setToken } from '../lib/api'
import type { TokenResponse, User } from '../types'

interface AuthContextValue {
  user: User | null
  loading: boolean
  slowStart: boolean
  authError: string
  login: (email: string, password: string) => Promise<User>
  logout: () => void
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)
const USER_CACHE_KEY = 'learnlens_user_cache'

function readCachedUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && parsed.id && parsed.role) {
      return parsed as User
    }
  } catch {
    // ignore corrupt cache
  }
  return null
}

function writeCachedUser(user: User | null) {
  try {
    if (user) localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user))
    else localStorage.removeItem(USER_CACHE_KEY)
  } catch {
    // ignore storage quota errors
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const initialToken = getToken()
  const initialCachedUser = initialToken ? readCachedUser() : null

  const [user, setUser] = useState<User | null>(initialCachedUser)
  // Only block with a loading state if we have a token AND no cached user yet.
  // First-time visitors (no token) render /login IMMEDIATELY on frame 1 (0ms).
  const [loading, setLoading] = useState<boolean>(() => Boolean(initialToken && !initialCachedUser))
  const [slowStart, setSlowStart] = useState(false)
  const [authError, setAuthError] = useState('')

  const refreshUser = async () => {
    const token = getToken()
    if (!token) {
      writeCachedUser(null)
      setUser(null)
      setAuthError('')
      setSlowStart(false)
      setLoading(false)
      return
    }

    const hadCachedUser = Boolean(readCachedUser())
    if (!hadCachedUser) {
      setLoading(true)
    }
    setAuthError('')
    setSlowStart(false)
    const slowTimer = !hadCachedUser ? window.setTimeout(() => setSlowStart(true), 3500) : null

    try {
      let me: User | null = null
      let lastErr: any = null
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          me = await apiFetch<User>('/api/auth/me', { timeoutMs: 30_000 })
          break
        } catch (err: any) {
          lastErr = err
          const isAuthRejection =
            err instanceof ApiError && (err.status === 401 || err.status === 403)
          if (isAuthRejection || attempt === 1) throw err
          if (!hadCachedUser) setSlowStart(true)
          await new Promise((r) => window.setTimeout(r, 1500))
        }
      }
      if (!me) throw lastErr || new Error('Unable to verify session.')
      writeCachedUser(me)
      setUser(me)
      setAuthError('')
    } catch (err: any) {
      // Only clear saved login on real auth rejection (401/403).
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setToken(null)
        writeCachedUser(null)
        setUser(null)
        setAuthError('')
      } else if (!hadCachedUser) {
        // No cached profile to show: fall back cleanly to Sign In instead of trapping on a retry screen
        setToken(null)
        writeCachedUser(null)
        setUser(null)
        setAuthError('')
      }
    } finally {
      if (slowTimer !== null) window.clearTimeout(slowTimer)
      setSlowStart(false)
      setLoading(false)
    }
  }

  useEffect(() => {
    refreshUser()
  }, [])

  const login = async (email: string, password: string) => {
    const res = await apiFetch<TokenResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
      timeoutMs: 65_000,
    })
    setToken(res.access_token)
    writeCachedUser(res.user)
    setUser(res.user)
    setAuthError('')
    return res.user
  }

  const logout = () => {
    setToken(null)
    writeCachedUser(null)
    setUser(null)
    setAuthError('')
  }

  return (
    <AuthContext.Provider value={{ user, loading, slowStart, authError, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider')
  return ctx
}
