import { randomUUID } from 'node:crypto';
import {
  canTransitionSessionStatus,
  isTerminalSessionStatus,
  type CreateDemoSessionRequest,
  type CreateDemoSessionResponse,
  type DemoSession,
  type JoinDemoSessionResponse,
  type LiveKitConnection,
  type ParticipantRole,
  type Prospect,
  type SessionStatus,
} from '@metamate/shared';
import {
  createParticipantToken,
  createRoom,
  deleteRoom,
  isLiveKitConfigured,
} from '../integrations/livekitClient.js';
import { AppError } from '../middleware/errorHandler.js';
import { environment } from '../config/environment.js';
import { findProductById } from '../storage/productStore.js';
import { findJoinableEscalationForMember } from '../storage/escalationStore.js';
import { findTeamMemberById } from '../storage/teamMemberStore.js';
import type { DemoSessionRow, ProspectRow, TeamMemberRow } from '../storage/schema.js';
import {
  findSessionById,
  insertSessionWithProspect,
  updateSessionStatusIf,
  type SessionStatusExtra,
} from '../storage/sessionStore.js';
import { logger } from '../utils/logger.js';
import { publish } from './sessionHooks.js';
import { assertJoinKeysAvailable, signJoinGrant, verifyJoinGrant, type JoinGrant } from '../utils/sessionJoinToken.js';

/** How long the prospect's join key stays valid (covers waiting + the demo itself). */
const PROSPECT_JOIN_KEY_TTL_SECONDS = 4 * 60 * 60;
/** Scheduled demos: the key lasts until 4h after the start time, but never more than 14 days. */
const MAX_PROSPECT_JOIN_KEY_TTL_SECONDS = 14 * 24 * 60 * 60;

export interface CreateSessionOptions {
  type?: 'INSTANT' | 'SCHEDULED';
  scheduledFor?: Date;
  supportTeamMemberId?: string | null;
}

function prospectKeyTtl(options: CreateSessionOptions): number {
  if (!options.scheduledFor) return PROSPECT_JOIN_KEY_TTL_SECONDS;
  const untilStart = Math.ceil((options.scheduledFor.getTime() - Date.now()) / 1000);
  return Math.min(MAX_PROSPECT_JOIN_KEY_TTL_SECONDS, Math.max(PROSPECT_JOIN_KEY_TTL_SECONDS, untilStart + PROSPECT_JOIN_KEY_TTL_SECONDS));
}

/** Frontend link for a join key; the key is in the #fragment, so it never reaches a server or its logs. */
export function joinUrlFor(sessionId: string, joinKey: string): string {
  const origin = environment.allowedOrigins[0] ?? 'http://localhost:5173';
  return `${origin}/join/${sessionId}#invite=${encodeURIComponent(joinKey)}`;
}
/** Default lifetime of a human expert's invitation key (Dev B escalation flow). */
const HUMAN_JOIN_KEY_TTL_SECONDS = 30 * 60;

/** Participant identity conventions (stable; the room UI may rely on the prefix). */
export const participantIdentity = {
  prospect: (prospectId: string) => `prospect-${prospectId}`,
  human: (teamMemberId: string) => `human-${teamMemberId}`,
  agent: (sessionId: string) => `agent-${sessionId}`,
} as const;

/** Statuses in which the LiveKit room exists and participants may join. */
const JOINABLE: readonly SessionStatus[] = ['READY', 'IN_PROGRESS', 'ESCALATING'];

