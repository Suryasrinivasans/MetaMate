import { ChevronRight, Copy, Check, Send, TriangleAlert, Clock, Users, Sparkles, MessageSquare, ArrowRight, Star } from 'lucide-react'
import { Button } from '@/common/components/Button'
import { Avatar } from '@/common/components/Avatar'
import { Orb } from '@/common/components/Orb'
import { Pill } from '@/common/components/Pill'
import { ErrorState } from '@/common/components/ErrorState'
import { Skeleton, LoadingRegion } from '@/common/components/Skeleton'
import { LineArt } from '@/common/components/LineArt'
import { DotNumber } from '@/admin/analytics/components/DotNumber'
import type { Tone } from '@/common/lib/types'
import '@/admin/admin.css'

export interface TimelineEvent { minute: number; label: string; by: 'ai' | 'human' }
export interface QuestionItem { text: string; topic: string; answeredBy: 'ai' | 'human' }

export interface CallDetail {
  id: string
  title: string
  dateLabel: string
  productName: string
  productTone: Tone
  outcome: string
  rating: 0 | 1 | 2 | 3 | 4 | 5
  summary: string
  nextStep: string
  clientName: string
  clientCompany: string
  clientEmail: string
  durationMin: number
  pagesShown: number
  /** Teammate pulled in, with when they joined and left (minutes from start). */
  teammate: { name: string; role: string; joinedAt: number; leftAt: number; topic: string } | null
  timeline: TimelineEvent[]
  questions: QuestionItem[]
  interests: string[]
  confusion: string[]
}

export interface CallDetailPageProps {
  call: CallDetail | null
  loading: boolean
  error: string | null
  onRetry: () => void
  /** Breadcrumb trail; the last item is the current page. */
  crumbs: { label: string; onClick?: () => void }[]
  onCopySummary: () => void
  onCopyFollowUp: () => void
  onMarkDone: () => void
  followUpDone: boolean
}

export function CallDetailPage(p: CallDetailPageProps) {
  return (
    <div className="mm-page">
      <nav className="mm-crumbs" aria-label="Breadcrumb"><ol>{p.crumbs.map((c, i) => (
        <li key={i}>{i > 0 && <ChevronRight size={14} aria-hidden />}{c.onClick && i < p.crumbs.length - 1 ? <button type="button" onClick={c.onClick}>{c.label}</button> : <span aria-current={i === p.crumbs.length - 1 ? 'page' : undefined}>{c.label}</span>}</li>
      ))}</ol></nav>
      {p.loading ? <LoadingRegion label="Loading call"><div className="mm-col" style={{ gap: 16 }}><Skeleton height={52} width={360} /><Skeleton height={220} radius={22} /><Skeleton height={240} radius={22} /></div></LoadingRegion>
        : p.error ? <ErrorState message={p.error} onRetry={p.onRetry} />
        : !p.call ? <ErrorState title="Call not found" message="It may have been deleted." onRetry={p.onRetry} />
        : <Detail {...p} call={p.call} />}
    </div>
  )
}

