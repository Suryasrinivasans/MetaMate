import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import type { EscalationStatus } from '@metamate/shared';
import { AppError } from '../../src/middleware/errorHandler.js';
import {
  createHandoffCoordinator,
  teamMemberIdFromIdentity,
  type EscalationRequest,
  type HandoffDeps,
  type ParticipantInfo,
} from '../../src/services/handoffCoordinator.js';
import type { EscalationRow, TeamMemberRow } from '../../src/storage/schema.js';

const now = new Date('2026-12-11T10:00:00Z');
const priya: TeamMemberRow = {
  id: 'member-priya', name: 'Priya', email: 'priya@example.com', role: 'SALES', availabilityStatus: 'AVAILABLE', createdAt: now, updatedAt: now,
};
const request: EscalationRequest = { sessionId: 'session-1', question: 'Can I get 30% off?', reason: 'Pricing', category: 'DISCOUNT', requiredRole: 'SALES' };
const JOIN_TIMEOUT = 120_000;
const GRACE = 20_000;

/** setImmediate is not mocked: lets queued promise chains (session lock, async deps) settle. */
const tick = () => new Promise((resolve) => setImmediate(resolve));
async function flush(): Promise<void> {
  for (let i = 0; i < 20; i++) await tick();
}

const human = (memberId: string, sessionId = 'session-1'): ParticipantInfo => ({ identity: `human-${memberId}`, name: memberId, role: 'HUMAN', sessionId });

interface FakeOptions {
  owner?: TeamMemberRow | null;
  invitationError?: Error;
  pickError?: Error;
  notifyError?: Error;
  invitationExpiresAt?: string;
}

/** In-memory fakes for every side effect; records calls so tests can assert on them. */
function fakes(options: FakeOptions = {}) {
  const rows = new Map<string, EscalationRow>();
  const calls = {
    open: 0,
    invitations: [] as Array<{ sessionId: string; teamMemberId: string }>,
    quiet: [] as Array<[string, boolean, string | undefined]>,
    notified: [] as Array<{ escalationId: string; memberId: string; inviteUrl: string }>,
    accepted: [] as Array<{ escalationId: string; teamMemberId: string }>,
    said: [] as string[],
    events: [] as Array<{ type: string; teamMemberId: string | null; escalationId: string | null }>,
    resumed: [] as Array<{ escalationId: string; line: string }>,
  };
  const set = (row: EscalationRow, status: EscalationStatus, assignedTeamMemberId = row.assignedTeamMemberId): EscalationRow => {
    const next = { ...row, status, assignedTeamMemberId };
    rows.set(row.id, next);
    return next;
  };
  let quiet = false;
  const deps: HandoffDeps = {
    async openEscalation(r) {
      calls.open++;
      await tick(); // simulate DB latency so concurrent calls genuinely overlap
      const row: EscalationRow = {
        id: `esc-${calls.open}`, sessionId: r.sessionId, question: r.question, reason: r.reason, category: r.category,
        requiredRole: r.requiredRole, assignedTeamMemberId: null, status: 'REQUESTED', createdAt: now, acceptedAt: null, resolvedAt: null,
      };
      rows.set(row.id, row);
      return row;
    },
    getEscalation: async (id) => rows.get(id),
    async pickOwner() {
      if (options.pickError) throw options.pickError;
      return { member: options.owner === undefined ? priya : options.owner, basis: 'status-only' };
    },
    async createInvitation(sessionId, teamMemberId) {
      calls.invitations.push({ sessionId, teamMemberId });
      if (options.invitationError) throw options.invitationError;
      return { inviteUrl: 'http://localhost:5173/join/session-1#invite=SECRET', expiresAt: options.invitationExpiresAt ?? '2999-01-01T00:00:00.000Z', teamMemberName: 'Priya' };
    },
    assign: async (row, member) => set(row, 'ASSIGNED', member.id),
    markUnavailable: async (row) => set(row, 'UNAVAILABLE'),
    async markAccepted(escalationId, teamMemberId) {
      calls.accepted.push({ escalationId, teamMemberId });
      const row = rows.get(escalationId);
      if (row) set(row, 'ACCEPTED');
    },
    setQuiet: (sessionId, q, escalationId) => {
      quiet = q;
      calls.quiet.push([sessionId, q, escalationId]);
    },
    say: async (_sessionId, text) => {
      calls.said.push(text);
    },
    publishParticipant: async (_sessionId, type, p) => {
      calls.events.push({ type, teamMemberId: p.teamMemberId, escalationId: p.escalationId });
    },
    resume: async (_sessionId, escalationId, line) => {
      calls.resumed.push({ escalationId, line });
    },
    async notifyExpert({ escalation, member, invitation }) {
      calls.notified.push({ escalationId: escalation.id, memberId: member.id, inviteUrl: invitation.inviteUrl });
      if (options.notifyError) throw options.notifyError;
    },
  };
  const coordinator = createHandoffCoordinator(deps, { joinTimeoutMs: JOIN_TIMEOUT, disconnectGraceMs: GRACE });
  return { deps, rows, calls, coordinator, isQuiet: () => quiet };
}

