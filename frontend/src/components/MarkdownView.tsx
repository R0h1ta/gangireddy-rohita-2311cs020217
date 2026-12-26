import React from 'react'

/**
 * Lightweight, zero-dependency, XSS-safe Markdown renderer built strictly with React elements.
 * Supports headings (#/##/###), bold, italic, inline code, fenced code blocks, tables,
 * callout blockquotes, bullet & numbered lists, and horizontal rules.
 */
function renderInline(text: string): React.ReactNode[] {
  const tokens = text.split(/(\[[^\]]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g)
  return tokens.map((tok, i) => {
    const linkMatch = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/)
    if (linkMatch) {
      return (
        <a
          key={i}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-navy underline decoration-amberbrand decoration-2 underline-offset-2 hover:text-navy-light transition"
        >
          {linkMatch[1]} ↗
        </a>
      )
    }
    if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
      return (
        <strong key={i} className="font-semibold text-navy">
          {tok.slice(2, -2)}
        </strong>
      )
    }
    if (tok.startsWith('`') && tok.endsWith('`') && tok.length > 2) {
      return (
        <code
          key={i}
          className="rounded-md bg-navy-50 px-1.5 py-0.5 font-mono text-[0.85em] font-medium text-navy"
        >
          {tok.slice(1, -1)}
        </code>
      )
    }
    if (tok.startsWith('*') && tok.endsWith('*') && tok.length > 2) {
      return (
        <em key={i} className="italic text-slate-700">
          {tok.slice(1, -1)}
        </em>
      )
    }
    return <React.Fragment key={i}>{tok}</React.Fragment>
  })
}

export function MarkdownView({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, '\n').split('\n')
  const blocks: React.ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]
    const trimmed = line.trim()

    if (!trimmed) {
      i++
      continue
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      i++ // skip closing fence
      blocks.push(
        <div key={`code-${i}`} className="my-3 overflow-hidden rounded-xl border border-slate-800 bg-slate-900">
          {lang && (
            <div className="border-b border-slate-800 px-3.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              {lang}
            </div>
          )}
          <pre className="overflow-x-auto p-3.5 font-mono text-xs leading-relaxed text-emerald-200">
            {codeLines.join('\n')}
          </pre>
        </div>
      )
      continue
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`hr-${i}`} className="my-4 border-slate-200" />)
      i++
      continue
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/)
    if (hMatch) {
      const level = hMatch[1].length
      const heading = hMatch[2]
      if (level === 1) {
        blocks.push(
          <h1 key={`h-${i}`} className="mt-5 mb-2 text-lg font-bold text-navy border-b border-slate-200 pb-1.5">
            {renderInline(heading)}
          </h1>
        )
      } else if (level === 2) {
        blocks.push(
          <h2 key={`h-${i}`} className="mt-5 mb-2 flex items-center gap-2 text-base font-bold text-navy">
            <span className="h-4 w-1 rounded-full bg-amberbrand shrink-0" />
            <span>{renderInline(heading)}</span>
          </h2>
        )
      } else {
        blocks.push(
          <h3 key={`h-${i}`} className="mt-4 mb-1.5 text-sm font-bold text-navy">
            {renderInline(heading)}
          </h3>
        )
      }
      i++
      continue
    }

    // Markdown Table
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|/.test(lines[i + 1].trim())) {
      const parseRow = (r: string) =>
        r
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim())
      const header = parseRow(trimmed)
      i += 2 // skip header + separator
      const rows: string[][] = []
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]))
        i++
      }
      blocks.push(
        <div key={`tbl-${i}`} className="my-3 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full text-xs sm:text-sm border-collapse">
            <thead className="bg-navy-50 text-left text-navy">
              <tr>
                {header.map((cell, ci) => (
                  <th key={ci} className="border-b border-slate-200 px-3 py-2 font-semibold">
                    {renderInline(cell)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {rows.map((row, ri) => (
                <tr key={ri} className="hover:bg-slate-50/70">
                  {row.map((cell, ci) => (
                    <td key={ci} className="px-3 py-2 text-slate-700 align-top">
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
      continue
    }

    // Blockquote / Exam Tip Callout
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = []
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''))
        i++
      }
      blocks.push(
        <blockquote
          key={`bq-${i}`}
          className="my-3 rounded-xl border-l-4 border-amberbrand bg-amberbrand-light/55 px-4 py-3 text-xs sm:text-sm text-slate-800 leading-relaxed space-y-1"
        >
          {quoteLines.map((ql, qi) => (
            <p key={qi}>{renderInline(ql)}</p>
          ))}
        </blockquote>
      )
      continue
    }

    // Bullet list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''))
        i++
      }
      blocks.push(
        <ul key={`ul-${i}`} className="my-2 list-disc space-y-1.5 pl-5 text-sm text-slate-700 leading-relaxed">
          {items.map((it, ii) => (
            <li key={ii}>{renderInline(it)}</li>
          ))}
        </ul>
      )
      continue
    }

    // Numbered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''))
        i++
      }
      blocks.push(
        <ol key={`ol-${i}`} className="my-2 list-decimal space-y-1.5 pl-5 text-sm text-slate-700 leading-relaxed">
          {items.map((it, ii) => (
            <li key={ii}>{renderInline(it)}</li>
          ))}
        </ol>
      )
      continue
    }

    // Normal paragraph
    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3}\s|```|>|[-*+]\s|\d+\.\s|\||-{3,}$|\*{3,}$)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim())
      i++
    }
    blocks.push(
      <p key={`p-${i}`} className="my-2 text-sm leading-relaxed text-slate-700">
        {renderInline(paraLines.join(' '))}
      </p>
    )
  }

  return <div className="space-y-0.5">{blocks}</div>
}
