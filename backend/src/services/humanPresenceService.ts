import { RoomEvent, type Room } from '@livekit/rtc-node';
import {
  ESCALATION_ACCEPT_TIMEOUT_SECONDS,
  HUMAN_REJOIN_GRACE_SECONDS,
  isTerminalSessionStatus,
  type SessionWebSocketEvent,
} from '@metamate/shared';
import { getConnection } from '../integrations/livekitAgentClient.js';
import { isLiveKitConfigured, listRoomParticipants } from '../integrations/livekitClient.js';
import {
  findActiveEscalationForMember,
  findActiveEscalationForSession,
  listAssignedActiveEscalations,
  listUnacceptedEscalationsBefore,
} from '../storage/escalationStore.js';
import { findSessionById } from '../storage/sessionStore.js';
import { findTeamMemberById } from '../storage/teamMemberStore.js';
import { logger } from '../utils/logger.js';
import { setSessionStatusQuiet } from './agentState.js';
import { agentSay } from './conversationService.js';
import { onEscalationResolved, onHumanJoined } from './demoOrchestratorService.js';
import { toTeamMemberSummary } from './dtoMappers.js';
import { closeEscalationsForEndedSession, expireUnacceptedEscalation, resolveEscalation } from './escalationService.js';
import { onSessionEvent } from './sessionEventBus.js';
import { publish } from './sessionHooks.js';

/**
 * Human presence + hand-off timers (Dev A: LiveKit participation; uses Dev B's escalation service).
 *
 *  - Presence: while a session has a hand-off in progress (or an expert in the call), the LiveKit
 *    server's participant list is the source of truth. It is polled every POLL_MS, and immediately
 *    when the agent's own room connection sees someone join or leave. Experts are recognised by the
 *    `role` attribute in their backend-issued token (participants cannot change it).
 *    Emits human:joined / human:left only on real changes, then tells the orchestrator.
 *  - Accept timeout: an ASSIGNED escalation not accepted within ESCALATION_ACCEPT_TIMEOUT_SECONDS
 *    becomes UNAVAILABLE; the agent stops waiting and says so.
 *  - Expert left without handing back: after HUMAN_REJOIN_GRACE_SECONDS (time to reload) the
 *    escalation is resolved and the agent resumes.
 *  - Session ended: in-progress hand-offs are closed.
 * The sweep is DB-driven, so hand-offs that were open when the backend restarted are still handled.
 */

const POLL_MS = 2_000;
const SWEEP_MS = 5_000;
const HUMAN_IDENTITY_PREFIX = 'human-';

interface PresentHuman {
  teamMemberId: string;
  name: string;
}

interface Watch {
  sessionId: string;
  roomName: string;
  present: Map<string, PresentHuman>;
  graceTimers: Map<string, NodeJS.Timeout>;
  polling: boolean;
  pollAgain: boolean;
}

const watches = new Map<string, Watch>();
const roomsWithListeners = new WeakSet<Room>();

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

function teamMemberIdFromIdentity(identity: string): string | null {
  return identity.startsWith(HUMAN_IDENTITY_PREFIX) ? identity.slice(HUMAN_IDENTITY_PREFIX.length) : null;
}

/** Instant re-check when the agent's own connection sees participants change (the poll still covers gaps). */
function attachAgentRoomListeners(watch: Watch): void {
  const room = getConnection(watch.roomName)?.room;
  if (!room || roomsWithListeners.has(room)) return;
  roomsWithListeners.add(room);
  const trigger = () => {
    const current = watches.get(watch.sessionId);
    if (current) void poll(current);
  };
  room.on(RoomEvent.ParticipantConnected, trigger);
  room.on(RoomEvent.ParticipantDisconnected, trigger);
}

async function ensureWatch(sessionId: string): Promise<void> {
  if (watches.has(sessionId) || !isLiveKitConfigured()) return;
  const session = await findSessionById(sessionId);
  if (!session || isTerminalSessionStatus(session.status)) return;
  if (watches.has(sessionId)) return; // created while we were reading
  const watch: Watch = { sessionId, roomName: session.roomName, present: new Map(), graceTimers: new Map(), polling: false, pollAgain: false };
  watches.set(sessionId, watch);
  attachAgentRoomListeners(watch);
  void poll(watch);
}