function Detail(p: CallDetailPageProps & { call: CallDetail }) {
  const c = p.call
  const D = Math.max(1, c.durationMin)
  const humanMin = c.teammate ? Math.max(0, c.teammate.leftAt - c.teammate.joinedAt) : 0
  return (
    <>
      <header className="mm-cd__head">
        <span className="mm-cd__logo"><LineArt tone={c.productTone} name={c.productName} cols={22} /></span>
        <div className="mm-grow" style={{ minWidth: 0 }}><span className="mm-fine">{c.dateLabel} · {c.productName}</span><h1 className="mm-h2 mm-truncate" title={c.title}>{c.title}</h1></div>
        {c.rating > 0 && <span className="mm-row" style={{ gap: 2 }} aria-label={`Rated ${c.rating} of 5`}>{Array.from({ length: c.rating }, (_, i) => <Star key={i} size={16} className="mm-star" aria-hidden />)}</span>}
        <Pill tone="live" dot={false}>{c.outcome}</Pill>
      </header>
      <div className="mm-cd__bento">
        <section className="mm-cd__box mm-cd__b8 mm-cd__brief" aria-label="Summary">
          <div className="mm-row"><Orb size={34} label="" /><div className="mm-grow"><b>MetaMate</b><span className="mm-fine" style={{ display: 'block' }}>Call summary · {c.durationMin} min</span></div><span className="mm-pill mm-pill--ai"><Sparkles size={12} aria-hidden /> AI summary</span></div>
          <p className="mm-cd__summary">{c.summary}</p>
          <div className="mm-row" style={{ gap: 8, flexWrap: 'wrap' }}><Button size="sm" variant="secondary" icon={<Copy size={14} />} onClick={p.onCopySummary}>Copy summary</Button></div>
        </section>
        <section className="mm-cd__box mm-cd__b4" aria-label="Next step">
          <b>Next step</b>
          <div className="mm-cd__next"><div className="mm-row" style={{ alignItems: 'flex-start' }}><span className="mm-cd__nic" aria-hidden><Send size={16} /></span><div className="mm-grow"><b>{c.nextStep}</b><span className="mm-fine" style={{ display: 'block' }}>{c.clientEmail} · suggested by MetaMate</span></div></div>
            {c.confusion.length > 0 && <span className="mm-cd__warn"><TriangleAlert size={13} aria-hidden /> Clear up: {c.confusion.join(', ')}</span>}
            <div className="mm-row" style={{ gap: 8 }}><Button size="sm" variant="dark" onClick={p.onCopyFollowUp}>Copy follow-up</Button><Button size="sm" variant="secondary" icon={p.followUpDone ? <Check size={14} /> : undefined} onClick={p.onMarkDone} disabled={p.followUpDone}>{p.followUpDone ? 'Done' : 'Mark done'}</Button></div></div>
        </section>
        <section className="mm-cd__box mm-cd__b3 mm-cd__tile mm-cd__tile--1" aria-label={`Duration ${D} minutes`}><div className="mm-row"><span className="mm-cd__tp">Duration</span><span className="mm-grow" /><Clock size={16} aria-hidden /></div><DotNumber value={D} /><span className="mm-cd__tb">{c.pagesShown} pages shown</span></section>
        <section className="mm-cd__box mm-cd__b3 mm-cd__tile mm-cd__tile--2" aria-label={`Human help ${humanMin} minutes`}><div className="mm-row"><span className="mm-cd__tp">Human help</span><span className="mm-grow" /><Users size={16} aria-hidden /></div><DotNumber value={humanMin} /><span className="mm-cd__tb">{c.teammate ? `${c.teammate.name.split(' ')[0]} joined` : 'MetaMate only'}</span></section>
        <section className="mm-cd__box mm-cd__b6" aria-label="Call timeline">
          <div className="mm-row"><div className="mm-grow"><b>Call timeline</b><span className="mm-fine" style={{ display: 'block' }}>{c.timeline.length} moments · {D} min</span></div><span className="mm-cd__lg"><i className="is-ai" />MetaMate</span>{c.teammate && <span className="mm-cd__lg"><i className="is-human" />{c.teammate.name.split(' ')[0]}</span>}</div>
          <ol className="mm-cd__events">{c.timeline.map((e, i) => <li key={i} className={`is-${e.by}`}><span className="mm-mono">{e.minute}m</span>{e.label}</li>)}</ol>
          <div className="mm-cd__axis" aria-hidden>{c.teammate && <span style={{ left: `${(c.teammate.joinedAt / D) * 100}%`, width: `${Math.max(2, (humanMin / D) * 100)}%` }} />}</div>
          {c.teammate ? <div className="mm-cd__hand"><span className="mm-mono mm-cd__ht">{c.teammate.joinedAt}m</span><span className="mm-grow"><b>Handoff: {c.teammate.name} joined</b><span className="mm-fine" style={{ display: 'block' }}>For {c.teammate.topic} · {c.teammate.role}</span></span><Orb size={22} label="" /><ArrowRight size={14} aria-hidden /><Avatar name={c.teammate.name} size={22} /></div>
            : <div className="mm-cd__hand"><Orb size={22} label="" /><b className="mm-grow">No handoff: MetaMate answered everything</b></div>}
        </section>
        <section className="mm-cd__box mm-cd__b6" aria-label="Questions asked">
          <div><b>Questions asked</b><span className="mm-fine" style={{ display: 'block' }}>{c.questions.length} asked · {c.questions.filter((q) => q.answeredBy === 'human').length} handed off</span></div>
          {c.questions.length ? <ul className="mm-cd__qs">{c.questions.map((q, i) => (
            <li key={i}><span className={`mm-cd__qck ${q.answeredBy === 'human' ? 'is-human' : ''}`} aria-hidden><MessageSquare size={11} /></span><span className="mm-grow mm-col" style={{ gap: 0, minWidth: 0 }}><b className="mm-cd__qt">{q.text}</b><span className="mm-fine">{q.answeredBy === 'human' ? `${c.teammate?.name.split(' ')[0] ?? 'A teammate'} answered` : 'Answered by MetaMate'} · {q.topic}</span></span><Pill tone={q.answeredBy === 'human' ? 'live' : 'done'} dot={false}>{q.answeredBy === 'human' ? 'Handed off' : 'Answered'}</Pill></li>
          ))}</ul> : <p className="mm-caption">No questions: MetaMate ran the full tour.</p>}
          <div className="mm-cd__sig"><div><span className="mm-fine">INTERESTED IN</span><div className="mm-row" style={{ gap: 6, flexWrap: 'wrap' }}>{c.interests.map((t) => <span key={t} className="mm-pill mm-pill--neutral">{t}</span>)}</div></div>
            <div><span className="mm-fine">CONFUSION</span><div className="mm-row" style={{ gap: 6, flexWrap: 'wrap' }}>{c.confusion.length ? c.confusion.map((t) => <span key={t} className="mm-pill mm-pill--busy">{t}</span>) : <span className="mm-caption">None</span>}</div></div></div>
        </section>
      </div>
    </>
  )
}
