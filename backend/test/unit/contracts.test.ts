import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ConversationMessage, DemoSession, Escalation } from '@metamate/shared';
import { toDemoSession, toEscalation, toMessage } from '../../src/services/dtoMappers.js';
import { getQuietEscalationId, isSessionQuiet, setSessionStatusQuiet } from '../../src/services/agentState.js';

const now = new Date('2026-12-11T10:00:00Z');

describe('shared contract mappers', () => {
  it('maps a session row to the DemoSession contract', () => {
    const dto: DemoSession = toDemoSession({
      id: 'a', productId: 'p', prospectId: 'q', type: 'INSTANT', roomName: 'r', status: 'READY',
      assignedTeamMemberId: null, calendarEventId: 'secret-event', failureReason: null, scheduledFor: null,
      startedAt: now, endedAt: null, createdAt: now, updatedAt: now,
    });
    assert.equal(dto.startedAt, now.toISOString());
    assert.equal('calendarEventId' in dto, false);
  });
  it('maps messages incl. speakerName and ISO timestamp', () => {
    const dto: ConversationMessage = toMessage({ id: 'm', sequence: 3, sessionId: 's', speaker: 'AGENT', teamMemberId: null, text: 'hi', createdAt: now }, 'MetaMate');
    assert.deepEqual([dto.sequence, dto.speakerName, dto.timestamp], [3, 'MetaMate', now.toISOString()]);
  });
  it('maps escalations with nullable timestamps', () => {
    const dto: Escalation = toEscalation({
      id: 'e', sessionId: 's', question: 'q', reason: 'r', category: 'PRICING', requiredRole: 'SALES',
      assignedTeamMemberId: null, status: 'REQUESTED', createdAt: now, acceptedAt: null, resolvedAt: null,
    });
    assert.equal(dto.acceptedAt, null);
    assert.equal(dto.createdAt, now.toISOString());
  });
});

describe('handoff quiet state', () => {
  it('tracks quiet per session and clears on resume', () => {
    setSessionStatusQuiet('s1', true, 'esc1');
    assert.equal(isSessionQuiet('s1'), true);
    assert.equal(getQuietEscalationId('s1'), 'esc1');
    assert.equal(isSessionQuiet('s2'), false);
    setSessionStatusQuiet('s1', false);
    assert.equal(isSessionQuiet('s1'), false);
  });
});
