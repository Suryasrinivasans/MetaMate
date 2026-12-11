import { useCallback, useEffect, useState } from 'react'
import type { FollowUpOptions } from '@metamate/shared'
import { Button } from '@/components/ui/button'
import { formatSlot } from '@/lib/format'
import { ApiClientError, isAbortError } from '@/services/apiClient'
import { bookFollowUp, getFollowUpOptions } from '@/services/escalationApi'

interface FollowUpSchedulerProps {
  sessionId: string
  joinKey: string
}

type View =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'options'; options: FollowUpOptions }
  | { kind: 'booked'; scheduledFor: string | null }

/**
 * Smallest real scheduling flow: free slots from the team calendar (backend free/busy), pick one,
 * book it. Confirmation is shown only after the backend created the calendar event.
 */
export default function FollowUpScheduler({ sessionId, joinKey }: FollowUpSchedulerProps) {
  const [view, setView] = useState<View>({ kind: 'loading' })
  const [selected, setSelected] = useState<string | null>(null)
  const [booking, setBooking] = useState(false)
  const [bookError, setBookError] = useState<string | null>(null)

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setView({ kind: 'loading' })
      try {
        const options = await getFollowUpOptions(sessionId, joinKey, signal)
        setView(options.booked ? { kind: 'booked', scheduledFor: null } : { kind: 'options', options })
        setSelected(null)
      } catch (error) {
        if (isAbortError(error)) return
        setView({ kind: 'error', message: error instanceof Error ? error.message : 'Could not load available times.' })
      }
    },
    [sessionId, joinKey],
  )

  useEffect(() => {
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [load])

  async function book() {
    if (!selected || booking) return
    setBooking(true)
    setBookError(null)
    try {
      const result = await bookFollowUp(sessionId, joinKey, selected)
      setView({ kind: 'booked', scheduledFor: result.scheduledFor })
    } catch (error) {
      const apiError = error instanceof ApiClientError ? error : null
      if (apiError?.code === 'FOLLOW_UP_EXISTS') {
        setView({ kind: 'booked', scheduledFor: null })
        return
      }
      setBookError(apiError?.message ?? 'Could not book that time.')
      if (apiError?.code === 'SLOT_UNAVAILABLE') void load()
    } finally {
      setBooking(false)
    }
  }

  const box = 'mt-3 rounded-md border bg-background/60 p-3'

  if (view.kind === 'loading') return <p className={box}>Checking the team's calendar…</p>
  if (view.kind === 'error') {
    return (
      <div className={box} role="alert">
        <p className="text-destructive">{view.message}</p>
        <Button size="sm" variant="outline" className="mt-2" onClick={() => void load()}>
          Try again
        </Button>
      </div>
    )
  }
  if (view.kind === 'booked') {
    return (
      <p className={box}>
        {view.scheduledFor
          ? `Booked for ${formatSlot(view.scheduledFor)}. A calendar invite was sent to your email.`
          : 'A follow-up is already booked for this demo. Check your email for the calendar invite.'}
      </p>
    )
  }

  const { options } = view
  if (!options.available) return <p className={box}>Online scheduling isn't available on this server yet.</p>
  if (options.slots.length === 0) return <p className={box}>There are no free times in the next week. Please ask MetaMate to have the team reach out.</p>

  return (
    <fieldset className={box}>
      <legend className="sr-only">Pick a follow-up time</legend>
      <p className="mb-2 font-medium">Pick a 30-minute follow-up</p>
      <div className="flex flex-wrap gap-2">
        {options.slots.map((slot) => (
          <Button key={slot} size="sm" type="button" variant={selected === slot ? 'default' : 'outline'} aria-pressed={selected === slot} onClick={() => setSelected(slot)}>
            {formatSlot(slot)}
          </Button>
        ))}
      </div>
      {bookError && (
        <p className="mt-2 text-destructive" role="alert">
          {bookError}
        </p>
      )}
      <Button size="sm" className="mt-3" onClick={() => void book()} disabled={!selected || booking}>
        {booking ? 'Booking…' : 'Book this time'}
      </Button>
    </fieldset>
  )
}
