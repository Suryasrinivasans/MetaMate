import { Sparkles, ArrowLeft, ChevronRight, Link2, Copy, Mail, Clock, Users, Video, CalendarPlus, Loader2, CalendarX2 } from 'lucide-react'
import type { Tone } from '@/common/lib/types'
import { Button } from '@/common/components/Button'
import { Input } from '@/common/components/Input'
import { LineArt } from '@/common/components/LineArt'
import { Skeleton } from '@/common/components/Skeleton'
import { ErrorState } from '@/common/components/ErrorState'
import { OrbitStage } from '@/request/components/OrbitStage'
import { fmtTime, fmtWeekday, fmtDateLong, addMinutes, plural } from '@/common/lib/format'
import '@/request/request.css'

export type RequestStage = 'form' | 'thinking' | 'slots' | 'booking' | 'done'

export interface RequestFormValues { name: string; email: string; company: string; productId: string | null; message: string }
export interface ProductOption { id: string; name: string; tone: Tone; logoUrl?: string; onCallCount: number }
/** Completed agent steps, in order (max 4 before slots are offered). */
export interface AgentStepResult { title: string; detail?: string }
export interface SlotOption { id: string; startsAt: string; onCallCount: number }
export interface BookingResult { productName: string; startsAt: string; durationMin: number; joinUrl: string; email: string; onCallCount: number }

export interface RequestDemoPageProps {
  products: ProductOption[]
  productsLoading: boolean
  productsError: string | null
  onRetryProducts: () => void

  form: RequestFormValues
  onFormChange: (patch: Partial<RequestFormValues>) => void
  fieldErrors: Partial<Record<'name' | 'email' | 'company' | 'message', string>>

  stage: RequestStage
  steps: AgentStepResult[]
  /** Product the agent matched (shown on the product cards). */
  matchedProductId: string | null
  slots: SlotOption[]
  booking: BookingResult | null
  /** Agent or booking failure; shown in the panel with a retry. */
  agentError: string | null

  onSubmit: () => void
  onPickSlot: (slotId: string) => void
  pickedSlotId: string | null
  onRetry: () => void
  onReset: () => void
  onOpenDemo: () => void
  onAddToCalendar: () => void
  onCopyLink: () => void
}

export function RequestDemoPage(p: RequestDemoPageProps) {
  const locked = p.stage !== 'form'
  return (
    <div className="mm-rq">
      <div className="mm-rq__form">
        <div className="mm-rq__head">
          <h1 className="mm-h2">Book a live demo</h1>
          <p className="mm-caption">Tell us a little about you and what you want to see. MetaMate finds a time with the right team and books it for you.</p>
        </div>
        <hr className="mm-rq__div" />
        <Section n={1} title="Your details">
          <div className="mm-rq__grid">
            <Input label="Full name" value={p.form.name} onChange={(e) => p.onFormChange({ name: e.target.value })} disabled={locked} error={p.fieldErrors.name} autoComplete="name" />
            <Input label="Company" value={p.form.company} onChange={(e) => p.onFormChange({ company: e.target.value })} disabled={locked} error={p.fieldErrors.company} autoComplete="organization" />
            <Input className="mm-rq__span" label={<>Work email <span className="mm-fine" style={{ fontWeight: 400 }}>· your join link goes here</span></>} type="email" value={p.form.email} onChange={(e) => p.onFormChange({ email: e.target.value })} disabled={locked} error={p.fieldErrors.email} autoComplete="email" />
          </div>
        </Section>
        <hr className="mm-rq__div" />
        <Section n={2} title="Choose a product" optional>
          {p.productsLoading ? <div className="mm-rq__prods">{[0, 1, 2, 3].map((i) => <Skeleton key={i} height={56} radius={16} />)}</div>
            : p.productsError ? <ErrorState title="Couldn't load products" message={p.productsError} onRetry={p.onRetryProducts} />
            : (
              <div className="mm-rq__prods" role="radiogroup" aria-label="Product">
                <ProductCard auto selected={!p.form.productId} disabled={locked} onSelect={() => p.onFormChange({ productId: null })}
                  title="Let MetaMate pick" sub={!p.form.productId && p.matchedProductId && locked ? `Picked ${p.products.find((x) => x.id === p.matchedProductId)?.name ?? ''}` : 'Based on what you tell us'} />
                {p.products.map((pr) => {
                  const matched = locked && !p.form.productId && p.matchedProductId === pr.id
                  return <ProductCard key={pr.id} product={pr} selected={p.form.productId === pr.id} matched={matched} disabled={locked}
                    onSelect={() => p.onFormChange({ productId: pr.id })} title={pr.name} sub={matched ? 'Matched by MetaMate' : `${plural(pr.onCallCount, 'specialist')} on call`} />
                })}
              </div>
            )}
        </Section>
        <hr className="mm-rq__div" />
        <Section n={3} title="What would you like to see?" grow>
          <label className="mm-sr-only" htmlFor="mm-rq-msg">What would you like to see?</label>
          <textarea id="mm-rq-msg" className="mm-textarea mm-rq__msg" value={p.form.message} disabled={locked} aria-invalid={p.fieldErrors.message ? true : undefined}
            onChange={(e) => p.onFormChange({ message: e.target.value })}
            placeholder={p.form.productId ? `What should the ${p.products.find((x) => x.id === p.form.productId)?.name ?? ''} demo focus on?` : 'e.g. how reporting works for a 40-store retailer'} />
          {p.fieldErrors.message ? <span className="mm-field__error">{p.fieldErrors.message}</span> : <span className="mm-fine">MetaMate tailors the demo to this{!p.form.productId ? ' and uses it to pick the product' : ''}.</span>}
        </Section>
        {p.stage === 'form'
          ? <Button className="mm-rq__go" icon={<Sparkles size={17} />} onClick={p.onSubmit} disabled={p.productsLoading}>Request demo</Button>
          : <Button className="mm-rq__go" variant="secondary" icon={<ArrowLeft size={15} />} onClick={p.onReset} disabled={p.stage === 'booking'}>Start a new request</Button>}
      </div>
      <AgentPanel {...p} />
    </div>
  )
}

