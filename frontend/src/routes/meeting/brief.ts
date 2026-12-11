import type { HandoffBundle } from '@metamate/shared'
import type { HandoffBriefData } from '@/meeting/components/HandoffBrief'
import { categoryPhrase, toTranscriptLine } from '@/routes/adapters'

/** HandoffBundle (POST /demo-sessions/:id/handoff) → the delivered HandoffBrief data. */
export function toBrief(bundle: HandoffBundle): HandoffBriefData {
  const ctx = bundle.context
  return {
    clientName: bundle.prospect.name,
    company: bundle.prospect.company ?? '',
    productName: bundle.productName,
    topic: categoryPhrase(bundle.escalation.category),
    triggerQuestion: ctx.trigger || bundle.escalation.question,
    covered: ctx.coveredPath.map((p) => p.title ?? p.url ?? '').filter(Boolean),
    caresAbout: ctx.inferredInterest ? [ctx.inferredInterest] : [],
    transcript: ctx.transcript.filter((m) => m.speaker !== 'SYSTEM').map(toTranscriptLine),
  }
}
