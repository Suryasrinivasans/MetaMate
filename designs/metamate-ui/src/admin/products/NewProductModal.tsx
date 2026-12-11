import { Check, Loader2, Sparkles } from 'lucide-react'
import type { Tone } from '@/common/lib/types'
import { Modal } from '@/common/components/Modal'
import { Button } from '@/common/components/Button'
import { Input } from '@/common/components/Input'
import { LineArt } from '@/common/components/LineArt'

export const LEARN_STEPS = ['Opening the product in a secure browser', 'Signing in to the sandbox', 'Mapping the navigation', 'Learning features and flows', 'Building the knowledge base'] as const

export interface NewProductValues { name: string; url: string; tone: Tone }

export interface NewProductModalProps {
  open: boolean
  onClose: () => void
  values: NewProductValues
  onChange: (patch: Partial<NewProductValues>) => void
  errors: Partial<Record<'name' | 'url', string>>
  onSubmit: () => void
  submitting: boolean
  /** Server-driven learning progress after submit: index of the step in progress (0 to 4), 5 when done. null before submit. */
  learningStep: number | null
  /** Learning failed (e.g. URL unreachable). */
  learnError: string | null
  onRetry: () => void
  onDone: () => void
}

const TONES: Tone[] = ['ink', 'bone', 'orange', 'gray']

export function NewProductModal(p: NewProductModalProps) {
  const learning = p.learningStep !== null
  const done = p.learningStep === 5
  return (
    <Modal open={p.open} onClose={p.onClose} title={learning ? (done ? `${p.values.name} is ready` : `MetaMate is learning ${p.values.name}`) : 'New product'}
      description={learning ? (done ? 'Add your team and clients next. Demos book themselves from the request page.' : 'This takes a few minutes. You can close this window; we will email you when it is ready.') : 'MetaMate opens the product, learns it and can demo it live.'}
      footer={learning ? (done ? <Button onClick={p.onDone} icon={<Check size={16} />}>Open product</Button> : p.learnError ? <><Button variant="secondary" onClick={p.onClose}>Close</Button><Button onClick={p.onRetry}>Try again</Button></> : <Button variant="secondary" onClick={p.onClose}>Close, keep learning</Button>)
        : <><Button variant="secondary" onClick={p.onClose}>Cancel</Button><Button icon={<Sparkles size={16} />} onClick={p.onSubmit} loading={p.submitting}>Create product</Button></>}>
      {!learning ? (
        <>
          <div className="mm-np__head">
            <span className="mm-np__art"><LineArt tone={p.values.tone} name={p.values.name || 'New product'} /></span>
            <div className="mm-col mm-grow" style={{ gap: 12 }}>
              <Input label="Product name" value={p.values.name} onChange={(e) => p.onChange({ name: e.target.value })} error={p.errors.name} placeholder="Atlas HR" autoFocus />
              <Input label="Product URL" value={p.values.url} onChange={(e) => p.onChange({ url: e.target.value })} error={p.errors.url} placeholder="https://app.example.com" hint="A sandbox or demo account works best." inputMode="url" />
            </div>
          </div>
          <fieldset className="mm-np__tones"><legend className="mm-label">Tile colour</legend>
            {TONES.map((t) => <button key={t} type="button" aria-pressed={p.values.tone === t} aria-label={t} className={`mm-np__tone mm-np__tone--${t}`} onClick={() => p.onChange({ tone: t })} />)}
          </fieldset>
        </>
      ) : (
        <ol className="mm-np__steps" aria-live="polite">
          {LEARN_STEPS.map((s, i) => {
            const st = p.learnError && i === p.learningStep ? 'is-error' : done || i < (p.learningStep ?? 0) ? 'is-done' : i === p.learningStep ? 'is-active' : ''
            return <li key={s} className={st}><span className="mm-np__ck" aria-hidden>{st === 'is-done' ? <Check size={13} /> : st === 'is-active' ? <Loader2 size={13} className="mm-spin" /> : st === 'is-error' ? '!' : i + 1}</span>{s}{st === 'is-error' && <span className="mm-field__error"> · {p.learnError}</span>}</li>
          })}
        </ol>
      )}
    </Modal>
  )
}
