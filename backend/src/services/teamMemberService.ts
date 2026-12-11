import {
  isTerminalSessionStatus,
  type AvailabilityStatus,
  type CreateTeamMemberRequest,
  type ExpertInvitationLink,
  type TeamMember,
} from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { getSessionContext } from '../storage/conversationStore.js';
import { listAssignedActiveEscalations } from '../storage/escalationStore.js';
import type { TeamMemberRow } from '../storage/schema.js';
import {
  findTeamMembersByIds,
  insertTeamMember,
  listAllTeamMembers,
  updateTeamMemberAvailability,
} from '../storage/teamMemberStore.js';
import { logger } from '../utils/logger.js';
import { createHumanInvitation } from './demoSessionService.js';
import { toEscalation, toTeamMemberSummary } from './dtoMappers.js';

/** Team members (Dev A). Operator-only: routes are behind requireOperator. */
export function toTeamMemberDto(row: TeamMemberRow): TeamMember {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    availabilityStatus: row.availabilityStatus,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listTeamMembers(): Promise<TeamMember[]> {
  return (await listAllTeamMembers()).map(toTeamMemberDto);
}

export async function createTeamMember(input: CreateTeamMemberRequest): Promise<TeamMember> {
  const created = await insertTeamMember({
    name: input.name,
    email: input.email.toLowerCase(),
    role: input.role,
    availabilityStatus: input.availabilityStatus ?? 'AVAILABLE',
  });
  if (!created) throw new AppError(409, 'EMAIL_IN_USE', 'A team member with this email already exists.');
  logger.info('Team member created', { teamMemberId: created.id, role: created.role });
  return toTeamMemberDto(created);
}

export async function setTeamMemberAvailability(id: string, availabilityStatus: AvailabilityStatus): Promise<TeamMember> {
  const updated = await updateTeamMemberAvailability(id, availabilityStatus);
  if (!updated) throw new AppError(404, 'NOT_FOUND', 'Team member not found');
  logger.info('Team member availability changed', { teamMemberId: id, availabilityStatus });
  return toTeamMemberDto(updated);
}

/**
 * Invitation links for every expert with a live hand-off (ASSIGNED or ACCEPTED in a running demo).
 * No notification provider is configured, so the operator console is how the link reaches the expert.
 * Links are signed on demand (join keys are not stored); each one is valid for 30 minutes.
 */
export async function listExpertInvitationLinks(): Promise<ExpertInvitationLink[]> {
  const rows = await listAssignedActiveEscalations();
  const members = new Map((await findTeamMembersByIds(rows.flatMap((r) => (r.assignedTeamMemberId ? [r.assignedTeamMemberId] : [])))).map((m) => [m.id, m]));
  const links: ExpertInvitationLink[] = [];
  for (const row of rows) {
    const member = row.assignedTeamMemberId ? members.get(row.assignedTeamMemberId) : undefined;
    if (!member) continue;
    const ctx = await getSessionContext(row.sessionId);
    if (!ctx || isTerminalSessionStatus(ctx.session.status)) continue;
    const invitation = await createHumanInvitation(row.sessionId, member.id);
    links.push({
      escalation: toEscalation(row),
      teamMember: toTeamMemberSummary(member),
      productName: ctx.product.name,
      prospectName: ctx.prospect.name,
      inviteUrl: invitation.inviteUrl,
      expiresAt: invitation.expiresAt,
    });
  }
  return links;
}
