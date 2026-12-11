import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import type { TranscriptLine } from '@/common/lib/types'
import { IconButton } from '@/common/components/IconButton'

export interface TranscriptPanelProps {
  lines: TranscriptLine[]
  /** The line currently being spoken, shown with a live cursor. */
  live?: TranscriptLine | null
  title?: string
  onClose?: () => void
  variant?: 'light' | 'dark'
  maxHeight?: number | string
}

export function TranscriptPanel({ lines, live, title = 'Live transcription', onClose, variant = 'light', maxHeight }: TranscriptPanelProps) {
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => { const el = list.current; if (el) el.scrollTop = el.scrollHeight }, [lines.length, live?.text])
  return (
    <section className={`mm-transcript mm-transcript--${variant}`} aria-label={title}>
      <div className="mm-row"><h3 className="mm-transcript__title mm-grow">{title}</h3>{onClose && <IconButton label="Close transcript" icon={<X size={16} />} size="sm" plain onClick={onClose} />}</div>
      <div ref={list} className="mm-transcript__list" style={{ maxHeight }} role="log" aria-live="polite">
        {lines.length === 0 && !live && <p className="mm-caption">The conversation will appear here.</p>}
        {lines.map((l) => <Line key={l.id} l={l} />)}
        {live && <Line l={live} live />}
      </div>
    </section>
  )
}

function Line({ l, live }: { l: TranscriptLine; live?: boolean }) {
  return (
    <div className={`mm-tline mm-tline--${l.speaker} ${live ? 'mm-tline--live' : ''}`}>
      <span className="mm-tline__who">{l.name}</span>
      <p>{l.text}{live && <span className="mm-cursor" aria-hidden />}</p>
    </div>
  )
}
