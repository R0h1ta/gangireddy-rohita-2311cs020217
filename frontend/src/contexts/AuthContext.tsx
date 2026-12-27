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

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [slowStart, setSlowStart] = useState(false)
  const [authError, setAuthError] = useState('')

  const refreshUser = async () => {
    const token = getToken()
    if (!token) {
      setUser(null)
      setAuthError('')
      setSlowStart(false)
      setLoading(false)
      return
    }

    setLoading(true)
    setAuthError('')
    setSlowStart(false)
    const slowTimer = window.setTimeout(() => setSlowStart(true), 3500)

    try {
      let me: User | null = null
      let lastErr: any = null
      // Retry once automatically on transient cold-start timeouts / 502 / 503
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          me = await apiFetch<User>('/api/auth/me', { timeoutMs: 50_000 })
          break
        } catch (err: any) {
          lastErr = err
          const isAuthRejection =
            err instanceof ApiError && (err.status === 401 || err.status === 403)
          if (isAuthRejection || attempt === 1) throw err
          setSlowStart(true)
          await new Promise((r) => window.setTimeout(r, 2000))
        }
      }
      if (!me) throw lastErr || new Error('Unable to verify session.')
      setUser(me)
      setAuthError('')
    } catch (err: any) {
      // Only clear saved login on real auth rejection (401/403).
      // Keep the token on cold-start timeouts or 502/503/network glitches so users can simply retry!
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setToken(null)
        setUser(null)
        setAuthError('')
      } else {
        setAuthError(
          err?.message ||
            'Unable to reach the server right now. It may still be waking up — please retry.'
        )
      }
    } finally {
      window.clearTimeout(slowTimer)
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
    setUser(res.user)
    setAuthError('')
    return res.user
  }

  const logout = () => {
    setToken(null)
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
