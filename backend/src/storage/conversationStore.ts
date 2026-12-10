import { asc, eq } from 'drizzle-orm';
import type { ConversationSpeaker } from '@metamate/shared';
import { db } from './database.js';
import {
  conversationMessages,
  demoSessions,
  prospects,
  products,
  type ConversationMessageRow,
  type DemoSessionRow,
  type ProductRow,
  type ProspectRow,
} from './schema.js';

export async function addMessage(input: {
  sessionId: string;
  speaker: ConversationSpeaker;
  text: string;
  teamMemberId?: string | null;
}): Promise<ConversationMessageRow> {
  const [row] = await db
    .insert(conversationMessages)
    .values({ sessionId: input.sessionId, speaker: input.speaker, text: input.text, teamMemberId: input.teamMemberId ?? null })
    .returning();
  if (!row) throw new Error('Failed to insert conversation message');
  return row;
}

export async function listMessages(sessionId: string): Promise<ConversationMessageRow[]> {
  return db
    .select()
    .from(conversationMessages)
    .where(eq(conversationMessages.sessionId, sessionId))
    .orderBy(asc(conversationMessages.sequence));
}

export interface SessionContext {
  session: DemoSessionRow;
  product: ProductRow;
  prospect: ProspectRow;
}

/** Read-only join used by AI services. Session writes belong to Dev A's demoSessionStore. */
export async function getSessionContext(sessionId: string): Promise<SessionContext | undefined> {
  const [row] = await db
    .select({ session: demoSessions, product: products, prospect: prospects })
    .from(demoSessions)
    .innerJoin(products, eq(demoSessions.productId, products.id))
    .innerJoin(prospects, eq(demoSessions.prospectId, prospects.id))
    .where(eq(demoSessions.id, sessionId));
  return row;
}