function Section({ n, title, optional, grow, children }: { n: number; title: string; optional?: boolean; grow?: boolean; children: React.ReactNode }) {
  return (
    <section className={`mm-rq__sec ${grow ? 'is-grow' : ''}`} aria-labelledby={`mm-rq-s${n}`}>
      <h2 id={`mm-rq-s${n}`} className="mm-rq__lab"><span className="mm-rq__num" aria-hidden>{n}</span>{title}{optional && <span className="mm-fine" style={{ fontWeight: 400 }}>optional</span>}</h2>
      {children}
    </section>
  )
}

function ProductCard({ product, auto, title, sub, selected, matched, disabled, onSelect }: { product?: ProductOption; auto?: boolean; title: string; sub: string; selected: boolean; matched?: boolean; disabled: boolean; onSelect: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={selected} className={`mm-pc ${selected ? 'is-on' : ''} ${matched ? 'is-match' : ''}`} disabled={disabled} onClick={onSelect}>
      <span className={`mm-pc__logo ${auto ? 'is-auto' : ''}`}>{auto ? <Sparkles size={20} aria-hidden /> : product && <LineArt tone={product.tone} name={product.name} logoUrl={product.logoUrl} cols={18} />}</span>
      <span className="mm-grow"><b className="mm-truncate" title={title}>{title}</b><span className="mm-truncate">{sub}</span></span>
      {(selected || matched) && <span className={`mm-pc__ck ${matched && !selected ? 'is-match' : ''}`} aria-hidden>{matched && !selected ? <Sparkles size={11} /> : '✓'}</span>}
    </button>
  )
}

