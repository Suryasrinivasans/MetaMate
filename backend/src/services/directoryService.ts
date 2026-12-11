import { isTerminalSessionStatus } from '@metamate/shared';
import type {
  AvailabilityStatus,
  ClientSummary,
  CreateProspectRequest,
  CreateTeamMemberRequest,
  DemoListItem,
  MeResponse,
  PendingHandoff,
  Prospect,
  TeamMember,
  UpdateTeamMemberRequest,
} from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { listEscalationsForSessions, listOpenEscalationsForAssignee } from '../storage/escalationStore.js';
import { findProductById } from '../storage/productStore.js';
import { findProspectByEmail, findProspectById, insertProspect, listProspectsWithSessions } from '../storage/prospectStore.js';
import type { ProspectRow, TeamMemberRow } from '../storage/schema.js';
import { findSessionById, listSessionsWithDetails } from '../storage/sessionStore.js';
import {
  deleteTeamMember,
  findTeamMemberByEmail,
  findTeamMemberById,
  insertTeamMember,
  listTeamMembers,
  updateTeamMember,
} from '../storage/teamMemberStore.js';
import type { StaffClaims } from '../utils/staffToken.js';
import { toDemoSession, toEscalation, toTeamMemberSummary } from './dtoMappers.js';
import { toStaffUser } from './staffAuth.js';

/** Team directory, the signed-in user's own data, clients and demo lists. Callers are already role-checked. */

export function toTeamMember(row: TeamMemberRow): TeamMember {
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

function toProspect(row: ProspectRow): Prospect {
  return { id: row.id, name: row.name, email: row.email, company: row.company, jobTitle: row.jobTitle, createdAt: row.createdAt.toISOString() };
}

const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === '23505';

// ---------- Team (Admin writes, staff reads) ----------

export async function getTeam(): Promise<TeamMember[]> {
  return (await listTeamMembers()).map(toTeamMember);
}

export async function addTeamMember(request: CreateTeamMemberRequest): Promise<TeamMember> {
  if (await findTeamMemberByEmail(request.email)) throw new AppError(409, 'EMAIL_IN_USE', 'Someone on the team already uses that email.');
  try {
    const created = await insertTeamMember({
      name: request.name.trim(),
      email: request.email.trim(),
      role: request.role,
      availabilityStatus: request.availabilityStatus ?? 'AVAILABLE',
    });
    // null: the email's unique constraint fired (a concurrent insert).
    if (!created) throw new AppError(409, 'EMAIL_IN_USE', 'Someone on the team already uses that email.');
    return toTeamMember(created);
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError(409, 'EMAIL_IN_USE', 'Someone on the team already uses that email.');
    throw error;
  }
}

export async function editTeamMember(id: string, patch: UpdateTeamMemberRequest): Promise<TeamMember> {
  if (patch.email) {
    const other = await findTeamMemberByEmail(patch.email);
    if (other && other.id !== id) throw new AppError(409, 'EMAIL_IN_USE', 'Someone on the team already uses that email.');
  }
  try {
    const row = await updateTeamMember(id, {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.email !== undefined ? { email: patch.email.trim() } : {}),
      ...(patch.role !== undefined ? { role: patch.role } : {}),
      ...(patch.availabilityStatus !== undefined ? { availabilityStatus: patch.availabilityStatus } : {}),
    });
    if (!row) throw new AppError(404, 'NOT_FOUND', 'Team member not found');
    return toTeamMember(row);
  } catch (error) {
    if (isUniqueViolation(error)) throw new AppError(409, 'EMAIL_IN_USE', 'Someone on the team already uses that email.');
    throw error;
  }
}

export async function removeTeamMember(id: string): Promise<void> {
  if (!(await deleteTeamMember(id))) throw new AppError(404, 'NOT_FOUND', 'Team member not found');
}

// ---------- The signed-in user ----------

export async function getMe(staff: StaffClaims): Promise<MeResponse> {
  const row = staff.teamMemberId ? await findTeamMemberById(staff.teamMemberId) : null;
  return { user: toStaffUser(staff), teamMember: row ? toTeamMember(row) : null };
}

