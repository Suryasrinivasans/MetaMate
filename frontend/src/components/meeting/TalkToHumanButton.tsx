import { useId, useState, type FormEvent } from 'react'
import { Headset } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

const DEFAULT_QUESTION = 'I would like to speak with someone from the team.'
const MAX_LENGTH = 1000

interface TalkToHumanButtonProps {
  /** Why the button is disabled (shown as its tooltip), or null when it can be used. */
  disabledReason: string | null
  /** Creates the real escalation. Rejects with a user-safe Error on failure. */
  onRequest: (question: string) => Promise<void>
}

/**
 * "Talk to a human" (prospect only). Asks for an optional short question, then calls the backend.
 * Disabled while a request is pending and while any hand-off is in progress; the backend also
 * rejects duplicates (409 ESCALATION_ACTIVE). Never creates any state itself.
 */
export default function TalkToHumanButton({ disabledReason, onRequest }: TalkToHumanButtonProps) {
  const [open, setOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fieldId = useId()
  const disabled = pending || disabledReason !== null

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    setPending(true)
    setError(null)
    try {
      await onRequest(question.trim() || DEFAULT_QUESTION)
      setOpen(false)
      setQuestion('')
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Could not reach the team.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        className="lk-button"
        onClick={() => {
          setError(null)
          setOpen((value) => !value)
        }}
        disabled={disabled && !open}
        title={disabledReason ?? undefined}
        aria-expanded={open}
      >
        <Headset className="size-4" aria-hidden="true" /> {pending ? 'Requesting…' : 'Talk to a human'}
      </button>
      {open && (
        <form
          onSubmit={(event) => void submit(event)}
          className="absolute bottom-full left-1/2 z-20 mb-2 w-80 -translate-x-1/2 space-y-2 rounded-lg border bg-background p-3 text-left text-sm text-foreground shadow-lg"
        >
          <label htmlFor={fieldId} className="font-medium">
            What would you like to ask? <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Textarea
            id={fieldId}
            value={question}
            maxLength={MAX_LENGTH}
            rows={3}
            placeholder="e.g. Can we get volume pricing for 200 seats?"
            onChange={(event) => setQuestion(event.target.value)}
            disabled={pending}
            autoFocus
          />
          {error && (
            <p className="text-destructive" role="alert">
              {error}
            </p>
          )}
          {disabledReason && !pending && <p className="text-muted-foreground">{disabledReason}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={disabled}>
              {pending ? 'Requesting…' : 'Request a teammate'}
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}
