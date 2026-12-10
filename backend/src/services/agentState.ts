/**
 * Per-session conversational state kept in memory: while a human is handling a handoff the agent is
 * "quiet" (present, but does not answer). Cleared on resume or when the session ends.
 */
const quiet = new Map<string, string | null>();

export function setSessionStatusQuiet(sessionId: string, isQuiet: boolean, escalationId?: string): void {
  if (isQuiet) quiet.set(sessionId, escalationId ?? quiet.get(sessionId) ?? null);
  else quiet.delete(sessionId);
}

export function isSessionQuiet(sessionId: string): boolean {
  return quiet.has(sessionId);
}

export function getQuietEscalationId(sessionId: string): string | null {
  return quiet.get(sessionId) ?? null;
}

/** Speech hook: voiceService registers a per-session speaker; agentSay calls it when voice is active. */
const speakers = new Map<string, (text: string) => Promise<void>>();

export function setSpeaker(sessionId: string, speak: (text: string) => Promise<void>): void {
  speakers.set(sessionId, speak);
}

export function clearSpeaker(sessionId: string): void {
  speakers.delete(sessionId);
}

export function getSpeaker(sessionId: string): ((text: string) => Promise<void>) | undefined {
  return speakers.get(sessionId);
}
