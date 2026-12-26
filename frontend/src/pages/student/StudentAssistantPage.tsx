import React, { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  BookOpen,
  Bot,
  History,
  MessageSquare,
  Plus,
  Send,
  Sparkles,
  Trash2,
  User,
  X,
} from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type {
  AssistantMessage,
  Course,
  Material,
  StudentAssistantChatResponse,
  StudentAssistantThreadDetail,
  StudentAssistantThreadSummary,
} from '../../types'
import { Alert, Breadcrumb, LoadingSpinner } from '../../components/UI'
import { MarkdownView } from '../../components/MarkdownView'

const STARTER_PROMPTS = [
  'Explain this topic in simple words with an example.',
  'Summarize the key formulas and definitions from my notes.',
  'Quiz me with 3 short practice questions.',
  'Help me improve my weakest topics (<50%).',
]

function makeWelcomeMessage(topic: string): AssistantMessage {
  return {
    role: 'assistant',
    content: topic
      ? `Let's strengthen **${topic}**! Ask me to explain the tricky parts, summarize your notes, or quiz you with practice questions.`
      : "Hi! I'm your **AI Study Assistant**. Pick one of your enrolled courses (or a specific chapter note) above, and ask me anything — explanations, summaries, examples, or practice questions. Every chat is saved automatically so you can revisit it anytime!",
  }
}

function formatRelativeDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const diffMs = now.getTime() - date.getTime()
  const diffMin = Math.floor(diffMs / 60000)
  if (diffMin < 1) return 'Just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHrs = Math.floor(diffMin / 60)
  if (diffHrs < 24 && date.getDate() === now.getDate()) {
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  }
  const yesterday = new Date(now)
  yesterday.setDate(now.getDate() - 1)
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' })
}