function unwatch(sessionId: string): void {
  const watch = watches.get(sessionId);
  if (!watch) return;
  for (const timer of watch.graceTimers.values()) clearTimeout(timer);
  watches.delete(sessionId);
}

async function humanJoined(watch: Watch, identity: string, human: PresentHuman): Promise<void> {
  const graceTimer = watch.graceTimers.get(human.teamMemberId);
  if (graceTimer) {
    clearTimeout(graceTimer);
    watch.graceTimers.delete(human.teamMemberId);
  }
  const [member, escalation] = await Promise.all([
    findTeamMemberById(human.teamMemberId),
    findActiveEscalationForMember(watch.sessionId, human.teamMemberId),
  ]);
  await publish(watch.sessionId, 'human:joined', {
    participantIdentity: identity,
    teamMember: member ? toTeamMemberSummary(member) : null,
    escalationId: escalation?.id ?? null,
  });
  if (escalation?.status === 'ACCEPTED') {
    setSessionStatusQuiet(watch.sessionId, true, escalation.id);
    await onHumanJoined(watch.sessionId);
  }
  logger.info('Expert joined the call', { sessionId: watch.sessionId, escalationId: escalation?.id ?? null });
}

async function humanLeft(watch: Watch, identity: string, human: PresentHuman): Promise<void> {
  const [member, escalation] = await Promise.all([
    findTeamMemberById(human.teamMemberId),
    findActiveEscalationForMember(watch.sessionId, human.teamMemberId),
  ]);
  await publish(watch.sessionId, 'human:left', {
    participantIdentity: identity,
    teamMember: member ? toTeamMemberSummary(member) : null,
    escalationId: escalation?.id ?? null,
  });
  logger.info('Expert left the call', { sessionId: watch.sessionId, escalationId: escalation?.id ?? null });
  if (escalation?.status !== 'ACCEPTED' || watch.graceTimers.has(human.teamMemberId)) return;

  // Left without handing back: give them time to come back (e.g. a reload), then resume the demo.
  const timer = setTimeout(() => {
    watch.graceTimers.delete(human.teamMemberId);
    const stillGone = ![...watch.present.values()].some((p) => p.teamMemberId === human.teamMemberId);
    if (!stillGone || watches.get(watch.sessionId) !== watch) return;
    void (async () => {
      const { escalation: resolved, changed } = await resolveEscalation(escalation.id);
      if (!changed) return;
      logger.info('Expert did not return; resuming the demo', { sessionId: watch.sessionId, escalationId: resolved.id });
      await onEscalationResolved(watch.sessionId);
    })().catch((error: unknown) => logger.warn('Auto hand-back failed', { sessionId: watch.sessionId, error: errorMessage(error) }));
  }, HUMAN_REJOIN_GRACE_SECONDS * 1000);
  timer.unref();
  watch.graceTimers.set(human.teamMemberId, timer);
}

/** Diffs the LiveKit participant list against what we last saw. Never runs twice at once per session. */
async function poll(watch: Watch): Promise<void> {
  if (watch.polling) {
    watch.pollAgain = true;
    return;
  }
  watch.polling = true;
  try {
    do {
      watch.pollAgain = false;
      attachAgentRoomListeners(watch);
      const participants = await listRoomParticipants(watch.roomName);
      const humans = new Map<string, PresentHuman>();
      for (const participant of participants) {
        const teamMemberId = teamMemberIdFromIdentity(participant.identity);
        if (participant.attributes['role'] !== 'HUMAN' || !teamMemberId) continue;
        humans.set(participant.identity, { teamMemberId, name: participant.name });
      }
      for (const [identity, human] of humans) {
        if (watch.present.has(identity)) continue;
        watch.present.set(identity, human);
        await humanJoined(watch, identity, human);
      }
      for (const [identity, human] of [...watch.present]) {
        if (humans.has(identity)) continue;
        watch.present.delete(identity);
        await humanLeft(watch, identity, human);
      }
      // Nothing left to track: no expert in the call, no hand-off in progress, no pending timer.
      if (watch.present.size === 0 && watch.graceTimers.size === 0 && !(await findActiveEscalationForSession(watch.sessionId))) {
        unwatch(watch.sessionId);
        return;
      }
    } while (watch.pollAgain);
  } catch (error) {
    logger.warn('Presence check failed', { sessionId: watch.sessionId, error: errorMessage(error) });
  } finally {
    watch.polling = false;
  }
}

