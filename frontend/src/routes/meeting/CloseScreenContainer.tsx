import { useState } from 'react'
import { CloseScreenPage, type FollowUpSlot } from '@/meeting/CloseScreenPage'
import { bookFollowUp, saveFeedback } from '@/services/demoSessionApi'
import { errorText, firstName } from '@/routes/adapters'

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface CloseScreenContainerProps {
  sessionId: string
  joinKey: string
  clientName: string
  productName: string
  failed: boolean
  /** Real free times from GET /follow-up, fetched while the demo was live (empty if no calendar). */
  slots: string[]
  slotsLoading: boolean
}

/** The delivered close screen. "Finish" stores the feedback and, if a time was picked, books a real calendar event. */
export function CloseScreenContainer(p: CloseScreenContainerProps) {
  const [rating, setRating] = useState<0 | 1 | 2 | 3 | 4 | 5>(0)
  const [email, setEmail] = useState('')
  const [emailError, setEmailError] = useState<string | null>(null)
  const [slotId, setSlotId] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  const slots: FollowUpSlot[] = p.slots.map((s) => ({ id: s, startsAt: s }))

  async function submit() {
    if (submitting) return
    const recap = email.trim()
    if (recap && !EMAIL.test(recap)) return setEmailError('Enter a valid email address, or leave it empty.')
    setEmailError(null)
    setSubmitError(null)
    setSubmitting(true)
    try {
      if (rating || recap) await saveFeedback(p.sessionId, p.joinKey, { rating: rating || undefined, recapEmail: recap || undefined })
      if (slotId) await bookFollowUp(p.sessionId, p.joinKey, slotId)
      setSubmitted(true)
    } catch (error) {
      setSubmitError(errorText(error, 'Could not save that. Please try again.'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <CloseScreenPage
      clientFirstName={firstName(p.clientName)}
      productName={p.productName}
      summary={p.failed ? 'The demo stopped early because of a problem on our side. The team can see what happened and will follow up.' : `You explored ${p.productName} with MetaMate. The team can see what you asked and will pick it up from here.`}
      slots={slots}
      slotsLoading={p.slotsLoading}
      selectedSlotId={slotId}
      onSelectSlot={setSlotId}
      email={email}
      onEmailChange={setEmail}
      emailError={emailError}
      rating={rating}
      onRate={setRating}
      onSubmit={() => void submit()}
      submitting={submitting}
      submitError={submitError}
      submitted={submitted}
      onRequestAnother={() => window.location.assign('/')}
    />
  )
}