describe('handoff coordinator: escalation and invitation', () => {
  it('assigns the owner, creates one invitation for the right session and member, and goes quiet', async () => {
    const { calls, coordinator } = fakes();
    const outcome = await coordinator.escalate(request);

    assert.equal(outcome.kind, 'LIVE_HANDOFF');
    assert.equal(outcome.escalation.status, 'ASSIGNED');
    assert.equal(outcome.escalation.assignedTeamMemberId, priya.id);
    assert.deepEqual(calls.invitations, [{ sessionId: 'session-1', teamMemberId: priya.id }]);
    assert.deepEqual(calls.quiet, [['session-1', true, outcome.escalation.id]]);
    assert.match(outcome.agentMessage, /AI assistant/);
    assert.match(outcome.agentMessage, /inviting Priya/);

    const active = coordinator.get('session-1');
    assert.equal(active?.phase, 'WAITING_FOR_EXPERT');
    assert.equal(active?.escalationId, outcome.escalation.id);
    assert.equal(JSON.stringify(active).includes('SECRET'), false, 'the join key must not be kept in handoff state');
    coordinator.clearSession('session-1');
  });

  it('concurrent triggers create exactly one escalation and one invitation', async () => {
    const { calls, coordinator } = fakes();
    const [first, second] = await Promise.all([coordinator.escalate(request), coordinator.escalate(request)]);
    assert.equal(calls.open, 1);
    assert.equal(calls.invitations.length, 1);
    assert.equal(first.kind, 'LIVE_HANDOFF');
    assert.equal(second.kind, 'ALREADY_ACTIVE');
    assert.equal(second.escalation.id, first.escalation.id);
    assert.equal(second.agentMessage, '', 'a duplicate request must not make the agent speak again');
    coordinator.clearSession('session-1');
  });

  it('sessions are independent', async () => {
    const { calls, coordinator } = fakes();
    await Promise.all([coordinator.escalate(request), coordinator.escalate({ ...request, sessionId: 'session-2' })]);
    assert.deepEqual(calls.invitations.map((i) => i.sessionId).sort(), ['session-1', 'session-2']);
    coordinator.clearSession('session-1');
    coordinator.clearSession('session-2');
  });

  it('invitation failure falls back honestly: unavailable, not quiet, offers a call, no join claim', async () => {
    const { calls, coordinator } = fakes({ invitationError: new AppError(409, 'SESSION_ENDED', 'This demo has already ended.') });
    const outcome = await coordinator.escalate(request);
    assert.equal(outcome.kind, 'FOLLOW_UP');
    assert.equal(outcome.escalation.status, 'UNAVAILABLE');
    assert.equal(calls.quiet.length, 0);
    assert.equal(coordinator.get('session-1'), undefined);
    assert.equal(coordinator.getRescheduleOffer('session-1')?.escalationId, outcome.escalation.id);
    assert.doesNotMatch(outcome.agentMessage, /inviting|joining|bringing in/i);
    assert.match(outcome.agentMessage, /schedule a call/);
  });

  it('nobody available: offer to schedule with the role team, no invitation, no timer', async () => {
    const { calls, coordinator } = fakes({ owner: null });
    const outcome = await coordinator.escalate(request);
    assert.equal(outcome.kind, 'FOLLOW_UP');
    assert.equal(calls.invitations.length, 0);
    assert.equal(coordinator.pendingTimers(), 0);
    assert.match(outcome.agentMessage, /Nobody from our sales team/);
    assert.deepEqual(coordinator.getRescheduleOffer('session-1'), {
      escalationId: outcome.escalation.id, question: request.question, role: 'SALES', teamMemberId: null, teamMemberName: null, attempts: 0,
    });
  });

  it('expert selection failure is treated as unavailable instead of leaving the escalation open', async () => {
    const { coordinator } = fakes({ pickError: new Error('db down') });
    const outcome = await coordinator.escalate(request);
    assert.equal(outcome.kind, 'FOLLOW_UP');
    assert.equal(outcome.escalation.status, 'UNAVAILABLE');
  });

  it('an active handoff whose row disappeared does not block new escalations', async () => {
    const { rows, coordinator } = fakes();
    const first = await coordinator.escalate(request);
    rows.delete(first.escalation.id);
    const second = await coordinator.escalate(request);
    assert.equal(second.kind, 'LIVE_HANDOFF');
    coordinator.clearSession('session-1');
  });
});