/** ASSIGNED for too long: mark UNAVAILABLE and let the agent carry on. */
async function expireUnaccepted(): Promise<void> {
  const cutoff = new Date(Date.now() - ESCALATION_ACCEPT_TIMEOUT_SECONDS * 1000);
  for (const row of await listUnacceptedEscalationsBefore(cutoff)) {
    const session = await findSessionById(row.sessionId);
    if (!session || isTerminalSessionStatus(session.status)) {
      // The demo is over: the hand-off is closed, not "unavailable".
      await closeEscalationsForEndedSession(row.sessionId);
      continue;
    }
    const expired = await expireUnacceptedEscalation(row.id);
    if (!expired) continue;
    setSessionStatusQuiet(expired.sessionId, false);
    const member = expired.assignedTeamMemberId ? await findTeamMemberById(expired.assignedTeamMemberId) : null;
    const who = member?.name ?? 'My teammate';
    void agentSay(
      expired.sessionId,
      `${who} couldn't join right now. I'm happy to keep going with the demo, or you can pick a follow-up time on screen.`,
    ).catch((error: unknown) => logger.warn('Agent could not announce the timeout', { sessionId: expired.sessionId, error: errorMessage(error) }));
  }
}

function handleEvent(event: SessionWebSocketEvent): void {
  switch (event.type) {
    case 'escalation:assigned':
    case 'escalation:accepted':
      void ensureWatch(event.sessionId).catch((error: unknown) =>
        logger.warn('Could not start presence tracking', { sessionId: event.sessionId, error: errorMessage(error) }),
      );
      return;
    case 'session:ended':
    case 'session:updated': {
      if (!isTerminalSessionStatus(event.payload.session.status)) return;
      unwatch(event.sessionId);
      void closeEscalationsForEndedSession(event.sessionId).catch((error: unknown) =>
        logger.warn('Could not close hand-offs of an ended session', { sessionId: event.sessionId, error: errorMessage(error) }),
      );
      return;
    }
    default:
      return;
  }
}

let stopFn: (() => void) | null = null;

/** Starts presence tracking and hand-off timers. Call once at startup; returns a stop function. */
export function startHumanPresenceService(): () => void {
  if (stopFn) return stopFn;
  const unsubscribe = onSessionEvent(handleEvent);
  const pollTimer = setInterval(() => {
    for (const watch of watches.values()) void poll(watch);
  }, POLL_MS);
  let sweeping = false;
  const sweepTimer = setInterval(() => {
    if (sweeping) return;
    sweeping = true;
    expireUnaccepted()
      .catch((error: unknown) => logger.warn('Hand-off timeout sweep failed', { error: errorMessage(error) }))
      .finally(() => {
        sweeping = false;
      });
  }, SWEEP_MS);
  pollTimer.unref();
  sweepTimer.unref();

  // Resume tracking for hand-offs that were in progress before a restart.
  void listAssignedActiveEscalations()
    .then((rows) => Promise.all([...new Set(rows.map((row) => row.sessionId))].map((sessionId) => ensureWatch(sessionId))))
    .catch((error: unknown) => logger.warn('Could not resume presence tracking', { error: errorMessage(error) }));

  stopFn = () => {
    unsubscribe();
    clearInterval(pollTimer);
    clearInterval(sweepTimer);
    for (const sessionId of [...watches.keys()]) unwatch(sessionId);
    stopFn = null;
  };
  return stopFn;
}
