import { z } from 'zod';
import { ESCALATION_CATEGORIES, WS_EVENTS } from '@metamate/shared';
import { groqJson, groqTranscribe, type ChatMessage } from '../integrations/aiProviderClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { conversationSystem } from '../prompts/prompts.js';
import { addMessage, getSessionContext, listMessages } from '../storage/conversationStore.js';
import { detectSensitiveCategory } from './escalationService.js';
import { getKnowledgeText } from './productLearningService.js';
import { emitSessionEvent } from './sessionHooks.js';

const decisionSchema = z.object({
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
 * Records the prospect's message, decides intent and a spoken reply (Groq), and records the reply.
 * Actions (browser, escalation) are executed by demoOrchestratorService, not here.
 */
export async function decide(sessionId: string, prospectText: string, currentPage: string): Promise<ConversationDecision> {
  const text = prospectText.trim().slice(0, 1000);
  if (!text) throw new AppError(400, 'EMPTY_MESSAGE', 'Message is empty');

  const ctx = await getSessionContext(sessionId);
  if (!ctx) throw new AppError(404, 'SESSION_NOT_FOUND', 'Demo session not found');

  const history = (await listMessages(sessionId)).slice(-HISTORY_LIMIT);
  await addMessage({ sessionId, speaker: 'PROSPECT', text });
  await emitSessionEvent(sessionId, WS_EVENTS.CONVERSATION_MESSAGE, { speaker: 'PROSPECT', text });
  await emitSessionEvent(sessionId, WS_EVENTS.AGENT_THINKING);

  const sensitive = detectSensitiveCategory(text);
  if (sensitive) {
    // Deterministic guard: no LLM call needed to decide a pricing/legal/human request escalates.
    const decision: ConversationDecision = {
      intent: 'ESCALATE',
      reply: '',
      browserGoal: null,
      escalation: { category: sensitive, reason: 'Sensitive topic requires a human team member' },
    };
    return decision;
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
  return decisionSchema.parse(await groqJson<unknown>(messages));
}

/** Persists and announces something the agent says (TTS happens client-side from this text). */
export async function agentSay(sessionId: string, text: string): Promise<void> {
  if (!text.trim()) return;
  await addMessage({ sessionId, speaker: 'AGENT', text });
  await emitSessionEvent(sessionId, WS_EVENTS.CONVERSATION_MESSAGE, { speaker: 'AGENT', text });
  await emitSessionEvent(sessionId, WS_EVENTS.AGENT_SPEAKING, { text });
}

export const transcribeAudio = groqTranscribe;
