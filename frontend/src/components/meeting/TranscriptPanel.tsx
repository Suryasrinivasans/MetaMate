import { useEffect, useRef } from 'react'
import type { ConversationMessage } from '@metamate/shared'
import { cn } from '@/lib/utils'

interface TranscriptPanelProps {
  messages: ConversationMessage[]
}

/** The meeting surface is always dark (LiveKit theme), so labels use light-on-dark tones; the prospect inherits the text colour. */
const SPEAKER_STYLE: Record<ConversationMessage['speaker'], string> = {
  PROSPECT: '',
  AGENT: 'text-orange-400',
  HUMAN: 'text-sky-400',
  SYSTEM: 'opacity-70',
}

function speakerLabel(message: ConversationMessage): string {
  if (message.speaker === 'AGENT') return 'MetaMate'
  if (message.speaker === 'HUMAN') return message.speakerName ? `${message.speakerName} (team)` : 'Teammate'
  if (message.speaker === 'SYSTEM') return 'System'
  return message.speakerName ?? 'Prospect'
}

const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })

/**
 * The stored conversation (what MetaMate heard and said, and teammates' lines when the backend
 * transcribed them). Lines come from the backend only; nothing here is generated. Follows new lines
 * unless the reader has scrolled up.
 */
export default function TranscriptPanel({ messages }: TranscriptPanelProps) {
  const listRef = useRef<HTMLOListElement>(null)
  const stickToBottom = useRef(true)

  useEffect(() => {
    const list = listRef.current
    if (list && stickToBottom.current) list.scrollTop = list.scrollHeight
  }, [messages.length])

  return (
    <section aria-labelledby="transcript-heading" className="flex min-h-48 flex-col rounded-lg border text-sm">
      <h2 id="transcript-heading" className="border-b px-3 py-2 font-medium">
        Transcript
      </h2>
      {messages.length === 0 ? (
        <p className="px-3 py-4 text-muted-foreground">The conversation will appear here.</p>
      ) : (
        <ol
          ref={listRef}
          aria-live="polite"
          className="max-h-72 space-y-2 overflow-y-auto px-3 py-2"
          onScroll={(event) => {
            const el = event.currentTarget
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
          }}
        >
          {messages.map((message) => (
            <li key={message.id}>
              <p className="flex items-baseline justify-between gap-2">
                <span className={cn('font-medium', SPEAKER_STYLE[message.speaker])}>{speakerLabel(message)}</span>
                <time className="shrink-0 text-xs text-muted-foreground" dateTime={message.timestamp}>
                  {time.format(new Date(message.timestamp))}
                </time>
              </p>
              <p className="whitespace-pre-wrap break-words">{message.text}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
