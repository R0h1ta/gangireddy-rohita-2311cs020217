import React, { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  HelpCircle,
  MessageSquare,
  Play,
  Radio,
  Send,
  Square,
  Trash2,
  Video,
} from 'lucide-react'
import { apiFetch } from '../lib/api'
import { useAuth } from '../contexts/AuthContext'
import type { LiveClassItem, LiveClassMessage } from '../types'
import { Alert, LoadingSpinner } from '../components/UI'

type ChatFilter = 'all' | 'questions' | 'unanswered'

export function LiveClassRoomPage() {
  const { classId } = useParams<{ classId: string }>()
  const { user } = useAuth()

  const [lc, setLc] = useState<LiveClassItem | null>(null)
  const [messages, setMessages] = useState<LiveClassMessage[]>([])
  const [filter, setFilter] = useState<ChatFilter>('all')
  const [input, setInput] = useState('')
  const [isQuestion, setIsQuestion] = useState(user?.role === 'student')
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const lastIdRef = useRef(0)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  const backPath =
    user?.role === 'admin'
      ? '/admin/live-classes'
      : user?.role === 'instructor'
      ? '/instructor/live-classes'
      : '/student/live-classes'

  const loadInitial = async () => {
    if (!classId) return
    try {
      const [cls, msgs] = await Promise.all([
        apiFetch<LiveClassItem>(`/api/live-classes/${classId}`),
        apiFetch<LiveClassMessage[]>(`/api/live-classes/${classId}/messages?after_id=0`),
      ])
      setLc(cls)
      setMessages(msgs)
      if (msgs.length > 0) lastIdRef.current = msgs[msgs.length - 1].id
    } catch (err: any) {
      setError(err.message || 'Could not load live class.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadInitial()
  }, [classId])

  // Real-time Q&A chat polling (resilient on Render free tier behind HTTP proxies)
  useEffect(() => {
    if (!classId || !lc) return
    const timer = window.setInterval(async () => {
      try {
        const [newMsgs, freshCls] = await Promise.all([
          apiFetch<LiveClassMessage[]>(`/api/live-classes/${classId}/messages?after_id=${lastIdRef.current}`),
          apiFetch<LiveClassItem>(`/api/live-classes/${classId}`),
        ])
        setLc(freshCls)
        if (newMsgs.length > 0) {
          lastIdRef.current = newMsgs[newMsgs.length - 1].id
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id))
            const unique = newMsgs.filter((m) => !seen.has(m.id))
            return unique.length > 0 ? [...prev, ...unique] : prev
          })
        }
      } catch {
        // Silent retry on next poll tick
      }
    }, 2500)
    return () => window.clearInterval(timer)
  }, [classId, Boolean(lc)])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!classId || !input.trim() || sending) return
    setSending(true)
    setError('')
    try {
      const msg = await apiFetch<LiveClassMessage>(`/api/live-classes/${classId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
          content: input.trim(),
          is_question: user?.role === 'student' ? isQuestion : false,
        }),
      })
      setInput('')
      lastIdRef.current = Math.max(lastIdRef.current, msg.id)
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]))
    } catch (err: any) {
      setError(err.message || 'Could not send message.')
    } finally {
      setSending(false)
    }
  }

  const toggleAnswered = async (msg: LiveClassMessage) => {
    if (!classId) return
    try {
      const updated = await apiFetch<LiveClassMessage>(
        `/api/live-classes/${classId}/messages/${msg.id}/answered`,
        { method: 'PATCH' }
      )
      setMessages((prev) => prev.map((m) => (m.id === msg.id ? updated : m)))
    } catch (err: any) {
      setError(err.message || 'Could not update question status.')
    }
  }

  const deleteMsg = async (msg: LiveClassMessage) => {
    if (!classId) return
    try {
      await apiFetch(`/api/live-classes/${classId}/messages/${msg.id}`, { method: 'DELETE' })
      setMessages((prev) => prev.filter((m) => m.id !== msg.id))
    } catch (err: any) {
      setError(err.message || 'Could not delete message.')
    }
  }

  const updateClassStatus = async (status: 'live' | 'ended') => {
    if (!classId) return
    try {
      const updated = await apiFetch<LiveClassItem>(`/api/live-classes/${classId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      })
      setLc(updated)
    } catch (err: any) {
      setError(err.message || 'Could not update status.')
    }
  }

  if (loading) return <LoadingSpinner label="Entering live classroom..." />
  if (!lc) {
    return (
      <div className="space-y-4">
        <Alert type="error" message={error || 'Live class not found.'} />
        <Link to={backPath} className="btn-secondary">
          <ArrowLeft className="h-4 w-4" /> Back to Live Classes
        </Link>
      </div>
    )
  }

  const visibleMessages = messages.filter((m) => {
    if (filter === 'questions') return m.is_question
    if (filter === 'unanswered') return m.is_question && !m.is_answered
    return true
  })
  const qCount = messages.filter((m) => m.is_question).length
  const unansweredCount = messages.filter((m) => m.is_question && !m.is_answered).length
  const displayNameParam = encodeURIComponent(user?.full_name || 'Learner')
  const jitsiSrc =
    lc.meeting_mode === 'jitsi'
      ? `${lc.meeting_url}#userInfo.displayName="${displayNameParam}"&config.prejoinPageEnabled=true`
      : ''

  return (
    <div className="space-y-4 flex flex-col lg:h-[calc(100vh-110px)] lg:min-h-[580px]">
      {/* Top Bar */}
      <div className="card px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link to={backPath} className="btn-secondary p-2 shrink-0" title="Back to Live Classes">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded bg-navy px-2 py-0.5 text-[10px] font-bold text-white">
                {lc.course_code}
              </span>
              {lc.status === 'live' ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white animate-pulse">
                  <Radio className="h-2.5 w-2.5" /> LIVE
                </span>
              ) : lc.status === 'ended' ? (
                <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                  Ended
                </span>
              ) : (
                <span className="rounded-full bg-amberbrand-light px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                  Scheduled
                </span>
              )}
            </div>
            <h1 className="text-sm sm:text-base font-bold text-navy truncate">{lc.title}</h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {lc.can_manage && lc.status !== 'live' && lc.status !== 'ended' && (
            <button onClick={() => updateClassStatus('live')} className="btn-amber py-1.5 px-3 text-xs">
              <Play className="h-3.5 w-3.5" /> Go Live
            </button>
          )}
          {lc.can_manage && lc.status === 'live' && (
            <button onClick={() => updateClassStatus('ended')} className="btn-secondary py-1.5 px-3 text-xs">
              <Square className="h-3.5 w-3.5" /> End Class
            </button>
          )}
          {lc.status !== 'ended' && (
            <a
              href={lc.meeting_url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-secondary py-1.5 px-3 text-xs"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open Video Tab
            </a>
          )}
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      {/* Main Split View: Video Room + Real-Time Q&A Chat */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Video / Meeting Panel */}
        <div className="lg:col-span-7 xl:col-span-8 card overflow-hidden flex flex-col min-h-[360px]">
          {lc.status === 'ended' ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-slate-50 space-y-3">
              <div className="rounded-2xl bg-slate-200 p-4 text-slate-600">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h2 className="text-lg font-bold text-navy">This live class has ended</h2>
              <p className="text-xs sm:text-sm text-slate-500 max-w-md">
                You can still review every question and instructor answer in the saved Q&amp;A chat on the right.
              </p>
            </div>
          ) : lc.meeting_mode === 'jitsi' ? (
            <iframe
              src={jitsiSrc}
              title={lc.title}
              className="w-full h-full min-h-[420px] border-0 bg-slate-900"
              allow="camera; microphone; fullscreen; display-capture; autoplay; clipboard-write"
              allowFullScreen
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-gradient-to-br from-navy via-navy-light to-slate-900 text-white space-y-4">
              <div className="rounded-2xl bg-white/10 p-4 border border-white/15">
                <Video className="h-10 w-10 text-amberbrand" />
              </div>
              <div className="space-y-1 max-w-md">
                <h2 className="text-xl font-bold">{lc.title}</h2>
                <p className="text-xs sm:text-sm text-white/75">
                  This class uses an external meeting link. Click below to join the video call in a new tab, and keep this page open for live Q&amp;A chat!
                </p>
              </div>
              <a
                href={lc.meeting_url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-amber px-6 py-3 text-sm"
              >
                <ExternalLink className="h-4 w-4" /> Join Meeting Now
              </a>
            </div>
          )}
        </div>

        {/* Live Q&A Chat Panel */}
        <div className="lg:col-span-5 xl:col-span-4 card flex flex-col overflow-hidden min-h-[440px]">
          <div className="px-4 py-3 border-b border-slate-100 space-y-2.5 bg-slate-50/70">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-navy flex items-center gap-1.5">
                <MessageSquare className="h-4 w-4 text-amberbrand-dark" /> Live Q&amp;A Chat
              </h2>
              <span className="text-[11px] text-slate-500 font-medium">
                {messages.length} msg{messages.length === 1 ? '' : 's'}
              </span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'all', label: `All (${messages.length})` },
                  { id: 'questions', label: `Questions (${qCount})` },
                  { id: 'unanswered', label: `Unanswered (${unansweredCount})` },
                ] as Array<{ id: ChatFilter; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition border ${
                    filter === tab.id
                      ? 'bg-navy text-white border-navy'
                      : 'bg-white text-slate-600 border-slate-200 hover:border-navy/30'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
            {visibleMessages.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                {filter === 'all'
                  ? 'No messages yet. Ask a question or say hello!'
                  : 'No messages match this filter.'}
              </div>
            ) : (
              visibleMessages.map((m) => {
                const isHost = m.sender_role === 'instructor' || m.sender_role === 'admin'
                return (
                  <div
                    key={m.id}
                    className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                      isHost
                        ? 'bg-navy-50/80 border-navy/20'
                        : m.is_question && !m.is_answered
                        ? 'bg-amberbrand-light/40 border-amberbrand/50'
                        : 'bg-white border-slate-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        <span className="font-bold text-navy truncate">{m.sender_name}</span>
                        {isHost && (
                          <span className="rounded bg-navy px-1.5 py-0.5 text-[9px] font-bold uppercase text-amberbrand">
                            {m.sender_role === 'admin' ? 'Admin' : 'Teacher'}
                          </span>
                        )}
                        {m.is_question && (
                          <span
                            className={`inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                              m.is_answered
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amberbrand text-navy-dark'
                            }`}
                          >
                            {m.is_answered ? (
                              <>
                                <CheckCircle2 className="h-2.5 w-2.5" /> Answered
                              </>
                            ) : (
                              <>
                                <HelpCircle className="h-2.5 w-2.5" /> Question
                              </>
                            )}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {new Date(m.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                      </span>
                    </div>

                    <p className="text-slate-800 leading-relaxed whitespace-pre-wrap break-words">{m.content}</p>

                    {lc.can_manage && (
                      <div className="flex items-center justify-end gap-2 pt-1">
                        {m.is_question && (
                          <button
                            type="button"
                            onClick={() => toggleAnswered(m)}
                            className="text-[10px] font-semibold text-navy hover:underline"
                          >
                            {m.is_answered ? 'Reopen Question' : 'Mark Answered'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => deleteMsg(m)}
                          className="text-slate-400 hover:text-rose-600"
                          title="Delete message"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    )}
                  </div>
                )
              })
            )}
            <div ref={bottomRef} />
          </div>

          <form onSubmit={sendMessage} className="border-t border-slate-100 p-3 bg-white space-y-2">
            {user?.role === 'student' && (
              <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isQuestion}
                  onChange={(e) => setIsQuestion(e.target.checked)}
                  className="rounded"
                />
                <HelpCircle className="h-3.5 w-3.5 text-amberbrand-dark" /> Mark as Question (highlights for teacher)
              </label>
            )}
            <div className="flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  user?.role === 'student' && isQuestion
                    ? 'Ask your question for the teacher...'
                    : 'Write a message...'
                }
                className="input-field py-2 text-xs flex-1"
                disabled={sending}
              />
              <button type="submit" disabled={sending || !input.trim()} className="btn-primary py-2 px-3">
                <Send className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
