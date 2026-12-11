import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { ArrowLeft, Check, Hand, Sparkles, Star } from 'lucide-react'
import { isTerminalSessionStatus, type CallReport } from '@metamate/shared'
import { roleName } from '@/components/meeting/EscalationOverlay'
import { Avatar } from '@/components/mm/Orb'
import { SessionStatusPill } from '@/components/mm/status'
import { ErrorNote, PageLoading, Pill, useToast } from '@/components/mm/ui'
import { useLoad } from '@/hooks/useLoad'
import { formatDateTime, formatDuration } from '@/lib/format'
import { generateReport, getCallReport } from '@/services/analyticsApi'
import { ApiClientError } from '@/services/apiClient'

const time = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
const sentence = (v: string) => v.charAt(0) + v.slice(1).toLowerCase().replace(/_/g, ' ')

function durationOf(r: CallReport): number | null {
  if (r.analytics && r.analytics.durationSeconds > 0) return r.analytics.durationSeconds
  if (r.session.startedAt && r.session.endedAt) return Math.round((Date.parse(r.session.endedAt) - Date.parse(r.session.startedAt)) / 1000)
  return null
}

function Report({ r, canGenerate, onGenerated }: { r: CallReport; canGenerate: boolean; onGenerated: () => void }) {
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const a = r.analytics
  const ended = isTerminalSessionStatus(r.session.status)
  const questions = a?.questionsAsked ?? r.transcript.filter((m) => m.speaker === 'PROSPECT').map((m) => m.text)
  const unanswered = new Set(a?.unansweredQuestions ?? [])

  async function generate() {
    setBusy(true)
    try {
      await generateReport(r.session.id)
      toast('Report generated')
      onGenerated()
    } catch (error) {
      toast(error instanceof ApiClientError ? error.message : 'Could not generate the report.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <div className="mm-pagehead">
        <div className="row" style={{ gap: 16, minWidth: 0 }}>
          <Avatar name={r.prospect.name} size={56} />
          <div style={{ minWidth: 0 }}>
            <h1 className="h1" style={{ fontSize: 40 }}>
              {r.prospect.name}
            </h1>
            <p className="mut">
              {[r.prospect.jobTitle, r.prospect.company].filter(Boolean).join(' · ') || r.prospect.email} · {r.productName} demo ·{' '}
              {formatDateTime(r.session.startedAt ?? r.session.scheduledFor ?? r.session.createdAt)}
            </p>
          </div>
        </div>
        <div className="mm-pagehead-actions">
          <SessionStatusPill status={r.session.status} />
        </div>
      </div>

      <div className="mm-kpis">
        <div className="mm-kpi hl">
          <b>{formatDuration(durationOf(r))}</b>
          <span>Length</span>
        </div>
        <div className="mm-kpi">
          <b>{questions.length}</b>
          <span>Questions</span>
        </div>
        <div className="mm-kpi">
          <b>{a ? a.unansweredQuestions.length : '—'}</b>
          <span>Left unanswered</span>
        </div>
        <div className="mm-kpi">
          <b>{r.escalations.length}</b>
          <span>Handoff requests</span>
        </div>
      </div>

      <div className="mm-bento">
        <section className="card b8" aria-labelledby="sum-h">
          <div className="mm-cardhead">
            <h2 id="sum-h" className="h3">
              Summary
            </h2>
            {a?.outcome && <Pill tone="blue">{sentence(a.outcome)}</Pill>}
          </div>
          {a ? (
            <>
              <p style={{ fontSize: 15, lineHeight: 1.55 }}>{a.summary || 'No summary was produced.'}</p>
              {a.featuresDemonstrated.length > 0 && (
                <div className="askchips" style={{ marginTop: 12 }}>
                  {a.featuresDemonstrated.map((f) => (
                    <span key={f} className="pill off">
                      {f}
                    </span>
                  ))}
                </div>
              )}
              <p className="fine mut" style={{ marginTop: 10 }}>
                Generated {formatDateTime(a.generatedAt)}
              </p>
            </>
          ) : (
            <p className="cap mut">
              {ended ? 'No report has been generated for this demo yet.' : 'The report is generated when the demo ends.'}
            </p>
          )}
          {canGenerate && ended && (
            <button type="button" className="ghost" style={{ marginTop: 12 }} onClick={() => void generate()} disabled={busy}>
              <Sparkles size={14} style={{ verticalAlign: -2 }} /> {busy ? 'Generating…' : a ? 'Regenerate report' : 'Generate report'}
            </button>
          )}
        </section>

        <section className="card b4" aria-labelledby="fb-h">
          <h2 id="fb-h" className="h3" style={{ marginBottom: 10 }}>
            Prospect feedback
          </h2>
          {r.feedback ? (
            <div className="mm-stack" style={{ gap: 8 }}>
              {r.feedback.rating !== null && (
                <div className="row" style={{ gap: 2, color: 'var(--blue)' }} aria-label={`${r.feedback.rating} out of 5`}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Star key={n} size={20} fill={n <= r.feedback!.rating! ? 'currentColor' : 'none'} />
                  ))}
                </div>
              )}
              {r.feedback.comment && <p style={{ fontSize: 14 }}>“{r.feedback.comment}”</p>}
              {r.feedback.recapEmail && <p className="fine mut">Wants a recap at {r.feedback.recapEmail} (not sent automatically)</p>}
            </div>
          ) : (
            <p className="cap mut">No feedback was left.</p>
          )}
        </section>

        <section className="card b6" aria-labelledby="q-h">
          <h2 id="q-h" className="h3" style={{ marginBottom: 6 }}>
            Questions asked
          </h2>
          {questions.length === 0 ? (
            <p className="cap mut">No questions were recorded.</p>
          ) : (
            <div className="qrows">
              {questions.map((q, i) => (
                <div className="qrow" key={`${q}-${i}`}>
                  <span className={'qck' + (unanswered.has(q) ? ' h' : '')} aria-hidden="true">
                    {unanswered.has(q) ? '?' : <Check size={12} />}
                  </span>
                  <span className="qt" style={{ flex: 1 }}>
                    {q}
                  </span>
                  {a && <span className={'qst' + (unanswered.has(q) ? ' h' : '')}>{unanswered.has(q) ? 'Follow up' : 'Answered'}</span>}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="card b6" aria-labelledby="h-h">
          <h2 id="h-h" className="h3" style={{ marginBottom: 10 }}>
            Handoffs
          </h2>
          {r.escalations.length === 0 ? (
            <p className="cap mut">MetaMate handled this demo on its own.</p>
          ) : (
            <div className="mm-stack" style={{ gap: 10 }}>
              {r.escalations.map(({ escalation: e, assignee }) => (
                <div className="hand" key={e.id}>
                  <span className="htime">{time(e.createdAt)}</span>
                  <Hand size={16} className="ic" aria-hidden="true" />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>“{e.question}”</div>
                    <div className="fine mut">
                      {sentence(e.category)} ·{' '}
                      {assignee ? `${assignee.name} (${roleName(assignee.role)})` : e.status === 'UNAVAILABLE' ? 'nobody was free' : 'not assigned'} · {sentence(e.status)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {r.standby && <p className="fine mut" style={{ marginTop: 10 }}>Standby for this demo: {r.standby.name}</p>}
        </section>

        <section className="card b5" aria-labelledby="tl-h">
          <h2 id="tl-h" className="h3" style={{ marginBottom: 6 }}>
            Timeline
          </h2>
          {r.timeline.length === 0 ? (
            <p className="cap mut">Nothing was recorded yet.</p>
          ) : (
            <ul className="mm-feed" style={{ padding: 0 }}>
              {r.timeline.map((t, i) => (
                <li key={`${t.at}-${i}`}>
                  <time dateTime={t.at}>{time(t.at)}</time>
                  <span className={t.kind === 'issue' ? 'mm-field-error' : ''}>{t.label}</span>
                </li>
              ))}
            </ul>
          )}
          {r.pagesShown.length > 0 && (
            <>
              <h3 className="t17s" style={{ fontSize: 15, marginTop: 14 }}>
                Pages shown
              </h3>
              <ol className="mm-brief-path">
                {r.pagesShown.map((p, i) => (
                  <li key={`${p.url}-${i}`}>{p.title || p.url}</li>
                ))}
              </ol>
            </>
          )}
        </section>

        <section className="card b7" aria-labelledby="tx-h">
          <h2 id="tx-h" className="h3" style={{ marginBottom: 10 }}>
            Transcript
          </h2>
          {r.transcript.length === 0 ? (
            <p className="cap mut">No conversation was recorded.</p>
          ) : (
            <div className="mm-tx">
              {r.transcript.map((m) => (
                <div key={m.id} className={'trm ' + (m.speaker === 'AGENT' ? 'ai' : m.speaker === 'HUMAN' ? 'human' : 'you')}>
                  <div className="trw">
                    {m.speaker === 'AGENT' ? 'MetaMate' : (m.speakerName ?? 'System')} · {time(m.timestamp)}
                  </div>
                  {m.text}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </>
  )
}

/** Call report. Admin: /admin/analytics/calls/:id. Support (own calls only, enforced by the API): /support/calls/:id. */
export default function CallDetailPage({ scope }: { scope: 'admin' | 'support' }) {
  const { id = '' } = useParams()
  const report = useLoad((s) => getCallReport(id, s), [id])
  const back =
    scope === 'admin' ? (
      <Link to="/admin/analytics/calls" className="link sm row" style={{ gap: 6, marginBottom: 12, display: 'inline-flex' }}>
        <ArrowLeft size={14} /> Calls
      </Link>
    ) : (
      <Link to="/support" className="link sm row" style={{ gap: 6, marginBottom: 12, display: 'inline-flex' }}>
        <ArrowLeft size={14} /> My demos
      </Link>
    )
  return (
    <>
      {back}
      {report.state.status === 'loading' && <PageLoading label="Loading the call report…" />}
      {report.state.status === 'error' && <ErrorNote title="Couldn’t open this call" message={report.state.message} />}
      {report.state.status === 'ready' && <Report r={report.state.data} canGenerate={scope === 'admin'} onGenerated={report.reload} />}
    </>
  )
}
