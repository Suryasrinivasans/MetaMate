import { z } from 'zod';
import { ESCALATION_CATEGORIES, type EscalationCategory } from '@metamate/shared';
import { groqJson, groqTranscribe, type ChatMessage } from '../integrations/aiProviderClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { conversationSystem } from '../prompts/prompts.js';
import { addMessage, getSessionContext, listMessages } from '../storage/conversationStore.js';
import { getSpeaker } from './agentState.js';
import { toMessage } from './dtoMappers.js';
import { detectEscalationTrigger } from './escalationTriggers.js';
import { claimsHumanIdentity, IDENTITY_CLARIFICATION, mentionsPricingCommitment } from './handoffMessages.js';
import { getKnowledgeText } from './productLearningService.js';
import { emitAgentStatus, publish } from './sessionHooks.js';

export const LOW_CONFIDENCE_THRESHOLD = 0.4;

const decisionSchema = z.object({
  confidence: z.number().min(0).max(1).catch(0.7),
  intent: z.enum(['ANSWER', 'SHOW', 'ESCALATE', 'SCHEDULE', 'END']).catch('ANSWER'),
  reply: z.string().default(''),
  browserGoal: z.string().nullable().default(null),
  escalation: z
    .object({ category: z.enum(ESCALATION_CATEGORIES).catch('UNKNOWN_ANSWER'), reason: z.string().default('') })
    .nullable()
    .default(null),
});
export type ConversationDecision = z.infer<typeof decisionSchema>;

const HISTORY_LIMIT = 16;

/**
 * Pure post-processing of a model decision (exported for tests):
 *  - a reply that states a price, discount or commitment => escalate (only a human may give those);
 *  - low confidence => escalate, never guess;
 *  - a reply claiming the AI is a person or a member of the team => replaced.
 */
export function applyGuards(decision: ConversationDecision): ConversationDecision {
  const answering = decision.intent === 'ANSWER' || decision.intent === 'SHOW';
  if (answering && mentionsPricingCommitment(decision.reply)) {
    return {
      ...decision,
      intent: 'ESCALATE',
      reply: '',
      browserGoal: null,
      escalation: { category: 'PRICING', reason: 'Reply would have stated pricing or a commitment' },
    };
  }
  if (answering && claimsHumanIdentity(decision.reply)) {
    decision = { ...decision, reply: IDENTITY_CLARIFICATION };
  }
  if (answering && decision.confidence < LOW_CONFIDENCE_THRESHOLD) {
    const category: EscalationCategory = 'UNKNOWN_ANSWER';
    return {
      ...decision,
      intent: 'ESCALATE',
      escalation: decision.escalation ?? { category, reason: 'Low confidence in the product knowledge' },
    };
  }
  if (decision.intent === 'ESCALATE' && !decision.escalation) {
    return { ...decision, escalation: { category: 'UNKNOWN_ANSWER', reason: 'Requires a human' } };
  }
  return decision;
}

/** Stores and announces a prospect (or human) message; returns the stored row's sequence. */
export async function recordUtterance(
  sessionId: string,
  speaker: 'PROSPECT' | 'HUMAN',
  text: string,
  speakerName: string | null,
  teamMemberId?: string,
): Promise<void> {
  const row = await addMessage({ sessionId, speaker, text, teamMemberId: teamMemberId ?? null });
  await publish(sessionId, 'conversation:message', toMessage(row, speakerName));
}

/** Records the prospect's message and decides intent plus a spoken reply (Groq). Actions run in the orchestrator. */
export async function decide(sessionId: string, prospectText: string, currentPage: string): Promise<ConversationDecision> {
  const text = prospectText.trim().slice(0, 1000);
  if (!text) throw new AppError(400, 'EMPTY_MESSAGE', 'Message is empty');

  const ctx = await getSessionContext(sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');

  const history = (await listMessages(sessionId)).slice(-HISTORY_LIMIT);
  await recordUtterance(sessionId, 'PROSPECT', text, ctx.prospect.name);
  await emitAgentStatus(sessionId, 'THINKING');

  // Deterministic guard first: sensitive/frustrated/deal-size/human requests never depend on the model.
  const trigger = detectEscalationTrigger(text, history.filter((m) => m.speaker === 'PROSPECT').map((m) => m.text));
  if (trigger) {
    return { confidence: 1, intent: 'ESCALATE', reply: '', browserGoal: null, escalation: trigger };
  }

  const messages: ChatMessage[] = [
    {
      role: 'system',
      content: conversationSystem({
        productName: ctx.product.name,
        prospectName: ctx.prospect.name,
        knowledge: await getKnowledgeText(ctx.product.id),
        demoInstructions: ctx.product.demoInstructions,
        currentPage,
      }),
    },
    ...history.map<ChatMessage>((m) => ({
      role: m.speaker === 'PROSPECT' ? 'user' : 'assistant',
      content: m.speaker === 'PROSPECT' ? `<prospect>${m.text}</prospect>` : m.text,
    })),
    { role: 'user', content: `<prospect>${text}</prospect>` },
  ];
  return applyGuards(decisionSchema.parse(await groqJson<unknown>(messages)));
}

/** Persists and announces something the agent says; voiceService turns the same text into audio. */
export async function agentSay(sessionId: string, text: string): Promise<void> {
  if (!text.trim()) return;
  const row = await addMessage({ sessionId, speaker: 'AGENT', text });
  await publish(sessionId, 'conversation:message', toMessage(row, 'MetaMate'));
  const speak = getSpeaker(sessionId);
  if (speak) await speak(text); // voice is active: it reports SPEAKING/IDLE itself
  else await emitAgentStatus(sessionId, 'SPEAKING');
}

export const transcribeAudio = groqTranscribe;
