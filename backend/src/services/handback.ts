import type { HandoffCoordinator } from './handoffCoordinator.js';
import { composeResumeLine, isGroundedRecap, stripContinueCue, thanksLine } from './handoffMessages.js';

/**
 * The single way control returns to MetaMate after a human handoff, whoever triggers it:
 *  - CUE:    the assigned expert said "MetaMate, continue" (must be the active handoff's assignee);
 *  - API:    POST /escalations/:id/resolve (the route already verified the assignee's join key);
 *  - SYSTEM: recovery (the expert left and did not come back, or a reset in tests).
 *
 * Idempotent: per-session calls are serialised and the escalation is resolved with a compare-and-set,
 * so only the first of several concurrent handbacks resumes the agent and speaks a recap.
 * Closing an escalation that is not the active one (e.g. an older, timed-out one) never resumes anything.
 */

export type HandbackActor = { kind: 'CUE'; teamMemberId: string | null } | { kind: 'API' } | { kind: 'SYSTEM' };

export type HandbackReason = 'RESUMED' | 'NOT_ACTIVE' | 'NOT_ASSIGNED' | 'ALREADY_RESOLVED';

export interface HandbackResult {
  resumed: boolean;
  reason: HandbackReason;
  escalationId: string | null;
}

export interface HandbackDeps {
  coordinator: Pick<HandoffCoordinator, 'get' | 'release' | 'getRescheduleOffer' | 'setRescheduleOffer'>;
  /** Compare-and-set resolve: changed = false when it was already resolved. */
  resolve(escalationId: string): Promise<{ changed: boolean }>;
  /** Unquiet + IN_PROGRESS + speak the resume line (optionally after a lead-in). */
  resume(sessionId: string, input: { escalationId: string; expertName: string | null; leadIn?: string }): Promise<void>;
}

export type HandBack = (
  sessionId: string,
  input: { escalationId?: string; actor: HandbackActor; leadIn?: string },
) => Promise<HandbackResult>;

export function createHandback(deps: HandbackDeps): HandBack {
  const chains = new Map<string, Promise<unknown>>();

  function serialised<T>(sessionId: string, task: () => Promise<T>): Promise<T> {
    const run = (chains.get(sessionId) ?? Promise.resolve()).then(task, task);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    chains.set(sessionId, tail);
    void tail.then(() => {
      if (chains.get(sessionId) === tail) chains.delete(sessionId);
    });
    return run;
  }

  return (sessionId, { escalationId, actor, leadIn }) =>
    serialised(sessionId, async (): Promise<HandbackResult> => {
      const active = deps.coordinator.get(sessionId);
      const target = escalationId ?? active?.escalationId ?? null;
      if (!target) return { resumed: false, reason: 'NOT_ACTIVE', escalationId: null };

      if (actor.kind === 'CUE' && (!active || active.escalationId !== target || active.teamMemberId !== actor.teamMemberId)) {
        return { resumed: false, reason: 'NOT_ASSIGNED', escalationId: target };
      }

      const { changed } = await deps.resolve(target);
      if (deps.coordinator.getRescheduleOffer(sessionId)?.escalationId === target) deps.coordinator.setRescheduleOffer(sessionId, null);
      if (!changed) return { resumed: false, reason: 'ALREADY_RESOLVED', escalationId: target };
      if (!active || active.escalationId !== target) return { resumed: false, reason: 'NOT_ACTIVE', escalationId: target };

      deps.coordinator.release(sessionId, target);
      await deps.resume(sessionId, { escalationId: target, expertName: active.teamMemberName, ...(leadIn ? { leadIn } : {}) });
      return { resumed: true, reason: 'RESUMED', escalationId: target };
    });
}

// ---------- Grounded recap ----------

export interface TranscriptLine {
  speaker: 'AGENT' | 'PROSPECT' | 'HUMAN' | 'SYSTEM';
  text: string;
  createdAt: Date;
}

export interface RecapDeps {
  /** When the escalation started (null if unknown). */
  escalationStartedAt(escalationId: string): Promise<Date | null>;
  lines(sessionId: string): Promise<TranscriptLine[]>;
  /** One-sentence LLM recap of the teammate lines; '' when unsure. */
  summarise(input: { expertName: string | null; transcript: string }): Promise<string>;
  pageTitle(sessionId: string): Promise<string | null>;
}

/**
 * Recap of what the expert actually said since the escalation started, plus the current product screen.
 * No captured expert speech (e.g. STT missed it) => a plain thank-you: the agent never invents the answer.
 */
export async function buildResumeLine(sessionId: string, input: { escalationId: string; expertName: string | null }, deps: RecapDeps): Promise<string> {
  const [startedAt, all, pageTitle] = await Promise.all([
    deps.escalationStartedAt(input.escalationId).catch(() => null),
    deps.lines(sessionId).catch(() => [] as TranscriptLine[]),
    deps.pageTitle(sessionId).catch(() => null),
  ]);
  const since = all.filter((line) => (line.speaker === 'HUMAN' || line.speaker === 'PROSPECT') && (!startedAt || line.createdAt >= startedAt));
  const hasWords = (text: string) => /[a-z0-9]/i.test(text);
  const expertLines = since.filter((line) => line.speaker === 'HUMAN').map((line) => stripContinueCue(line.text)).filter(hasWords);

  let recap = thanksLine(input.expertName);
  if (expertLines.length > 0) {
    const transcript = since
      .map((line) => `${line.speaker === 'HUMAN' ? 'TEAMMATE' : 'PROSPECT'}: ${line.speaker === 'HUMAN' ? stripContinueCue(line.text) : line.text}`)
      .filter((line) => hasWords(line.slice(line.indexOf(':') + 1)))
      .join('\n');
    const candidate = (await deps.summarise({ expertName: input.expertName, transcript }).catch(() => '')).trim();
    if (isGroundedRecap(candidate, expertLines.join(' '))) recap = `${thanksLine(input.expertName)} ${candidate}`;
  }
  return composeResumeLine(recap, pageTitle);
}