function AgentPanel(p: RequestDemoPageProps) {
  const done = p.stage === 'done'
  const idx = p.stage === 'form' ? -1 : p.stage === 'thinking' ? p.steps.length : p.stage === 'slots' ? 3 : p.stage === 'booking' ? 4 : 5
  const last = p.steps[p.steps.length - 1]
  const cap = p.stage === 'form' ? { n: '05', t: 'steps, fully automatic', s: 'Reads your request, matches the product, checks the team’s calendars, offers times and books it.' }
    : p.stage === 'thinking' ? (last ? { n: `0${p.steps.length}`, t: last.title, s: last.detail ?? '' } : { n: '01', t: 'Reading your request…', s: 'Working out what you want to see' })
    : p.stage === 'slots' ? { n: '04', t: p.slots.length ? 'Pick a time' : 'No times this week', s: p.slots.length ? `${p.slots.length} times that work for the team` : 'The team is fully booked' }
    : { n: '05', t: 'Booking and sending your invite', s: 'Adding it to the team calendars' }
  return (
    <aside className={`mm-rq__agent ${done ? 'is-done' : ''}`} aria-label="AI scheduling" aria-live="polite">
      <div className="mm-row">
        <div className="mm-grow"><b>AI scheduling</b><div className="mm-fine">{p.stage === 'form' ? 'Ready when you are' : p.stage === 'thinking' ? 'Working on it…' : p.stage === 'slots' ? 'Pick a time' : p.stage === 'booking' ? 'Booking…' : 'Scheduled by AI'}</div></div>
        <span className={`mm-pill ${done ? 'mm-pill--done' : 'mm-pill--ai'}`}>{done ? '✓ Done' : <><Sparkles size={12} aria-hidden /> Fully automatic</>}</span>
      </div>
      <OrbitStage activeStep={idx} busy={p.stage === 'thinking' || p.stage === 'booking'} done={done} />
      {p.agentError ? <ErrorState title="Scheduling hit a snag" message={p.agentError} onRetry={p.onRetry} /> : (
        <>
          {!done && (
            <div className="mm-rq__cap" key={cap.n + cap.t}>
              <span className="mm-rq__capn" aria-hidden>{cap.n}</span>
              <div className="mm-grow"><b>{cap.t}</b><span className="mm-fine mm-rq__caps">{cap.s}</span></div>
              {(p.stage === 'thinking' || p.stage === 'booking') && <Loader2 className="mm-spin" size={20} aria-label="Working" />}
            </div>
          )}
          {(p.stage === 'slots' || p.stage === 'booking') && (p.slots.length ? (
            <div className="mm-rq__slots" role="radiogroup" aria-label="Available times">
              {p.slots.map((s) => (
                <button key={s.id} type="button" role="radio" aria-checked={p.pickedSlotId === s.id} className={`mm-rq__slot ${p.pickedSlotId === s.id ? 'is-on' : ''}`} disabled={p.stage === 'booking'} onClick={() => p.onPickSlot(s.id)}>
                  <span className="mm-rq__day"><b>{fmtWeekday(s.startsAt)}</b><span>{new Date(s.startsAt).getDate()}</span></span>
                  <span className="mm-grow"><b>{fmtTime(s.startsAt)} – {fmtTime(addMinutes(s.startsAt, 30))}</b><span className="mm-fine">{fmtDateLong(s.startsAt)} · {plural(s.onCallCount, 'specialist')} on call</span></span>
                  {p.pickedSlotId === s.id && p.stage === 'booking' ? <Loader2 className="mm-spin" size={18} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
                </button>
              ))}
            </div>
          ) : (
            <div className="mm-rq__none"><CalendarX2 size={20} aria-hidden /><span>No open times in the next 7 working days. MetaMate will email you as soon as one opens.</span></div>
          ))}
          {done && p.booking && <Booked b={p.booking} {...p} />}
        </>
      )}
    </aside>
  )
}

function Booked({ b, form, onOpenDemo, onAddToCalendar, onCopyLink }: RequestDemoPageProps & { b: BookingResult }) {
  return (
    <div className="mm-rq__done">
      <div className="mm-rq__doneh"><h2 className="mm-h3">You're booked, {form.name.split(' ')[0]}!</h2><span className="mm-fine">Scheduled by AI · no one had to lift a finger</span></div>
      <div className="mm-rq__ticket">
        <div className="mm-rq__ttop">
          <span className="mm-rq__day mm-rq__day--ok"><b>{fmtWeekday(b.startsAt)}</b><span>{new Date(b.startsAt).getDate()}</span></span>
          <span className="mm-grow"><b className="mm-truncate" title={b.productName}>{b.productName}</b><span className="mm-fine">{fmtDateLong(b.startsAt)} · {fmtTime(b.startsAt)} – {fmtTime(addMinutes(b.startsAt, b.durationMin))}</span></span>
          <span className="mm-pill mm-pill--done" style={{ flex: 'none' }}>{b.durationMin} min</span>
        </div>
        <div className="mm-rq__tlink"><Link2 size={14} aria-hidden /><code className="mm-truncate" title={b.joinUrl}>{b.joinUrl.replace(/^https?:\/\//, '')}</code><Button size="sm" variant="secondary" icon={<Copy size={14} />} onClick={onCopyLink}>Copy</Button></div>
      </div>
      <div className="mm-rq__stats">
        <div><span aria-hidden><Mail size={15} /></span><b>Invite sent</b><em className="mm-truncate" title={b.email}>{b.email}</em></div>
        <div><span aria-hidden><Clock size={15} /></span><b>Reminders on</b><em>24 h · 15 min before</em></div>
        <div><span aria-hidden><Users size={15} /></span><b>Team on call</b><em>{plural(b.onCallCount, 'specialist')}</em></div>
      </div>
      <div className="mm-rq__btns"><Button icon={<Video size={16} />} onClick={onOpenDemo}>Open my demo link</Button><Button variant="secondary" icon={<CalendarPlus size={16} />} onClick={onAddToCalendar}>Add to calendar</Button></div>
    </div>
  )
}
