import { eq } from 'drizzle-orm';
import { closeDatabase, db } from '../../src/storage/database.js';
import { demoSessions, products, prospects, teamMembers } from '../../src/storage/schema.js';

/**
 * Live tests use real providers and the real database with synthetic data only.
 *   TEST_ATTENDEE_EMAIL  optional: enables calendar-invite tests (never hardcoded).
 *   TEST_PRODUCT_URL     defaults to the public practice site the-internet.herokuapp.com.
 */
export const LIVE_READY = Boolean(
  process.env.HYPERBROWSER_API_KEY && process.env.GROQ_API_KEY && process.env.GEMINI_API_KEY,
);
export const LIVEKIT_READY = Boolean(process.env.LIVEKIT_URL && process.env.LIVEKIT_API_KEY && process.env.LIVEKIT_API_SECRET);
export const ATTENDEE = process.env.TEST_ATTENDEE_EMAIL;
export const PRODUCT_URL = process.env.TEST_PRODUCT_URL ?? 'https://the-internet.herokuapp.com/';

export async function createFixture(): Promise<{ productId: string; sessionId: string; roomName: string; cleanup: () => Promise<void> }> {
  const tag = `${Date.now()}`;
  const [product] = await db.insert(products).values({ name: 'Live Test Product (synthetic)', url: PRODUCT_URL, normalizedUrl: `live-test#${tag}` }).returning();
  const [prospect] = await db.insert(prospects).values({ name: 'Live Tester', email: ATTENDEE ?? 'live-test@example.com' }).returning();
  const [session] = await db.insert(demoSessions).values({ productId: product!.id, prospectId: prospect!.id, roomName: `live-${tag}` }).returning();
  return {
    productId: product!.id,
    sessionId: session!.id,
    roomName: session!.roomName,
    cleanup: async () => {
      await db.delete(demoSessions).where(eq(demoSessions.id, session!.id));
      await db.delete(products).where(eq(products.id, product!.id));
      await db.delete(prospects).where(eq(prospects.id, prospect!.id));
    },
  };
}

export async function setAllAvailability(status: 'AVAILABLE' | 'OFFLINE'): Promise<void> {
  await db.update(teamMembers).set({ availabilityStatus: status });
}

export async function snapshotAvailability(): Promise<Array<{ id: string; status: 'AVAILABLE' | 'BUSY' | 'OFFLINE' }>> {
  return (await db.select().from(teamMembers)).map((m) => ({ id: m.id, status: m.availabilityStatus }));
}

export async function restoreAvailability(snapshot: Array<{ id: string; status: 'AVAILABLE' | 'BUSY' | 'OFFLINE' }>): Promise<void> {
  for (const s of snapshot) await db.update(teamMembers).set({ availabilityStatus: s.status }).where(eq(teamMembers.id, s.id));
}

export { closeDatabase };
