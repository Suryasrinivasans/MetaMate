import { useState, type FormEvent } from 'react'
import { Star } from 'lucide-react'
import { GlassOrb } from '@/components/mm/Orb'
import { saveFeedback } from '@/services/demoSessionApi'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Prospect wrap-up. The rating and recap address are stored on the session (as a feedback event)
 * for the team; MetaMate does not send recap emails or book follow-ups yet, and says so.
 */
export default function CloseScreen({
  sessionId,
  joinKey,
  productName,
  failed,
  failureReason,
}: {
  sessionId: string
  joinKey: string | null
  productName: string
  failed: boolean
  failureReason: string | null
}) {
  const [rating, setRating] = useState(0)
  const [email, setEmail] = useState('')
  const [comment, setComment] = useState('')
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!joinKey || state !== 'idle') return
    const recapEmail = email.trim()
    if (recapEmail && !EMAIL.test(recapEmail)) return setError('Enter a valid email address, or leave it empty.')
    if (!rating && !recapEmail && !comment.trim()) return setError('Add a rating, an email or a comment first.')
    setError(null)
    setState('saving')
    try {
      await saveFeedback(sessionId, joinKey, { rating: rating || undefined, recapEmail: recapEmail || undefined, comment: comment.trim() || undefined })
      setState('saved')
    } catch (err) {
      setState('idle')
      setError(err instanceof Error ? err.message : 'Could not save your feedback.')
    }
  }

  return (
    <div className="hero" style={{ minHeight: 'calc(100vh - 60px)', justifyContent: 'center' }}>
      <GlassOrb size={96} label="MetaMate" />
      <h1 className="h1">{failed ? 'The demo stopped early' : 'Thanks for joining'}</h1>
      <p className="h3 mut" style={{ fontWeight: 400, maxWidth: 520 }}>
        {failed
          ? `Something went wrong on our side${failureReason ? `: ${failureReason}` : ''}. The team can see what happened and will follow up.`
          : `That’s the end of your ${productName} demo. The team can see what you asked and will pick it up from here.`}
      </p>

      {joinKey && !failed && state !== 'saved' && (
        <form className="mm-close-form" onSubmit={submit}>
          <fieldset className="row" style={{ gap: 4, justifyContent: 'center', border: 0, padding: 0 }}>
            <legend className="cap mut" style={{ width: '100%', textAlign: 'center', marginBottom: 6 }}>
              How was the demo?
            </legend>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" className={'mm-star' + (n <= rating ? ' on' : '')} aria-label={`${n} star${n > 1 ? 's' : ''}`} aria-pressed={n <= rating} onClick={() => setRating(n)}>
                <Star size={26} fill={n <= rating ? 'currentColor' : 'none'} />
              </button>
            ))}
          </fieldset>
          <label htmlFor="mm-recap" className="sr-only">
            Email for the recap
          </label>
          <input id="mm-recap" className="inp" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email for the recap (optional)" maxLength={320} />
          <label htmlFor="mm-comment" className="sr-only">
            Anything else?
          </label>
          <textarea id="mm-comment" className="inp" rows={2} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Anything else the team should know? (optional)" maxLength={2000} />
          {error && (
            <p className="mm-field-error" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn" disabled={state === 'saving'}>
            {state === 'saving' ? 'Sending…' : 'Send to the team'}
          </button>
          <p className="fine mut">The team receives this with your demo notes. Automatic recap emails aren’t switched on yet.</p>
          <div className="mm-unavailable">
            <span className="cap">Book a follow-up</span>
            <span className="fine mut">Picking a follow-up slot here is coming soon; the team will reach out instead.</span>
          </div>
        </form>
      )}
      {state === 'saved' && (
        <p className="pill ok" role="status">
          Thanks, the team has your feedback
        </p>
      )}
      <p className="fine mut">You can close this tab.</p>
    </div>
  )
}
