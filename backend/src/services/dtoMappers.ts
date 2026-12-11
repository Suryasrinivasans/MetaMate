import type { ConversationMessage, DemoSession, Escalation, TeamMemberSummary } from '@metamate/shared';
import type { ConversationMessageRow, DemoSessionRow, EscalationRow, TeamMemberRow } from '../storage/schema.js';

/** Row -> shared contract mappers, so every emitted event matches `WebSocketEventPayloads`. */
export function toDemoSession(row: DemoSessionRow): DemoSession {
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

export function toMessage(row: ConversationMessageRow, speakerName: string | null): ConversationMessage {
  return {
    id: row.id,
    sessionId: row.sessionId,
    sequence: row.sequence,
    speaker: row.speaker,
    speakerName,
    teamMemberId: row.teamMemberId,
    text: row.text,
    timestamp: row.createdAt.toISOString(),
  };
}

export function toEscalation(row: EscalationRow): Escalation {
  return {
    id: row.id,
    sessionId: row.sessionId,
    question: row.question,
    reason: row.reason,
    category: row.category,
    requiredRole: row.requiredRole,
    assignedTeamMemberId: row.assignedTeamMemberId,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    acceptedAt: row.acceptedAt?.toISOString() ?? null,
    resolvedAt: row.resolvedAt?.toISOString() ?? null,
  };
}

export function toTeamMemberSummary(row: TeamMemberRow): TeamMemberSummary {
  return { id: row.id, name: row.name, role: row.role };
}