/** Support changes only their own availability: the id comes from the signed token, never the request. */
export async function setMyAvailability(staff: StaffClaims, availabilityStatus: AvailabilityStatus): Promise<TeamMember> {
  if (!staff.teamMemberId) throw new AppError(403, 'FORBIDDEN', 'Only team members have an availability status.');
  const row = await updateTeamMember(staff.teamMemberId, { availabilityStatus });
  if (!row) throw new AppError(404, 'NOT_FOUND', 'Your team record no longer exists. Ask an admin.');
  return toTeamMember(row);
}

export async function getMyHandoffs(staff: StaffClaims): Promise<PendingHandoff[]> {
  if (!staff.teamMemberId) return [];
  const open = await listOpenEscalationsForAssignee(staff.teamMemberId);
  const result: PendingHandoff[] = [];
  for (const escalation of open) {
    const session = await findSessionById(escalation.sessionId);
    if (!session || isTerminalSessionStatus(session.status)) continue;
    const [product, prospect] = await Promise.all([findProductById(session.productId), findProspectById(session.prospectId)]);
    result.push({
      escalation: toEscalation(escalation),
      sessionId: session.id,
      sessionStatus: session.status,
      productName: product?.name ?? 'Product',
      prospect: { name: prospect?.name ?? 'Prospect', company: prospect?.company ?? null },
    });
  }
  return result;
}

// ---------- Demo lists ----------

/** Admin: every demo. Support: only demos they take part in. */
export async function listDemos(staff: StaffClaims): Promise<DemoListItem[]> {
  const rows = await listSessionsWithDetails(staff.role === 'SUPPORT' ? { teamMemberId: staff.teamMemberId ?? '00000000-0000-0000-0000-000000000000' } : {});
  const [escalationRows, team] = await Promise.all([listEscalationsForSessions(rows.map((r) => r.session.id)), listTeamMembers()]);
  const byId = new Map(team.map((m) => [m.id, m]));
  const summary = (id: string | null) => {
    const m = id ? byId.get(id) : undefined;
    return m ? toTeamMemberSummary(m) : null;
  };
  return rows.map(({ session, productName, prospect }) => ({
    session: toDemoSession(session),
    productName,
    prospect: { id: prospect.id, name: prospect.name, email: prospect.email, company: prospect.company },
    standby: summary(session.supportTeamMemberId),
    escalations: escalationRows
      .filter((e) => e.sessionId === session.id)
      .map((e) => ({ id: e.id, status: e.status, category: e.category, assignee: summary(e.assignedTeamMemberId), createdAt: e.createdAt.toISOString() })),
  }));
}

// ---------- Clients (Admin) ----------

export async function listClients(now = new Date()): Promise<ClientSummary[]> {
  const rows = await listProspectsWithSessions();
  const groups = new Map<string, ClientSummary>();
  for (const { prospect, session } of rows) {
    const key = prospect.email.trim().toLowerCase();
    let client = groups.get(key);
    if (!client) {
      // Rows are newest prospect first, so the first one seen carries the latest name and company.
      client = { email: prospect.email, name: prospect.name, company: prospect.company, jobTitle: prospect.jobTitle, demoCount: 0, lastDemoAt: null, nextDemoAt: null };
      groups.set(key, client);
    }
    if (!session) continue;
    client.demoCount += 1;
    if (session.startedAt && (!client.lastDemoAt || session.startedAt.toISOString() > client.lastDemoAt)) client.lastDemoAt = session.startedAt.toISOString();
    const upcoming = session.scheduledFor && session.scheduledFor > now && !session.startedAt && session.status !== 'COMPLETED' && session.status !== 'FAILED';
    if (upcoming && (!client.nextDemoAt || session.scheduledFor!.toISOString() < client.nextDemoAt)) client.nextDemoAt = session.scheduledFor!.toISOString();
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function addClient(request: CreateProspectRequest): Promise<Prospect> {
  if (await findProspectByEmail(request.email)) throw new AppError(409, 'CLIENT_EXISTS', 'A client with that email already exists.');
  return toProspect(
    await insertProspect({
      name: request.name.trim(),
      email: request.email.trim(),
      company: request.company?.trim() || null,
      jobTitle: request.jobTitle?.trim() || null,
    }),
  );
}

