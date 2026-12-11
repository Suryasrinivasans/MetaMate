import { Star, CalendarCheck, CircleCheck, Mail } from 'lucide-react'
import { Orb } from '@/common/components/Orb'
import { Button } from '@/common/components/Button'
import { Input } from '@/common/components/Input'
import { Skeleton } from '@/common/components/Skeleton'
import { Logo } from '@/common/components/Logo'
import { fmtWeekday, fmtTime, fmtDate } from '@/common/lib/format'
import '@/meeting/meeting.css'

export interface FollowUpSlot { id: string; startsAt: string }

export interface CloseScreenPageProps {
  clientFirstName: string
  productName: string
  /** One-line recap of what was covered. */
  summary: string
  slots: FollowUpSlot[]
  slotsLoading: boolean
  selectedSlotId: string | null
  onSelectSlot: (id: string | null) => void
  email: string
  onEmailChange: (v: string) => void
  emailError?: string | null
  rating: 0 | 1 | 2 | 3 | 4 | 5
  onRate: (r: 1 | 2 | 3 | 4 | 5) => void
  onSubmit: () => void
  submitting: boolean
  submitError: string | null
  /** After a successful submit, show the thank-you state. */
  submitted: boolean
  onRequestAnother: () => void
}

/** Wrap-up for the prospect: book a follow-up, confirm recap email, rate. (No analytics link here, by design.) */
export function CloseScreenPage(p: CloseScreenPageProps) {
  return (
    <div className="mm-lobby-page">
      <header className="mm-lobby-top"><Logo /></header>
      <main className="mm-close" id="mm-main">
        {p.submitted ? (
          <section className="mm-close__card mm-close__done" aria-live="polite">
            <Orb size={88} variant="green" label="" />
            <h1 className="mm-h2">Thank you, {p.clientFirstName}!</h1>
            <p className="mm-caption">{p.email ? `We’ve passed ${p.email} to the team for your recap.` : 'Your feedback was sent to the team.'}{p.selectedSlotId ? ' Your follow-up is booked and in your calendar.' : ''}</p>
            <Button variant="secondary" onClick={p.onRequestAnother}>Request another demo</Button>
          </section>
        ) : (
          <section className="mm-close__card">
            <div className="mm-row"><Orb size={48} label="" /><div className="mm-grow"><h1 className="mm-h2">Thanks, {p.clientFirstName}</h1><p className="mm-caption mm-break">That was your {p.productName} demo.</p></div></div>
            <p className="mm-close__summary">{p.summary}</p>

            <fieldset className="mm-close__block">
              <legend className="mm-label"><CalendarCheck size={15} aria-hidden /> Book a follow-up <span className="mm-fine">(optional)</span></legend>
              {p.slotsLoading ? <div className="mm-close__slots">{[0, 1, 2].map((i) => <Skeleton key={i} height={60} radius={14} />)}</div>
                : p.slots.length === 0 ? <p className="mm-caption">No follow-up times are open this week. The team will email you.</p>
                : <div className="mm-close__slots" role="radiogroup" aria-label="Follow-up times">
                    {p.slots.map((s) => (
                      <button key={s.id} type="button" role="radio" aria-checked={p.selectedSlotId === s.id} className={`mm-slot ${p.selectedSlotId === s.id ? 'is-on' : ''}`} onClick={() => p.onSelectSlot(p.selectedSlotId === s.id ? null : s.id)}>
                        <b>{fmtWeekday(s.startsAt)}</b><span>{fmtDate(s.startsAt)}</span><span>{fmtTime(s.startsAt)}</span>
                      </button>
                    ))}
                  </div>}
            </fieldset>

            <Input label={<><Mail size={14} aria-hidden /> Email for the recap</>} type="email" value={p.email} onChange={(e) => p.onEmailChange(e.target.value)} error={p.emailError} autoComplete="email" />

            <fieldset className="mm-close__block">
              <legend className="mm-label">How was the demo?</legend>
              <div className="mm-stars" role="radiogroup" aria-label="Rating">
                {([1, 2, 3, 4, 5] as const).map((r) => (
                  <button key={r} type="button" role="radio" aria-checked={p.rating === r} aria-label={`${r} star${r > 1 ? 's' : ''}`} className={r <= p.rating ? 'is-on' : ''} onClick={() => p.onRate(r)}>
                    <Star size={26} aria-hidden />
                  </button>
                ))}
              </div>
            </fieldset>

            {p.submitError && <p className="mm-field__error" role="alert">{p.submitError}</p>}
            <Button size="lg" block onClick={p.onSubmit} loading={p.submitting} icon={!p.submitting ? <CircleCheck size={18} /> : undefined}>{p.selectedSlotId ? 'Book and finish' : 'Finish'}</Button>
          </section>
        )}
      </main>
    </div>
  )
}
