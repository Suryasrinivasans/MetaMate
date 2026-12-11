import type { HandoffBundle } from '@metamate/shared'

const sentence = (value: string) => value.charAt(0) + value.slice(1).toLowerCase()

/** Teammate's brief, built by the backend from the real transcript and pages shown. */
export default function HandoffBrief({ bundle, compact = false }: { bundle: HandoffBundle; compact?: boolean }) {
  const { context, escalation, prospect, productName } = bundle
  const pages = context.coveredPath.filter((p) => p.title || p.url)
  const recent = context.transcript.slice(compact ? -4 : -8)
  return (
    <div className="lvcard mm-brief" aria-label="Handoff brief">
      <div className="mm-brief-head">
        <span className="bh">Handoff brief</span>
        <span className="pill blue">{sentence(escalation.category)}</span>
      </div>
      <dl className="mm-brief-grid">
        <div>
          <dt className="fine mut">Prospect</dt>
          <dd>
            {prospect.name}
            {prospect.company ? ` · ${prospect.company}` : ''}
          </dd>
        </div>
        <div>
          <dt className="fine mut">Product</dt>
          <dd>{productName}</dd>
        </div>
      </dl>
      <div>
        <div className="fine mut">They asked</div>
        <p className="mm-brief-q">“{context.trigger}”</p>
      </div>
      {context.inferredInterest && (
        <div>
          <div className="fine mut">What they care about</div>
          <p className="trm">{context.inferredInterest}</p>
        </div>
      )}
      {!compact && pages.length > 0 && (
        <div>
          <div className="fine mut">Shown so far</div>
          <ol className="mm-brief-path">
            {pages.map((p, i) => (
              <li key={`${p.url ?? ''}-${i}`}>{p.title || p.url}</li>
            ))}
          </ol>
        </div>
      )}
      {recent.length > 0 && (
        <div>
          <div className="fine mut">Latest conversation</div>
          <div className="trl" style={{ maxHeight: compact ? 160 : 220 }}>
            {recent.map((m) => (
              <div key={m.id} className={'trm ' + (m.speaker === 'AGENT' ? 'ai' : m.speaker === 'HUMAN' ? 'human' : 'you')}>
                <div className="trw">{m.speaker === 'AGENT' ? 'MetaMate' : (m.speakerName ?? 'System')}</div>
                {m.text}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
