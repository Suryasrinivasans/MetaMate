import { EXPERT_JOIN_TIMEOUT_SECONDS, HUMAN_REJOIN_GRACE_SECONDS, type EscalationCategory, type TeamMemberRole } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import type { EscalationRow, TeamMemberRow } from '../storage/schema.js';
import { logger } from '../utils/logger.js';
import {
  expertAlreadyHereLine,
  expertLeftLine,
  invitingLine,
  joinTimeoutLine,
  lateJoinLine,
  unavailableOfferLine,
} from './handoffMessages.js';

/**
 * Per-session human-handoff lifecycle (in memory, like agentState):
 *
 *   IDLE --escalate, owner + invitation--> WAITING_FOR_EXPERT  (quiet, join timer)
 *   IDLE --escalate, no owner / invite failed--> reschedule offer (not quiet)
 *   WAITING --assigned expert's LiveKit join--> HUMAN_ACTIVE  (timer cancelled, escalation ACCEPTED)
 *   WAITING --join timer--> reschedule offer  (escalation UNAVAILABLE, agent resumes, nothing answered)
 *   HUMAN_ACTIVE --expert leaves, no return within the grace period--> resume (handback)
 *   timed out --the same expert joins late, invitation still valid--> HUMAN_ACTIVE (no speech cut)
 *   any --release (handback) / clearSession (session end)--> timers cancelled, state dropped
 *
 * Only a LiveKit participant with role HUMAN, this session's id and identity `human-<assignee>` counts as
 * the expert joining; creating or opening an invitation never does. Every timer callback re-checks the
 * handoff generation, so a stale timer cannot touch a later escalation or an ended session. All work for
 * one session is serialised (escalations, room events, timers), and all I/O is injected (HandoffDeps).
 * Invitation URLs and join keys are never stored here or logged.
 */

// Shared with the frontend (countdown in the prospect's banner): 120 s and 20 s.
export const HANDOFF_JOIN_TIMEOUT_MS = EXPERT_JOIN_TIMEOUT_SECONDS * 1000;
export const HANDOFF_DISCONNECT_GRACE_MS = HUMAN_REJOIN_GRACE_SECONDS * 1000;

export type HandoffPhase = 'WAITING_FOR_EXPERT' | 'HUMAN_ACTIVE';

export interface ActiveHandoff {
  sessionId: string;
  escalationId: string;
  question: string;
  role: TeamMemberRole;
  teamMemberId: string;
  teamMemberName: string;
  phase: HandoffPhase;
  /** Increments per handoff; timers and late events for older generations are ignored. */
  generation: number;
  invitationExpiresAt: string;
}

/** A pending "shall we schedule a call?" question the agent asked after nobody could join. */
export interface RescheduleOffer {
  escalationId: string;
  question: string;
  role: TeamMemberRole;
  teamMemberId: string | null;
  teamMemberName: string | null;
  attempts: number;
}

export interface ParticipantInfo {
  identity: string;
  name: string | null;
  /** LiveKit participant attributes, set by the server-signed token. */
  role: string | null;
  sessionId: string | null;
}

export interface EscalationRequest {
  sessionId: string;
  question: string;
  reason: string;
  category: EscalationCategory;
  requiredRole: TeamMemberRole;
}

export interface CreatedInvitation {
  inviteUrl: string;
  expiresAt: string;
  teamMemberName: string;
}

export interface HandoffDeps {
  /** Inserts the REQUESTED row, marks the session ESCALATING and publishes escalation:requested. */
  openEscalation(request: EscalationRequest): Promise<EscalationRow>;
  getEscalation(id: string): Promise<EscalationRow | undefined>;
  /** sessionId lets the picker prefer the demo's standby Support person. */
  pickOwner(role: TeamMemberRole, sessionId: string): Promise<{ member: TeamMemberRow | null; basis: string }>;
  /** Dev A's createHumanInvitation (signed, expiring join link for exactly this member and session). */
  createInvitation(sessionId: string, teamMemberId: string): Promise<CreatedInvitation>;
  /** ASSIGNED + session assignee + escalation:assigned. */
  assign(escalation: EscalationRow, member: TeamMemberRow): Promise<EscalationRow>;
  /** UNAVAILABLE + session back to IN_PROGRESS + event. */
  markUnavailable(escalation: EscalationRow): Promise<EscalationRow>;
  /** The expert is really in the room: ACCEPTED (+ acceptedAt), session ESCALATING, escalation:accepted. */
  markAccepted(escalationId: string, teamMemberId: string): Promise<void>;
  setQuiet(sessionId: string, quiet: boolean, escalationId?: string): void;
  /** The agent speaks (queued behind any speech in progress). */
  say(sessionId: string, text: string): Promise<void>;
  publishParticipant(
    sessionId: string,
    type: 'human:joined' | 'human:left',
    participant: { identity: string; teamMemberId: string | null; escalationId: string | null },
  ): Promise<void>;
  /** Hands control back to the agent (resolves the escalation, recap) after the given line. */
  resume(sessionId: string, escalationId: string, line: string): Promise<void>;
  /**
   * Delivers the invitation to the assigned expert. Runs in the background (the agent does not wait),
   * reports its own outcome, and must never claim delivery it did not get.
   */
  notifyExpert(input: { escalation: EscalationRow; member: TeamMemberRow; invitation: CreatedInvitation }): Promise<unknown>;
}

