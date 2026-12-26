import React, { useRef, useState } from 'react'
import Editor from '@monaco-editor/react'
import {
  Clock,
  Download,
  FolderOpen,
  History,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
} from 'lucide-react'
import { apiFetch } from '../../lib/api'
import type { IdeRunResult } from '../../types'
import { Alert, Modal } from '../../components/UI'

const DEFAULT_CODE = `# LearnLens Python 3 IDE
# Write any Python script below and click Run!

name = input().strip() or "Learner"
nums = [2, 4, 6, 8, 10]
print(f"Hello, {name}!")
print("Sum:", sum(nums))
print("Squares:", [x * x for x in nums])
`

interface RunHistoryItem {
  id: number
  code: string
  stdin: string
  stdout: string
  stderr: string
  status: string
  ms: number
  at: string
}

export function StudentIdePage() {
  const [code, setCode] = useState(DEFAULT_CODE)
  const [stdinText, setStdinText] = useState('Rohita\n')
  const [stdout, setStdout] = useState('')
  const [stderr, setStderr] = useState('')
  const [status, setStatus] = useState<string | null>(null)
  const [execMs, setExecMs] = useState<number | null>(null)
  const [running, setRunning] = useState(false)
  const [error, setError] = useState('')
  const [fullscreen, setFullscreen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [history, setHistory] = useState<RunHistoryItem[]>([])

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  const handleRun = async () => {
    if (running) return
    setRunning(true)
    setError('')
    try {
      const res = await apiFetch<IdeRunResult>('/api/codespace/ide/run', {
        method: 'POST',
        body: JSON.stringify({ source_code: code, stdin_text: stdinText }),
      })
      setStdout(res.stdout)
      setStderr(res.stderr)
      setStatus(res.status)
      setExecMs(res.execution_ms)
      setHistory((prev) => [
        {
          id: Date.now(),
          code,
          stdin: stdinText,
          stdout: res.stdout,
          stderr: res.stderr,
          status: res.status,
          ms: res.execution_ms,
          at: new Date().toLocaleTimeString(),
        },
        ...prev.slice(0, 14),
      ])
    } catch (err: any) {
      setError(err.message || 'Execution failed')
    } finally {
      setRunning(false)
    }
  }

  const handleOpenFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setCode(String(reader.result || ''))
    reader.readAsText(file)
    e.target.value = ''
  }

  const handleSaveFile = () => {
    const blob = new Blob([code], { type: 'text/x-python' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'main.py'
    document.body.appendChild(a)
    a.click()
    a.remove()
    URL.revokeObjectURL(url)
  }

  const handleReset = () => {
    setCode(DEFAULT_CODE)
    setStdinText('Rohita\n')
    setStdout('')
    setStderr('')
    setStatus(null)
    setExecMs(null)
  }

  return (
    <div className={fullscreen ? 'fixed inset-0 z-50 bg-surface p-4 flex flex-col gap-3' : 'space-y-4'}>
      {/* Toolbar (Matches MeritCurve IDE toolbar, styled in Navy + Amber) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <input ref={fileInputRef} type="file" accept=".py,.txt" className="hidden" onChange={handleOpenFile} />
          <button onClick={() => fileInputRef.current?.click()} className="btn-primary py-2 px-3.5 text-xs">
            <FolderOpen className="h-3.5 w-3.5" /> Open File
          </button>
          <button onClick={handleSaveFile} className="btn-primary py-2 px-3.5 text-xs">
            <Download className="h-3.5 w-3.5" /> Save File
          </button>
          <button onClick={handleRun} disabled={running} className="btn-amber py-2 px-4 text-xs">
            <Play className="h-3.5 w-3.5" /> {running ? 'Running...' : 'Run'}
          </button>
          <button onClick={handleReset} className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700 transition">
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
          <button onClick={() => setHistoryOpen(true)} className="inline-flex items-center gap-1.5 rounded-xl bg-slate-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition">
            <History className="h-3.5 w-3.5" /> History ({history.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-navy">
            Python 3 (Sandboxed)
          </span>
          <button
            onClick={() => setFullscreen((f) => !f)}
            className="btn-primary py-2 px-2.5"
            title={fullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {fullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {error && <Alert type="error" message={error} onDismiss={() => setError('')} />}

      {/* Source Editor */}
      <div className={`rounded-2xl border border-slate-300 bg-[#1e1e1e] overflow-hidden shadow-sm flex flex-col ${fullscreen ? 'flex-1 min-h-0' : 'h-[430px]'}`}>
        <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between">
          <span className="text-xs font-bold text-navy">Source</span>
          {execMs !== null && (
            <span className={`inline-flex items-center gap-1 text-[11px] font-semibold ${status === 'ok' ? 'text-emerald-700' : 'text-rose-600'}`}>
              <Clock className="h-3 w-3" /> {status?.toUpperCase()} · {execMs} ms
            </span>
          )}
        </div>
        <div className="flex-1 min-h-0">
          <Editor
            height="100%"
            defaultLanguage="python"
            theme="vs-dark"
            value={code}
            onChange={(val) => setCode(val ?? '')}
            options={{
              minimap: { enabled: false },
              fontSize: 13.5,
              automaticLayout: true,
              scrollBeyondLastLine: false,
              tabSize: 4,
              padding: { top: 10 },
            }}
          />
        </div>
      </div>

      {/* Bottom Split Input / Output */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-slate-300 bg-[#1e1e1e] overflow-hidden flex flex-col h-44">
          <div className="bg-white border-b border-slate-200 px-4 py-1.5 text-xs font-bold text-navy">
            Input (stdin)
          </div>
          <textarea
            value={stdinText}
            onChange={(e) => setStdinText(e.target.value)}
            placeholder="Enter custom input for input()..."
            className="flex-1 w-full bg-[#1e1e1e] p-3 font-mono text-xs text-slate-100 placeholder-slate-500 focus:outline-none resize-none"
          />
        </div>

        <div className="rounded-2xl border border-slate-300 bg-[#1e1e1e] overflow-hidden flex flex-col h-44">
          <div className="bg-white border-b border-slate-200 px-4 py-1.5 text-xs font-bold text-navy">
            Output
          </div>
          <pre className="flex-1 overflow-auto p-3 font-mono text-xs whitespace-pre-wrap">
            {stdout && <span className="text-emerald-300">{stdout}</span>}
            {stderr && <span className="text-rose-400">{stderr}</span>}
            {!stdout && !stderr && <span className="text-slate-500">Click Run to see program output here...</span>}
          </pre>
        </div>
      </div>

      <Modal open={historyOpen} title="Run History" onClose={() => setHistoryOpen(false)} maxWidth="max-w-xl">
        {history.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">No runs yet. Click <strong>Run</strong> to record history.</p>
        ) : (
          <div className="space-y-2 max-h-80 overflow-y-auto">
            {history.map((h) => (
              <button
                key={h.id}
                onClick={() => {
                  setCode(h.code)
                  setStdinText(h.stdin)
                  setStdout(h.stdout)
                  setStderr(h.stderr)
                  setStatus(h.status)
                  setExecMs(h.ms)
                  setHistoryOpen(false)
                }}
                className="w-full text-left rounded-xl border border-slate-200 p-3 hover:bg-slate-50 transition"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className={`font-bold uppercase ${h.status === 'ok' ? 'text-emerald-700' : 'text-rose-600'}`}>{h.status}</span>
                  <span className="text-slate-500">{h.at} · {h.ms} ms</span>
                </div>
                <pre className="mt-1 text-[11px] text-slate-600 truncate font-mono">{h.code.split('\n')[0]}</pre>
              </button>
            ))}
          </div>
        )}
      </Modal>
    </div>
  )
}