export function toDemoSessionDto(row: DemoSessionRow): DemoSession {
  // Explicit mapping: calendarEventId stays backend-only.
  return {
    id: row.id,
    productId: row.productId,
    prospectId: row.prospectId,
    type: row.type,
    roomName: row.roomName,
    status: row.status,
    assignedTeamMemberId: row.assignedTeamMemberId,
    supportTeamMemberId: row.supportTeamMemberId,
    failureReason: row.failureReason,
    scheduledFor: row.scheduledFor?.toISOString() ?? null,
    startedAt: row.startedAt?.toISOString() ?? null,
    endedAt: row.endedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toProspectDto(row: ProspectRow): Prospect {
  return { id: row.id, name: row.name, email: row.email, company: row.company, jobTitle: row.jobTitle, createdAt: row.createdAt.toISOString() };
}

function requireLiveKit(): void {
  if (!isLiveKitConfigured()) {
    throw new AppError(503, 'LIVEKIT_UNAVAILABLE', 'Live meetings are not configured on this server yet.');
  }
}

export async function requireSession(id: string): Promise<DemoSessionRow> {
  const session = await findSessionById(id);
  if (!session) throw new AppError(404, 'NOT_FOUND', 'Demo session not found');
  return session;
}

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Applies a lifecycle transition using the shared state machine, atomically
 * (compare-and-set on the current status). Throws 409 for a forbidden transition.
 * Exported for Dev B: use this instead of writing the status column directly.
 */
export async function transitionDemoSessionStatus(
  sessionId: string,
  to: SessionStatus,
  extra: SessionStatusExtra = {},
): Promise<DemoSession> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const current = await requireSession(sessionId);
    if (!canTransitionSessionStatus(current.status, to)) {
      throw new AppError(409, 'INVALID_STATUS_TRANSITION', `A ${current.status.toLowerCase()} demo session cannot become ${to.toLowerCase()}`);
    }
    const updated = await updateSessionStatusIf(sessionId, current.status, to, extra);
    if (updated) {
      const dto = toDemoSessionDto(updated);
      // After the write succeeded: every status change reaches the session's WebSocket subscribers.
      void publish(sessionId, 'session:updated', { session: dto });
      return dto;
    }
    // Status changed between read and write: re-read and re-validate.
  }
  throw new AppError(409, 'CONFLICT', 'The demo session changed at the same time. Please try again.');
}

// ---------- Session start hooks (the AI agent runtime starts here) ----------

type SessionStartHandler = (session: DemoSession) => Promise<void> | void;
const startHandlers: SessionStartHandler[] = [];

/**
 * Called once per session, right after the prospect's Start Demo moved it READY -> IN_PROGRESS.
 * Handlers run in the background (they may take a while, e.g. opening the cloud browser) and
 * must handle their own failures (e.g. via failDemoSession). Not called for repeated /start.
 */
export function onDemoSessionStarted(handler: SessionStartHandler): void {
  startHandlers.push(handler);
}

function runStartHandlers(session: DemoSession): void {
  for (const handler of startHandlers) {
    Promise.resolve()
      .then(() => handler(session))
      .catch((error: unknown) => logger.warn('Session start handler failed', { sessionId: session.id, error: errorMessage(error) }));
  }
}

// ---------- Session end hooks (Dev B registers cleanup: browser, AI agent, analytics) ----------

type SessionEndHandler = (session: DemoSession) => Promise<void> | void;
const endHandlers: SessionEndHandler[] = [];

/** Called once per session when it becomes COMPLETED or FAILED through this service. Best-effort. */
export function onDemoSessionEnded(handler: SessionEndHandler): void {
  endHandlers.push(handler);
}

async function runEndHandlers(session: DemoSession): Promise<void> {
  for (const handler of endHandlers) {
    try {
      await handler(session);
    } catch (error) {
      logger.warn('Session end handler failed', { sessionId: session.id, error: errorMessage(error) });
    }
  }
}

async function closeRoomQuietly(roomName: string, sessionId: string): Promise<void> {
  if (!isLiveKitConfigured()) return;
  try {
    const result = await deleteRoom(roomName);
    logger.info('LiveKit room closed', { sessionId, result });
  } catch (error) {
    logger.warn('Could not close LiveKit room', { sessionId, error: errorMessage(error) });
  }
}

/** Lifecycle position, for recognising a request to re-enter a setup stage the session has passed. */
const LIFECYCLE_RANK: Readonly<Record<SessionStatus, number>> = {
  CREATED: 0,
  INITIALIZING: 1,
  READY: 2,
  IN_PROGRESS: 3,
  ESCALATING: 3,
  COMPLETED: 4,
  FAILED: 4,
};

/**
 * Status requests from Dev B's orchestrator, registered via sessionHooks.setStatusHandler so this
 * service stays the single owner of session status. Same shared state machine, plus two tolerances
 * for the agent's fixed start sequence (INITIALIZING -> READY -> IN_PROGRESS):
 *  - asking for the current status, or for an earlier setup stage the session has already passed
 *    (sessions are READY as soon as their room exists), is a no-op;
 *  - asking to end an already-ended session is a no-op.
 * Reviving an ended session or skipping ahead illegally still fails with 409.
 * Terminal requests also close the LiveKit room; they don't run onDemoSessionEnded handlers,
 * because the orchestrator calling this is already doing its own cleanup.
 */