export interface HandoffOptions {
  joinTimeoutMs?: number;
  disconnectGraceMs?: number;
  now?: () => number;
}

export type EscalationKind = 'LIVE_HANDOFF' | 'FOLLOW_UP' | 'ALREADY_ACTIVE';

export interface EscalationOutcome {
  /**
   * LIVE_HANDOFF   - an owner was assigned and a real invitation exists; the agent is quiet.
   * FOLLOW_UP      - nobody could be invited; the agent offers to schedule a call (no human is joining).
   * ALREADY_ACTIVE - a handoff is already in progress for this session; nothing new was created.
   */
  kind: EscalationKind;
  escalation: EscalationRow;
  assignee: TeamMemberRow | null;
  /** True only if a calendar event was actually created. */
  followUpBooked: boolean;
  /** What the agent should say ('' = say nothing). */
  agentMessage: string;
}

export interface HandoffCoordinator {
  escalate(request: EscalationRequest): Promise<EscalationOutcome>;
  get(sessionId: string): ActiveHandoff | undefined;
  onParticipantJoined(sessionId: string, participant: ParticipantInfo): Promise<void>;
  onParticipantLeft(sessionId: string, participant: ParticipantInfo): Promise<void>;
  getRescheduleOffer(sessionId: string): RescheduleOffer | undefined;
  /** Updates (or with null, withdraws) the pending reschedule offer. */
  setRescheduleOffer(sessionId: string, offer: RescheduleOffer | null): void;
  /** Ends the active handoff (handback). Returns true if it was active. */
  release(sessionId: string, escalationId?: string): boolean;
  /** Session ended: cancels every timer and forgets everything about the session. */
  clearSession(sessionId: string): void;
  /** Number of pending timers (diagnostics/tests). */
  pendingTimers(): number;
}

function errorCode(error: unknown): string {
  return error instanceof AppError ? error.code : 'UNKNOWN';
}

/** `human-<teamMemberId>` (Dev A's participantIdentity.human) -> teamMemberId. */
export function teamMemberIdFromIdentity(identity: string): string | null {
  const match = /^human-(.+)$/.exec(identity);
  return match?.[1] ?? null;
}