export function StudentAssistantPage() {
  const [searchParams] = useSearchParams()
  const paramCourseId = searchParams.get('course_id') || ''
  const paramMaterialId = searchParams.get('material_id') || ''
  const paramTopic = searchParams.get('topic') || ''

  const [courses, setCourses] = useState<Course[]>([])
  const [materials, setMaterials] = useState<Material[]>([])
  const [threads, setThreads] = useState<StudentAssistantThreadSummary[]>([])
  const [activeThreadId, setActiveThreadId] = useState<number | null>(null)
  const [courseId, setCourseId] = useState(paramCourseId)
  const [materialId, setMaterialId] = useState(paramMaterialId)
  const [messages, setMessages] = useState<AssistantMessage[]>([makeWelcomeMessage(paramTopic)])
  const [input, setInput] = useState(
    paramTopic
      ? `I scored below 50% in ${paramTopic}. Explain the key concepts simply and give me 2 practice questions.`
      : ''
  )
  const [sending, setSending] = useState(false)
  const [loading, setLoading] = useState(true)
  const [threadLoading, setThreadLoading] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [error, setError] = useState('')
  const [sources, setSources] = useState<string[]>([])
  const [weakTopics, setWeakTopics] = useState<string[]>([])
  const bottomRef = useRef<HTMLDivElement | null>(null)

  const refreshThreads = async () => {
    try {
      const tList = await apiFetch<StudentAssistantThreadSummary[]>('/api/assistant/student/threads')
      setThreads(tList)
      return tList
    } catch {
      return []
    }
  }

  useEffect(() => {
    Promise.all([
      apiFetch<Course[]>('/api/courses'),
      apiFetch<Material[]>('/api/materials'),
      apiFetch<StudentAssistantThreadSummary[]>('/api/assistant/student/threads').catch(() => []),
    ])
      .then(([cList, mList, tList]) => {
        setCourses(cList)
        setMaterials(mList)
        setThreads(tList)
        if (paramCourseId && cList.some((c) => String(c.id) === paramCourseId)) {
          setCourseId(paramCourseId)
        } else if (cList.length > 0 && !courseId) {
          setCourseId(String(cList[0].id))
        }
        if (paramMaterialId && mList.some((m) => String(m.id) === paramMaterialId)) {
          setMaterialId(paramMaterialId)
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  const filteredMaterials = materials.filter((m) => !courseId || String(m.course_id) === courseId)

  const startNewChat = () => {
    setActiveThreadId(null)
    setMessages([makeWelcomeMessage('')])
    setSources([])
    setWeakTopics([])
    setInput('')
    setError('')
    setHistoryOpen(false)
  }

  const openThread = async (threadId: number) => {
    if (sending) return
    setThreadLoading(true)
    setError('')
    setHistoryOpen(false)
    try {
      const detail = await apiFetch<StudentAssistantThreadDetail>(
        `/api/assistant/student/threads/${threadId}`
      )
      setActiveThreadId(detail.id)
      setCourseId(detail.course_id ? String(detail.course_id) : '')
      setMaterialId(detail.material_id ? String(detail.material_id) : '')
      setMessages(detail.messages.length > 0 ? detail.messages : [makeWelcomeMessage('')])
      const lastAi = [...detail.messages].reverse().find((m) => m.role === 'assistant')
      setSources(lastAi?.grounded_sources || [])
      setWeakTopics(lastAi?.weak_topics_referenced || [])
    } catch (err: any) {
      setError(err.message || 'Could not load saved chat.')
    } finally {
      setThreadLoading(false)
    }
  }

  const deleteThread = async (e: React.MouseEvent, threadId: number) => {
    e.stopPropagation()
    if (!confirm('Delete this saved chat?')) return
    try {
      await apiFetch(`/api/assistant/student/threads/${threadId}`, { method: 'DELETE' })
      setThreads((prev) => prev.filter((t) => t.id !== threadId))
      if (activeThreadId === threadId) {
        startNewChat()
      }
    } catch (err: any) {
      setError(err.message || 'Could not delete chat.')
    }
  }

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim()
    if (!content || sending) return
    setError('')

    const optimisticMsg: AssistantMessage = { role: 'user', content }
    setMessages((prev) => [...prev, optimisticMsg])
    if (textOverride === undefined) setInput('')
    setSending(true)

    try {
      const res = await apiFetch<StudentAssistantChatResponse>('/api/assistant/student/chat', {
        method: 'POST',
        body: JSON.stringify({
          thread_id: activeThreadId,
          course_id: courseId ? Number(courseId) : null,
          material_id: materialId ? Number(materialId) : null,
          message: content,
        }),
      })
      setActiveThreadId(res.thread_id)
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          grounded_sources: res.grounded_sources,
          weak_topics_referenced: res.weak_topics_referenced,
          created_at: res.created_at,
        },
      ])
      setSources(res.grounded_sources)
      setWeakTopics(res.weak_topics_referenced)
      await refreshThreads()
    } catch (err: any) {
      // Remove optimistic message and put the prompt back so the student can retry cleanly
      setMessages((prev) => {
        const idx = prev.lastIndexOf(optimisticMsg)
        return idx === -1 ? prev : [...prev.slice(0, idx), ...prev.slice(idx + 1)]
      })
      if (textOverride === undefined) setInput(content)
      setError(err.message || 'AI Study Assistant is temporarily unavailable.')
    } finally {
      setSending(false)
    }
  }

  if (loading) return <LoadingSpinner label="Opening your AI Study Assistant..." />

  const activeThreadTitle =
    activeThreadId !== null ? threads.find((t) => t.id === activeThreadId)?.title : null

  return (
    <div className="space-y-4 h-[calc(100vh-110px)] min-h-[560px] flex flex-col">
      {/* Header + Course Context Selectors */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <Breadcrumb items={[{ label: 'Dashboard', to: '/student' }, { label: 'AI Study Assistant' }]} />
          <h1 className="text-2xl font-bold text-navy flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-amberbrand-dark" /> AI Study Assistant
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Grounded in your enrolled course notes and weak topics. Chats are saved automatically (paused during active timed exams).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            className="btn-secondary py-2 px-3 text-xs lg:hidden"
          >
            <History className="h-3.5 w-3.5" /> Chats ({threads.length})
          </button>
          <select
            value={courseId}
            onChange={(e) => {
              setCourseId(e.target.value)
              setMaterialId('')
            }}
            className="input-field py-2 text-xs sm:w-44"
          >
            <option value="">All Enrolled Courses</option>
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.title}
              </option>
            ))}
          </select>
          <select
            value={materialId}
            onChange={(e) => setMaterialId(e.target.value)}
            className="input-field py-2 text-xs sm:w-48"
          >
            <option value="">All Chapter Notes</option>
            {filteredMaterials.map((m) => (
              <option key={m.id} value={m.id}>
                {m.title}
              </option>
            ))}
          </select>
          <button onClick={startNewChat} className="btn-amber py-2 px-3 text-xs">
            <Plus className="h-3.5 w-3.5" /> New Chat
          </button>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      {/* Two-Pane Layout: Saved Chats Sidebar + Main Chat */}
      <div className="flex-1 min-h-0 flex gap-4 relative">
        {/* Saved Chats Sidebar */}
        <aside
          className={`${
            historyOpen
              ? 'fixed inset-y-4 left-4 z-40 w-72 flex shadow-2xl'
              : 'hidden lg:flex lg:w-72'
          } card shrink-0 flex-col overflow-hidden bg-white`}
        >
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-100">
            <div className="flex items-center gap-2 min-w-0">
              <History className="h-4 w-4 text-navy shrink-0" />
              <h2 className="text-sm font-bold text-navy truncate">Saved Chats</h2>
              <span className="rounded-full bg-navy-50 px-2 py-0.5 text-[10px] font-semibold text-navy">
                {threads.length}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={startNewChat}
                className="rounded-lg p-1.5 text-navy hover:bg-navy-50 transition"
                title="Start a new chat"
              >
                <Plus className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
                title="Close chats panel"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1">
            {threads.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-500 space-y-1.5">
                <MessageSquare className="h-6 w-6 mx-auto text-slate-300" />
                <p className="font-medium text-slate-600">No saved chats yet</p>
                <p>Ask your first question and your conversation will appear here automatically.</p>
              </div>
            ) : (
              threads.map((t) => {
                const isActive = t.id === activeThreadId
                return (
                  <div
                    key={t.id}
                    onClick={() => openThread(t.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') openThread(t.id)
                    }}
                    className={`group rounded-xl px-3 py-2.5 cursor-pointer transition border ${
                      isActive
                        ? 'bg-navy-50/90 border-navy/20 border-l-4 border-l-amberbrand'
                        : 'border-transparent hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-semibold text-navy line-clamp-2 leading-snug">
                        {t.title}
                      </p>
                      <button
                        type="button"
                        onClick={(e) => deleteThread(e, t.id)}
                        className="opacity-70 lg:opacity-0 lg:group-hover:opacity-100 rounded-md p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition shrink-0"
                        title="Delete chat"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-[10px] text-slate-500">
                      <span className="rounded bg-white border border-slate-200 px-1.5 py-0.5 font-medium text-slate-600 truncate">
                        {t.course_code || 'All courses'}
                      </span>
                      <span className="shrink-0">{formatRelativeDate(t.updated_at)}</span>
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </aside>

        {/* Backdrop for mobile history drawer */}
        {historyOpen && (
          <div
            className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
            onClick={() => setHistoryOpen(false)}
          />
        )}

        {/* Main Chat Area */}
        <div className="card flex-1 min-w-0 flex flex-col overflow-hidden">
          {(activeThreadTitle || sources.length > 0 || weakTopics.length > 0) && (
            <div className="px-4 py-2.5 border-b border-slate-100 bg-slate-50/60 flex flex-wrap items-center gap-2 text-[11px]">
              {activeThreadTitle && (
                <span className="font-semibold text-navy truncate max-w-[260px]">
                  {activeThreadTitle}
                </span>
              )}
              {sources.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-navy-50 px-2.5 py-0.5 text-navy font-medium">
                  <BookOpen className="h-3 w-3" /> Grounded in: {sources.slice(0, 2).join(', ')}
                  {sources.length > 2 ? ` +${sources.length - 2}` : ''}
                </span>
              )}
              {weakTopics.map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-amberbrand-light border border-amberbrand/50 px-2.5 py-0.5 font-medium text-navy"
                >
                  Focus: {t} (&lt;50%)
                </span>
              ))}
            </div>
          )}

          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
            {threadLoading ? (
              <LoadingSpinner label="Loading saved conversation..." />
            ) : (
              messages.map((m, i) => {
                const isUser = m.role === 'user'
                return (
                  <div key={m.id ?? i} className={`flex items-start gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                        isUser ? 'bg-navy text-white' : 'bg-amberbrand text-navy-dark'
                      }`}
                    >
                      {isUser ? <User className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                    </div>
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                        isUser
                          ? 'bg-navy text-white rounded-tr-sm whitespace-pre-wrap'
                          : 'bg-slate-50 border border-slate-200 text-slate-800 rounded-tl-sm'
                      }`}
                    >
                      {isUser ? m.content : <MarkdownView content={m.content} />}
                    </div>
                  </div>
                )
              })
            )}
            {sending && (
              <div className="flex items-start gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amberbrand text-navy-dark">
                  <Bot className="h-4 w-4" />
                </div>
                <div className="rounded-2xl rounded-tl-sm bg-slate-50 border border-slate-200 px-4 py-3 text-xs text-slate-500 animate-pulse">
                  Thinking with your course notes...
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Starter Prompts */}
          {!activeThreadId && messages.length <= 1 && !sending && (
            <div className="px-4 pb-2 flex flex-wrap gap-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => sendMessage(prompt)}
                  className="rounded-full border border-navy/20 bg-navy-50/60 px-3 py-1.5 text-xs font-medium text-navy hover:bg-navy-50 transition"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault()
              sendMessage()
            }}
            className="border-t border-slate-100 p-3 sm:p-4 bg-white flex gap-2"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask a question about your course, notes, or weak topics..."
              className="input-field flex-1"
              disabled={sending}
            />
            <button type="submit" disabled={sending || !input.trim()} className="btn-primary shrink-0 px-4">
              <Send className="h-4 w-4" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