describe('handoff coordinator: expert notification', () => {
  it('notifies the assigned expert once, with their own invitation', async () => {
    const { calls, coordinator } = fakes();
    const [outcome] = await Promise.all([coordinator.escalate(request), coordinator.escalate(request)]);
    await flush();
    assert.deepEqual(calls.notified, [{ escalationId: outcome.escalation.id, memberId: priya.id, inviteUrl: 'http://localhost:5173/join/session-1#invite=SECRET' }]);
    coordinator.clearSession('session-1');
  });

  it('a failing notification never breaks the escalation', async () => {
    const { coordinator } = fakes({ notifyError: new Error('calendar exploded') });
    const outcome = await coordinator.escalate(request);
    await flush();
    assert.equal(outcome.kind, 'LIVE_HANDOFF');
    coordinator.clearSession('session-1');
  });

  it('a slow notification does not delay what the agent says', async () => {
    const { deps, coordinator } = fakes();
    deps.notifyExpert = () => new Promise<void>(() => undefined);
    const outcome = await coordinator.escalate(request);
    assert.equal(outcome.kind, 'LIVE_HANDOFF');
    coordinator.clearSession('session-1');
  });

  it('no notification when nobody is available or the invitation failed', async () => {
    const none = fakes({ owner: null });
    await none.coordinator.escalate(request);
    const failed = fakes({ invitationError: new Error('boom') });
    await failed.coordinator.escalate(request);
    await flush();
    assert.equal(none.calls.notified.length + failed.calls.notified.length, 0);
  });
});