export function createHandoffCoordinator(deps: HandoffDeps, options: HandoffOptions = {}): HandoffCoordinator {
  const joinTimeoutMs = options.joinTimeoutMs ?? HANDOFF_JOIN_TIMEOUT_MS;
  const graceMs = options.disconnectGraceMs ?? HANDOFF_DISCONNECT_GRACE_MS;
  const now = options.now ?? Date.now;

  const active = new Map<string, ActiveHandoff>();
  const timedOut = new Map<string, ActiveHandoff>(); // last handoff whose expert never arrived (late-join window)
  const offers = new Map<string, RescheduleOffer>();
  const present = new Map<string, Set<string>>(); // team members currently in the room
  const timers = new Map<string, NodeJS.Timeout>(); // at most one per session (join timeout or disconnect grace)
  const locks = new Map<string, Promise<unknown>>();
  let generation = 0;

  /** Serialises work per session; independent sessions never wait for each other. */
  function withSessionLock<T>(sessionId: string, task: () => Promise<T>): Promise<T> {
    const previous = locks.get(sessionId) ?? Promise.resolve();
    const run = previous.then(task, task);
    const tail = run.then(
      () => undefined,
      () => undefined,
    );
    locks.set(sessionId, tail);
    void tail.then(() => {
      if (locks.get(sessionId) === tail) locks.delete(sessionId);
    });
    return run;
  }

  function clearTimer(sessionId: string): void {
    const timer = timers.get(sessionId);
    if (timer) clearTimeout(timer);
    timers.delete(sessionId);
  }

  function setTimer(sessionId: string, ms: number, task: () => Promise<void>): void {
    clearTimer(sessionId);
    const timer = setTimeout(() => {
      if (timers.get(sessionId) !== timer) return;
      timers.delete(sessionId);
      withSessionLock(sessionId, task).catch((error: unknown) =>
        logger.warn('Handoff timer task failed', { sessionId, code: errorCode(error) }),
      );
    }, ms);
    timer.unref?.();
    timers.set(sessionId, timer);
  }

  function presentIn(sessionId: string): Set<string> {
    let set = present.get(sessionId);
    if (!set) present.set(sessionId, (set = new Set()));
    return set;
  }

  async function quietly(task: Promise<unknown>, sessionId: string, what: string): Promise<void> {
    try {
      await task;
    } catch (error) {
      logger.warn(`Handoff step failed: ${what}`, { sessionId, code: errorCode(error) });
    }
  }

  function startJoinTimer(handoff: ActiveHandoff): void {
    const { sessionId, generation: gen } = handoff;
    setTimer(sessionId, joinTimeoutMs, async () => {
      const current = active.get(sessionId);
      if (!current || current.generation !== gen || current.phase !== 'WAITING_FOR_EXPERT') return;
      active.delete(sessionId);
      timedOut.set(sessionId, current);
      deps.setQuiet(sessionId, false);
      logger.info('Expert did not join in time; offering to reschedule', { sessionId, escalationId: current.escalationId });
      const row = await deps.getEscalation(current.escalationId).catch(() => undefined);
      if (row) await quietly(deps.markUnavailable(row), sessionId, 'mark timed out');
      offers.set(sessionId, {
        escalationId: current.escalationId,
        question: current.question,
        role: current.role,
        teamMemberId: current.teamMemberId,
        teamMemberName: current.teamMemberName,
        attempts: 0,
      });
      await deps.say(sessionId, joinTimeoutLine(current.teamMemberName));
    });
  }

  async function startEscalation(request: EscalationRequest): Promise<EscalationOutcome> {
    const { sessionId } = request;
    const current = active.get(sessionId);
    if (current) {
      const escalation = await deps.getEscalation(current.escalationId);
      if (escalation) {
        logger.info('Escalation deduplicated: handoff already in progress', { sessionId, escalationId: current.escalationId });
        return { kind: 'ALREADY_ACTIVE', escalation, assignee: null, followUpBooked: false, agentMessage: '' };
      }
      active.delete(sessionId); // the row is gone: do not stay stuck on it
      clearTimer(sessionId);
    }
    // A new question supersedes any earlier timed-out handoff and its reschedule offer.
    timedOut.delete(sessionId);
    offers.delete(sessionId);

    let escalation = await deps.openEscalation(request);

    let owner: TeamMemberRow | null = null;
    try {
      owner = (await deps.pickOwner(request.requiredRole, request.sessionId)).member;
    } catch (error) {
      logger.warn('Expert selection failed; treating as unavailable', { sessionId, escalationId: escalation.id, code: errorCode(error) });
    }

    if (owner) {
      let invitation: CreatedInvitation | null = null;
      try {
        invitation = await deps.createInvitation(sessionId, owner.id);
      } catch (error) {
        logger.warn('Expert invitation could not be created', { sessionId, escalationId: escalation.id, code: errorCode(error) });
      }
      if (invitation) {
        escalation = await deps.assign(escalation, owner);
        const alreadyHere = presentIn(sessionId).has(owner.id);
        const handoff: ActiveHandoff = {
          sessionId,
          escalationId: escalation.id,
          question: request.question,
          role: request.requiredRole,
          teamMemberId: owner.id,
          teamMemberName: owner.name,
          phase: alreadyHere ? 'HUMAN_ACTIVE' : 'WAITING_FOR_EXPERT',
          generation: ++generation,
          invitationExpiresAt: invitation.expiresAt,
        };
        active.set(sessionId, handoff);
        deps.setQuiet(sessionId, true, escalation.id);
        logger.info('Expert invitation created', { sessionId, escalationId: escalation.id, category: escalation.category, reason: escalation.reason?.slice(0, 120), expiresAt: invitation.expiresAt, alreadyHere });

        if (alreadyHere) {
          // Repeat escalation to someone still in the call: no waiting, no new notification.
          await quietly(deps.markAccepted(escalation.id, owner.id), sessionId, 'mark accepted');
          return { kind: 'LIVE_HANDOFF', escalation, assignee: owner, followUpBooked: false, agentMessage: expertAlreadyHereLine(owner) };
        }

        startJoinTimer(handoff);
        const notified = { escalation, member: owner, invitation };
        void Promise.resolve()
          .then(() => deps.notifyExpert(notified))
          .catch((error: unknown) => logger.warn('Expert notification failed', { sessionId, escalationId: notified.escalation.id, code: errorCode(error) }));
        return { kind: 'LIVE_HANDOFF', escalation, assignee: owner, followUpBooked: false, agentMessage: invitingLine(owner) };
      }
    }

    escalation = await deps.markUnavailable(escalation);
    offers.set(sessionId, {
      escalationId: escalation.id,
      question: request.question,
      role: request.requiredRole,
      teamMemberId: owner?.id ?? null,
      teamMemberName: owner?.name ?? null,
      attempts: 0,
    });
    return { kind: 'FOLLOW_UP', escalation, assignee: null, followUpBooked: false, agentMessage: unavailableOfferLine(request.requiredRole) };
  }

  /** Returns the team member id if this is a HUMAN participant of this session's room. */
  function humanOfSession(sessionId: string, participant: ParticipantInfo): string | null {
    if (participant.role !== 'HUMAN' || participant.sessionId !== sessionId) return null;
    return teamMemberIdFromIdentity(participant.identity);
  }

  async function handleJoined(sessionId: string, participant: ParticipantInfo): Promise<void> {
    const memberId = humanOfSession(sessionId, participant);
    if (!memberId) return;
    presentIn(sessionId).add(memberId);
    const { identity } = participant;
    const current = active.get(sessionId);

    if (current && current.teamMemberId === memberId) {
      clearTimer(sessionId); // cancels the join timeout, or the disconnect grace on a reconnect
      if (current.phase === 'WAITING_FOR_EXPERT') {
        current.phase = 'HUMAN_ACTIVE';
        logger.info('Assigned expert joined the room', { sessionId, escalationId: current.escalationId });
        await quietly(deps.markAccepted(current.escalationId, memberId), sessionId, 'mark accepted');
      }
      await quietly(deps.publishParticipant(sessionId, 'human:joined', { identity, teamMemberId: memberId, escalationId: current.escalationId }), sessionId, 'publish');
      return;
    }

    const late = timedOut.get(sessionId);
    if (!current && late && late.teamMemberId === memberId && Date.parse(late.invitationExpiresAt) > now()) {
      // Late arrival for the timed-out escalation: take over again at the next turn boundary.
      timedOut.delete(sessionId);
      offers.delete(sessionId);
      const handoff: ActiveHandoff = { ...late, phase: 'HUMAN_ACTIVE', generation: ++generation };
      active.set(sessionId, handoff);
      deps.setQuiet(sessionId, true, handoff.escalationId);
      logger.info('Expert joined after the timeout', { sessionId, escalationId: handoff.escalationId });
      await quietly(deps.markAccepted(handoff.escalationId, memberId), sessionId, 'mark accepted');
      await quietly(deps.publishParticipant(sessionId, 'human:joined', { identity, teamMemberId: memberId, escalationId: handoff.escalationId }), sessionId, 'publish');
      await deps.say(sessionId, lateJoinLine(handoff.teamMemberName));
      return;
    }

    // Another teammate (or the assignee of nothing): visible, but changes nothing.
    await quietly(deps.publishParticipant(sessionId, 'human:joined', { identity, teamMemberId: memberId, escalationId: null }), sessionId, 'publish');
  }

  async function handleLeft(sessionId: string, participant: ParticipantInfo): Promise<void> {
    const memberId = humanOfSession(sessionId, participant);
    if (!memberId) return;
    presentIn(sessionId).delete(memberId);
    const current = active.get(sessionId);
    const theirs = current?.teamMemberId === memberId ? current : undefined;
    await quietly(
      deps.publishParticipant(sessionId, 'human:left', { identity: participant.identity, teamMemberId: memberId, escalationId: theirs?.escalationId ?? null }),
      sessionId,
      'publish',
    );
    if (!theirs || theirs.phase !== 'HUMAN_ACTIVE') return;

    const gen = theirs.generation;
    setTimer(sessionId, graceMs, async () => {
      const still = active.get(sessionId);
      if (!still || still.generation !== gen || still.phase !== 'HUMAN_ACTIVE' || presentIn(sessionId).has(memberId)) return;
      logger.info('Expert left and did not return; resuming the agent', { sessionId, escalationId: still.escalationId });
      await deps.resume(sessionId, still.escalationId, expertLeftLine(still.teamMemberName));
    });
  }

  return {
    escalate: (request) => withSessionLock(request.sessionId, () => startEscalation(request)),
    get: (sessionId) => active.get(sessionId),
    onParticipantJoined: (sessionId, participant) => withSessionLock(sessionId, () => handleJoined(sessionId, participant)),
    onParticipantLeft: (sessionId, participant) => withSessionLock(sessionId, () => handleLeft(sessionId, participant)),
    getRescheduleOffer: (sessionId) => offers.get(sessionId),
    setRescheduleOffer(sessionId, offer) {
      if (offer) offers.set(sessionId, offer);
      else offers.delete(sessionId);
    },
    release(sessionId, escalationId) {
      const current = active.get(sessionId);
      if (!current || (escalationId && current.escalationId !== escalationId)) return false;
      active.delete(sessionId);
      clearTimer(sessionId);
      return true;
    },
    clearSession(sessionId) {
      clearTimer(sessionId);
      active.delete(sessionId);
      timedOut.delete(sessionId);
      offers.delete(sessionId);
      present.delete(sessionId);
    },
    pendingTimers: () => timers.size,
  };
}
