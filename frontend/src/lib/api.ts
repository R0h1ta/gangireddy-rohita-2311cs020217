const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')

export const TOKEN_KEY = 'aistudylab_token'

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function setToken(token: string | null) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token)
  } else {
    localStorage.removeItem(TOKEN_KEY)
  }
}

export class ApiError extends Error {
  status: number
  isTimeout?: boolean
  isNetwork?: boolean
  constructor(
    message: string,
    status: number,
    opts?: { isTimeout?: boolean; isNetwork?: boolean }
  ) {
    super(message)
    this.status = status
    this.isTimeout = opts?.isTimeout
    this.isNetwork = opts?.isNetwork
  }
}

export interface ApiFetchOptions extends RequestInit {
  timeoutMs?: number
}

/** Fires a silent health ping so a sleeping server wakes up while the user reads the login page. */
export function wakeBackend(): void {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 55_000)
  fetch(`${API_BASE}/api/health`, { method: 'GET', signal: controller.signal })
    .catch(() => {})
    .finally(() => window.clearTimeout(timer))
}

export async function apiFetch<T>(
  path: string,
  options: ApiFetchOptions = {}
): Promise<T> {
  const { timeoutMs = 60_000, signal: externalSignal, ...fetchOpts } = options
  const token = getToken()
  const headers = new Headers(fetchOpts.headers || {})

  if (!(fetchOpts.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json')
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const controller = new AbortController()
  let timedOut = false
  const timer = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  if (externalSignal) {
    if (externalSignal.aborted) controller.abort()
    else externalSignal.addEventListener('abort', () => controller.abort(), { once: true })
  }

  let res: Response
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...fetchOpts,
      headers,
      signal: controller.signal,
    })
  } catch (err: any) {
    if (timedOut || err?.name === 'AbortError') {
      throw new ApiError(
        'The server is taking longer than usual to wake up. Please wait a few seconds and try again.',
        504,
        { isTimeout: true }
      )
    }
    throw new ApiError(
      'Unable to reach the server right now. It may still be starting up — please try again in a moment.',
      0,
      { isNetwork: true }
    )
  } finally {
    window.clearTimeout(timer)
  }

  if (res.status === 204) {
    return undefined as T
  }

  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = text
  }

  if (!res.ok) {
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      const serverDetail =
        data && typeof data === 'object' && typeof data.detail === 'string'
          ? data.detail
          : null
      throw new ApiError(
        serverDetail ||
          'The server is waking up or temporarily unavailable. Please try again in a few seconds.',
        res.status,
        { isNetwork: true }
      )
    }

    let detail = `Request failed (${res.status})`
    if (data && typeof data === 'object' && 'detail' in data) {
      const rawDetail = data.detail
      if (typeof rawDetail === 'string') {
        detail = rawDetail
      } else if (Array.isArray(rawDetail)) {
        detail = rawDetail
          .map((item: any) => {
            if (typeof item === 'string') return item
            if (item && typeof item === 'object' && 'msg' in item) return String(item.msg)
            return JSON.stringify(item)
          })
          .filter(Boolean)
          .join(' · ')
      } else if (rawDetail != null) {
        detail = JSON.stringify(rawDetail)
      }
    }
    throw new ApiError(detail, res.status)
  }

  return data as T
}

export async function downloadWithAuth(path: string, fallbackFilename: string) {
  const token = getToken()
  const headers = new Headers()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  const res = await fetch(`${API_BASE}${path}`, { headers })
  if (!res.ok) {
    throw new ApiError(`Download failed (${res.status})`, res.status)
  }
  const blob = await res.blob()
  const disposition = res.headers.get('Content-Disposition') || ''
  const match = disposition.match(/filename="?([^"]+)"?/)
  let filename = match ? match[1] : fallbackFilename
  const contentType = (res.headers.get('Content-Type') || blob.type || '').toLowerCase()
  if (contentType.includes('application/pdf') && !filename.toLowerCase().endsWith('.pdf')) {
    filename = filename.replace(/\.[^.]+$/, '') + '.pdf'
  }

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