describe('handoff coordinator: waiting, timeout and intervention (fake timers)', () => {
  beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }));
  afterEach(() => mock.timers.reset());

  it('times out after 120 s: resumes, marks UNAVAILABLE, offers a call and never answers the question', async () => {
    const { calls, rows, coordinator, isQuiet } = fakes();
    const outcome = await coordinator.escalate(request);
    assert.equal(coordinator.pendingTimers(), 1);

    mock.timers.tick(JOIN_TIMEOUT - 1);
    await flush();
    assert.equal(coordinator.get('session-1')?.phase, 'WAITING_FOR_EXPERT');
    assert.equal(calls.said.length, 0);

    mock.timers.tick(1);
    await flush();
    assert.equal(coordinator.get('session-1'), undefined);
    assert.equal(isQuiet(), false);
    assert.equal(rows.get(outcome.escalation.id)?.status, 'UNAVAILABLE');
    assert.equal(calls.said.length, 1);
    assert.match(calls.said[0]!, /Priya couldn't join just now/);
    assert.match(calls.said[0]!, /schedule a call/);
    assert.doesNotMatch(calls.said[0]!, /\d+\s?%|\$\d|discount/i, 'the timeout line must not answer the pricing question');
    assert.equal(coordinator.getRescheduleOffer('session-1')?.teamMemberId, priya.id);
  });

  it('only the assigned expert joining this session cancels the timer', async () => {
    const { calls, rows, coordinator, isQuiet } = fakes();
    const outcome = await coordinator.escalate(request);

    await coordinator.onParticipantJoined('session-1', { identity: 'prospect-1', name: 'Pat', role: 'PROSPECT', sessionId: 'session-1' });
    await coordinator.onParticipantJoined('session-1', human('member-arjun'));
    await coordinator.onParticipantJoined('session-1', human(priya.id, 'session-other'));
    await coordinator.onParticipantJoined('session-1', { ...human(priya.id), role: 'PROSPECT' }); // forged identity, wrong role
    assert.equal(coordinator.get('session-1')?.phase, 'WAITING_FOR_EXPERT');
    assert.equal(coordinator.pendingTimers(), 1);
    assert.deepEqual(calls.events, [{ type: 'human:joined', teamMemberId: 'member-arjun', escalationId: null }]);

    await coordinator.onParticipantJoined('session-1', human(priya.id));
    assert.equal(coordinator.get('session-1')?.phase, 'HUMAN_ACTIVE');
    assert.equal(coordinator.pendingTimers(), 0);
    assert.deepEqual(calls.accepted, [{ escalationId: outcome.escalation.id, teamMemberId: priya.id }]);
    assert.equal(rows.get(outcome.escalation.id)?.status, 'ACCEPTED');
    assert.deepEqual(calls.events.at(-1), { type: 'human:joined', teamMemberId: priya.id, escalationId: outcome.escalation.id });

    mock.timers.tick(JOIN_TIMEOUT * 3);
    await flush();
    assert.equal(calls.said.length, 0, 'the agent stays silent while the expert is handling it');
    assert.equal(isQuiet(), true);
  });

  it('the expert leaving starts a grace period; no return => resume with an honest line', async () => {
    const { calls, coordinator } = fakes();
    const outcome = await coordinator.escalate(request);
    await coordinator.onParticipantJoined('session-1', human(priya.id));
    await coordinator.onParticipantLeft('session-1', human(priya.id));
    assert.deepEqual(calls.events.at(-1), { type: 'human:left', teamMemberId: priya.id, escalationId: outcome.escalation.id });

    mock.timers.tick(GRACE - 1);
    await flush();
    assert.equal(calls.resumed.length, 0);
    mock.timers.tick(1);
    await flush();
    assert.deepEqual(calls.resumed, [{ escalationId: outcome.escalation.id, line: 'It looks like Priya has stepped out of the call.' }]);
  });

  it('a reconnect within the grace period keeps the human in control', async () => {
    const { calls, coordinator } = fakes();
    await coordinator.escalate(request);
    await coordinator.onParticipantJoined('session-1', human(priya.id));
    await coordinator.onParticipantLeft('session-1', human(priya.id));
    mock.timers.tick(GRACE / 2);
    await coordinator.onParticipantJoined('session-1', human(priya.id));
    mock.timers.tick(GRACE * 2);
    await flush();
    assert.equal(calls.resumed.length, 0);
    assert.equal(coordinator.get('session-1')?.phase, 'HUMAN_ACTIVE');
  });

  it('a late join after the timeout takes over again without cutting speech, and withdraws the offer', async () => {
    const { calls, coordinator, isQuiet } = fakes();
    const outcome = await coordinator.escalate(request);
    mock.timers.tick(JOIN_TIMEOUT);
    await flush();
    const timeoutGeneration = 1;

    await coordinator.onParticipantJoined('session-1', human(priya.id));
    const active = coordinator.get('session-1');
    assert.equal(active?.phase, 'HUMAN_ACTIVE');
    assert.equal(active?.escalationId, outcome.escalation.id);
    assert.ok((active?.generation ?? 0) > timeoutGeneration);
    assert.equal(isQuiet(), true);
    assert.equal(coordinator.getRescheduleOffer('session-1'), undefined);
    assert.equal(calls.said.at(-1), 'Priya has just joined the call, so I\'ll hand over to them.');
    assert.equal(calls.accepted.length, 1);
  });

  it('a late join after the invitation expired is ignored', async () => {
    const { coordinator } = fakes({ invitationExpiresAt: '2000-01-01T00:00:00.000Z' });
    await coordinator.escalate(request);
    mock.timers.tick(JOIN_TIMEOUT);
    await flush();
    await coordinator.onParticipantJoined('session-1', human(priya.id));
    assert.equal(coordinator.get('session-1'), undefined);
    assert.ok(coordinator.getRescheduleOffer('session-1'));
  });

  it('session end cancels every timer; nothing fires afterwards', async () => {
    const { calls, rows, coordinator } = fakes();
    const outcome = await coordinator.escalate(request);
    coordinator.clearSession('session-1');
    assert.equal(coordinator.pendingTimers(), 0);
    mock.timers.tick(JOIN_TIMEOUT * 2);
    await flush();
    assert.equal(calls.said.length, 0);
    assert.equal(rows.get(outcome.escalation.id)?.status, 'ASSIGNED');
    assert.equal(coordinator.getRescheduleOffer('session-1'), undefined);
  });

  it('a stale timer from a released handoff cannot affect the next escalation', async () => {
    const { calls, coordinator } = fakes();
    const first = await coordinator.escalate(request);
    mock.timers.tick(JOIN_TIMEOUT / 2);
    assert.equal(coordinator.release('session-1', first.escalation.id), true);
    const second = await coordinator.escalate({ ...request, question: 'And the contract?' });

    mock.timers.tick(JOIN_TIMEOUT / 2); // when the first timer would have fired
    await flush();
    assert.equal(calls.said.length, 0);
    assert.equal(coordinator.get('session-1')?.escalationId, second.escalation.id);

    mock.timers.tick(JOIN_TIMEOUT / 2); // the second handoff's own timeout
    await flush();
    assert.equal(calls.said.length, 1);
    assert.equal(coordinator.getRescheduleOffer('session-1')?.escalationId, second.escalation.id);
  });

  it('a repeat escalation to an expert who is still in the call needs no waiting', async () => {
    const { calls, coordinator } = fakes();
    await coordinator.onParticipantJoined('session-1', human(priya.id)); // stayed after an earlier handback
    const outcome = await coordinator.escalate(request);
    await flush();
    assert.equal(outcome.kind, 'LIVE_HANDOFF');
    assert.equal(coordinator.get('session-1')?.phase, 'HUMAN_ACTIVE');
    assert.equal(coordinator.pendingTimers(), 0);
    assert.equal(calls.notified.length, 0);
    assert.match(outcome.agentMessage, /already on the call/);
    coordinator.clearSession('session-1');
  });

  it('a new escalation withdraws an earlier reschedule offer', async () => {
    const { coordinator } = fakes();
    await coordinator.escalate(request);
    mock.timers.tick(JOIN_TIMEOUT);
    await flush();
    assert.ok(coordinator.getRescheduleOffer('session-1'));
    await coordinator.escalate({ ...request, question: 'Different question' });
    assert.equal(coordinator.getRescheduleOffer('session-1'), undefined);
    coordinator.clearSession('session-1');
  });
});

describe('participant identity', () => {
  it('parses human-<teamMemberId> only', () => {
    assert.equal(teamMemberIdFromIdentity('human-abc'), 'abc');
    assert.equal(teamMemberIdFromIdentity('prospect-abc'), null);
    assert.equal(teamMemberIdFromIdentity('agent-s1'), null);
  });
});