export async function applyRequestedStatus(sessionId: string, to: SessionStatus, extra: SessionStatusExtra = {}): Promise<void> {
  const current = (await requireSession(sessionId)).status;
  if (current === to) return;
  if (canTransitionSessionStatus(current, to)) {
    const terminal = isTerminalSessionStatus(to);
    const updated = await transitionDemoSessionStatus(sessionId, to, terminal ? { endedAt: new Date(), ...extra } : extra);
    if (terminal) await closeRoomQuietly(updated.roomName, sessionId);
    return;
  }
  if (isTerminalSessionStatus(current) && isTerminalSessionStatus(to)) return;
  if (!isTerminalSessionStatus(current) && LIFECYCLE_RANK[to] < LIFECYCLE_RANK[current]) return;
  throw new AppError(409, 'INVALID_STATUS_TRANSITION', `A ${current.toLowerCase()} demo session cannot become ${to.toLowerCase()}`);
}

/** Re-creates the room if LiveKit closed it after its empty timeout (idempotent otherwise). */
async function ensureRoom(session: DemoSessionRow): Promise<void> {
  try {
    await createRoom(session.roomName, { sessionId: session.id, productId: session.productId });
  } catch (error) {
    logger.error('LiveKit room check failed', { sessionId: session.id, error: errorMessage(error) });
    throw new AppError(502, 'LIVEKIT_ERROR', 'The meeting service is not reachable right now. Please try again.');
  }
}

// ---------- Public API flows ----------

/**
 * POST /api/demo-sessions (Admin): prospect + INSTANT session + LiveKit room, and the prospect's join key.
 * Also used by scheduling (type SCHEDULED, scheduledFor, standby Support person).
 */
export async function createDemoSession(request: CreateDemoSessionRequest, options: CreateSessionOptions = {}): Promise<CreateDemoSessionResponse> {
  // Fail before writing anything if the meeting can't be set up.
  requireLiveKit();
  assertJoinKeysAvailable();
  const product = await findProductById(request.productId);
  if (!product) throw new AppError(404, 'NOT_FOUND', 'Product not found');

  const sessionId = randomUUID();
  const roomName = `mm-${sessionId}`;
  // Always a new prospect row: matching by email would reveal or mix up another person's details.
  const { prospect, session } = await insertSessionWithProspect(
    {
      name: request.prospect.name,
      email: request.prospect.email,
      company: request.prospect.company ?? null,
      jobTitle: request.prospect.jobTitle ?? null,
    },
    {
      id: sessionId,
      productId: product.id,
      type: options.type ?? 'INSTANT',
      roomName,
      status: 'CREATED',
      scheduledFor: options.scheduledFor ?? null,
      supportTeamMemberId: options.supportTeamMemberId ?? null,
    },
  );

  await transitionDemoSessionStatus(session.id, 'INITIALIZING');
  try {
    await createRoom(roomName, { sessionId, productId: product.id });
  } catch (error) {
    logger.error('LiveKit room creation failed', { sessionId, error: errorMessage(error) });
    await transitionDemoSessionStatus(sessionId, 'FAILED', { failureReason: 'The meeting room could not be created.' }).catch(
      (failError: unknown) => logger.error('Could not mark session as failed', { sessionId, error: errorMessage(failError) }),
    );
    throw new AppError(502, 'LIVEKIT_ERROR', 'Could not create the meeting room. Please try again.');
  }

  let ready: DemoSession;
  try {
    ready = await transitionDemoSessionStatus(sessionId, 'READY');
  } catch (error) {
    // The room exists but the DB doesn't say so: don't leave an orphaned room behind.
    await closeRoomQuietly(roomName, sessionId);
    await transitionDemoSessionStatus(sessionId, 'FAILED', { failureReason: 'The meeting room could not be prepared.' }).catch(() => undefined);
    throw error;
  }

  const joinKey = signJoinGrant(
    { sessionId, role: 'PROSPECT', subject: prospect.id, name: prospect.name },
    prospectKeyTtl(options),
  );
  logger.info('Demo session created', { sessionId, productId: product.id, type: options.type ?? 'INSTANT' });
  return { session: ready, prospect: toProspectDto(prospect), joinKey, prospectJoinUrl: joinUrlFor(sessionId, joinKey) };
}

export async function getDemoSession(id: string): Promise<DemoSession> {
  return toDemoSessionDto(await requireSession(id));
}

/** Verifies a join key for this session. Never says why a key failed (expired vs tampered). */
function authorize(sessionId: string, joinKey: string, allowed: readonly ParticipantRole[]): JoinGrant {
  assertJoinKeysAvailable();
  const grant = verifyJoinGrant(joinKey);
  if (!grant || grant.sessionId !== sessionId) {
    throw new AppError(401, 'INVALID_JOIN_KEY', 'This join link is invalid or has expired.');
  }
  if (!allowed.includes(grant.role)) {
    throw new AppError(403, 'FORBIDDEN', 'This join link does not allow that action.');
  }
  return grant;
}

export interface AuthorizedParticipant {
  grant: JoinGrant;
  session: DemoSessionRow;
  /** Set for HUMAN grants: the invited team member (still exists). */
  teamMember: TeamMemberRow | null;
}

/**
 * Full participant check for any session-scoped request (HTTP or WebSocket): signature, expiry,
 * session, allowed role, and that the subject is this session's prospect or an existing team member.
 * Every failure is the same 401 so a caller cannot probe which part was wrong. Does not check status.
 */
export async function authorizeSessionParticipant(
  sessionId: string,
  joinKey: string | null | undefined,
  allowed: readonly ParticipantRole[],
): Promise<AuthorizedParticipant> {
  if (!joinKey) throw new AppError(401, 'INVALID_JOIN_KEY', 'This join link is invalid or has expired.');
  const grant = authorize(sessionId, joinKey, allowed);
  const session = await requireSession(sessionId);
  let teamMember: TeamMemberRow | null = null;
  if (grant.role === 'PROSPECT' && grant.subject !== session.prospectId) {
    throw new AppError(401, 'INVALID_JOIN_KEY', 'This join link is invalid or has expired.');
  }
  if (grant.role === 'HUMAN') {
    teamMember = await findTeamMemberById(grant.subject);
    if (!teamMember) throw new AppError(401, 'INVALID_JOIN_KEY', 'This join link is invalid or has expired.');
  }
  return { grant, session, teamMember };
}

/** POST /api/demo-sessions/:id/join: LiveKit token for the participant named in the join key. */
export async function joinDemoSession(id: string, joinKey: string): Promise<JoinDemoSessionResponse> {
  // AGENT keys are never accepted over HTTP; the agent uses createAgentConnection in-process.
  const { grant, session } = await authorizeSessionParticipant(id, joinKey, ['PROSPECT', 'HUMAN']);
  if (isTerminalSessionStatus(session.status)) throw new AppError(409, 'SESSION_ENDED', 'This demo has already ended.');
  if (!JOINABLE.includes(session.status)) throw new AppError(409, 'SESSION_NOT_READY', 'This demo is not ready to join yet.');
  requireLiveKit();
  // An invited expert gets media access only while the session's current hand-off is assigned to them
  // (waiting for them, in progress, or a late arrival). Entering the room is what marks it ACCEPTED.
  if (grant.role === 'HUMAN' && !(await findJoinableEscalationForMember(id, grant.subject))) {
    throw new AppError(409, 'NO_OPEN_HANDOFF', 'There is no open hand-off for you in this demo any more.');
  }

  await ensureRoom(session);
  const identity = grant.role === 'PROSPECT' ? participantIdentity.prospect(grant.subject) : participantIdentity.human(grant.subject);
  const livekit = await createParticipantToken({ roomName: session.roomName, identity, name: grant.name, role: grant.role, sessionId: session.id });
  return { session: toDemoSessionDto(session), role: grant.role, livekit };
}

/** POST /api/demo-sessions/:id/start: READY -> IN_PROGRESS. Idempotent once in progress. */
export async function startDemoSession(id: string, joinKey: string): Promise<DemoSession> {
  authorize(id, joinKey, ['PROSPECT', 'HUMAN']);
  const session = await requireSession(id);
  if (session.status === 'IN_PROGRESS' || session.status === 'ESCALATING') return toDemoSessionDto(session);
  const started = await transitionDemoSessionStatus(id, 'IN_PROGRESS', { startedAt: new Date() });
  runStartHandlers(started);
  return started;
}

/**
 * POST /api/demo-sessions/:id/end: -> COMPLETED, closes the room. Repeated calls return the ended session.
 * Only the prospect who owns the demo may end it for everyone; invited humans can only leave.
 * (The backend ends it too, e.g. completeDemoSession from the agent.)
 */
export async function endDemoSession(id: string, joinKey: string): Promise<DemoSession> {
  authorize(id, joinKey, ['PROSPECT']);
  return finishSession(id, 'COMPLETED');
}

async function finishSession(id: string, to: 'COMPLETED' | 'FAILED', failureReason?: string): Promise<DemoSession> {
  const session = await requireSession(id);
  if (isTerminalSessionStatus(session.status)) {
    await closeRoomQuietly(session.roomName, id); // safe retry of a cleanup that failed earlier
    return toDemoSessionDto(session);
  }
  let ended: DemoSession;
  try {
    ended = await transitionDemoSessionStatus(id, to, { endedAt: new Date(), ...(failureReason ? { failureReason } : {}) });
  } catch (error) {
    // Lost a race with another end/fail: report the final state instead of an error.
    const latest = await requireSession(id);
    if (!isTerminalSessionStatus(latest.status)) throw error;
    ended = toDemoSessionDto(latest);
    await closeRoomQuietly(latest.roomName, id);
    return ended;
  }
  await closeRoomQuietly(ended.roomName, id);
  await runEndHandlers(ended);
  return ended;
}

// ---------- Backend-only boundary for Dev B (never exposed over HTTP) ----------

/** LiveKit connection for the AI agent of this session (identity agent-<sessionId>, role AGENT). */
export async function createAgentConnection(sessionId: string): Promise<LiveKitConnection> {
  requireLiveKit();
  const session = await requireSession(sessionId);
  if (!JOINABLE.includes(session.status)) throw new AppError(409, 'SESSION_NOT_READY', 'This demo session is not joinable.');
  await ensureRoom(session);
  return createParticipantToken({
    roomName: session.roomName,
    identity: participantIdentity.agent(sessionId),
    name: 'MetaMate',
    role: 'AGENT',
    sessionId,
  });
}

/** Join key for an invited human expert (escalation accept flow). Send it only to that person. */
export function issueHumanJoinKey(sessionId: string, teamMemberId: string, name: string, ttlSeconds = HUMAN_JOIN_KEY_TTL_SECONDS): string {
  return signJoinGrant({ sessionId, role: 'HUMAN', subject: teamMemberId, name }, ttlSeconds);
}

export interface HumanInvitation {
  /** Frontend link; the join key is in the #fragment, so it never reaches a server or its logs. */
  inviteUrl: string;
  expiresAt: string;
  teamMemberName: string;
}

/**
 * Invitation for a team member to join a running demo (escalation accept / notification flow).
 * Send the link only to that person. Backend-only: never expose this over an unauthenticated route.
 */
export async function createHumanInvitation(
  sessionId: string,
  teamMemberId: string,
  ttlSeconds = HUMAN_JOIN_KEY_TTL_SECONDS,
): Promise<HumanInvitation> {
  const session = await requireSession(sessionId);
  if (isTerminalSessionStatus(session.status)) throw new AppError(409, 'SESSION_ENDED', 'This demo has already ended.');
  const member = await findTeamMemberById(teamMemberId);
  if (!member) throw new AppError(404, 'NOT_FOUND', 'Team member not found');
  const joinKey = issueHumanJoinKey(sessionId, member.id, member.name, ttlSeconds);
  return {
    inviteUrl: joinUrlFor(sessionId, joinKey),
    expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
    teamMemberName: member.name,
  };
}

/** Ends the session from the backend (e.g. the agent finished). Same cleanup as the HTTP end. */
export function completeDemoSession(sessionId: string): Promise<DemoSession> {
  return finishSession(sessionId, 'COMPLETED');
}

/** Marks the session FAILED with a short, user-safe reason and closes the room. */
export function failDemoSession(sessionId: string, failureReason: string): Promise<DemoSession> {
  return finishSession(sessionId, 'FAILED', failureReason.slice(0, 200));
}
