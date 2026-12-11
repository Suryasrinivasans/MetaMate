import type { AnalyticsActivity, OperatorAnalyticsOverview, DemoSession, DemoSessionSummary, EscalationCategory } from '@metamate/shared';
import { listAnalyticsForSessions, listEscalationsForSessions, listSessionOverviewRows, type SessionOverviewRow } from '../storage/analyticsOverviewStore.js';
import { listRecentSessions } from '../storage/sessionStore.js';
import { listAllTeamMembers } from '../storage/teamMemberStore.js';
import type { DemoAnalyticsRow, EscalationRow } from '../storage/schema.js';
import { toDemoSessionDto } from './demoSessionService.js';
import { toTeamMemberSummary } from './dtoMappers.js';

/**
 * Operator analytics across demos (Dev A). Every figure is counted from recorded rows (sessions,
 * escalations, stored analytics reports); nothing is estimated or scored. Reading never triggers
 * AI report generation.
 */

const OVERVIEW_SESSION_LIMIT = 500;
const SUMMARY_LIMIT = 50;
const DAY_MS = 86_400_000;

/** GET /api/demo-sessions?limit= : newest first. */
export async function listDemoSessions(limit: number): Promise<DemoSession[]> {
  return (await listRecentSessions(limit)).map(toDemoSessionDto);
}

function durationOf(row: SessionOverviewRow, report: DemoAnalyticsRow | undefined): number | null {
  const { startedAt, endedAt } = row.session;
  if (startedAt && endedAt) return Math.max(0, Math.round((endedAt.getTime() - startedAt.getTime()) / 1000));
  return report && report.durationSeconds > 0 ? report.durationSeconds : null;
}

function summarise(row: SessionOverviewRow, escalations: EscalationRow[], report: DemoAnalyticsRow | undefined): DemoSessionSummary {
  return {
    session: toDemoSessionDto(row.session),
    productName: row.productName,
    prospect: { name: row.prospectName, company: row.prospectCompany },
    durationSeconds: durationOf(row, report),
    escalationCount: escalations.length,
    unansweredCount: escalations.filter((e) => e.status === 'UNAVAILABLE').length,
    humanAssisted: escalations.some((e) => e.acceptedAt !== null),
    followUpBooked: row.session.calendarEventId !== null,
    analyticsReady: Boolean(report),
  };
}

export async function getAnalyticsOverview(now = new Date()): Promise<OperatorAnalyticsOverview> {
  const rows = await listSessionOverviewRows(OVERVIEW_SESSION_LIMIT);
  const ids = rows.map((r) => r.session.id);
  const [escalations, reports, members] = await Promise.all([listEscalationsForSessions(ids), listAnalyticsForSessions(ids), listAllTeamMembers()]);

  const escalationsBySession = new Map<string, EscalationRow[]>();
  for (const e of escalations) escalationsBySession.set(e.sessionId, [...(escalationsBySession.get(e.sessionId) ?? []), e]);
  const reportBySession = new Map(reports.map((r) => [r.sessionId, r]));
  const rowBySession = new Map(rows.map((r) => [r.session.id, r]));
  const summaries = rows.map((r) => summarise(r, escalationsBySession.get(r.session.id) ?? [], reportBySession.get(r.session.id)));

  const started = summaries.filter((s) => s.session.startedAt);
  const ended = started.filter((s) => s.session.status === 'COMPLETED');
  const durations = summaries.map((s) => s.durationSeconds).filter((d): d is number => d !== null && d > 0);

  // Demos started per UTC day, the last 7 days including today.
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const demosLast7Days = Array.from({ length: 7 }, (_, i) => {
    const day = new Date(today - (6 - i) * DAY_MS).toISOString().slice(0, 10);
    return { date: day, count: started.filter((s) => s.session.startedAt!.slice(0, 10) === day).length };
  });

  const activity: AnalyticsActivity[] = [];
  for (const s of summaries) {
    const base = { sessionId: s.session.id, prospectName: s.prospect.name, productName: s.productName };
    if (s.session.status === 'COMPLETED' && s.session.startedAt && s.session.endedAt) activity.push({ kind: 'DEMO_COMPLETED', at: s.session.endedAt, ...base });
    if (s.session.status === 'FAILED' && s.session.startedAt) activity.push({ kind: 'DEMO_FAILED', at: s.session.updatedAt, ...base });
  }
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  for (const e of escalations) {
    const row = rowBySession.get(e.sessionId);
    if (!row) continue;
    const base = { sessionId: e.sessionId, prospectName: row.prospectName, productName: row.productName, category: e.category };
    if (e.acceptedAt && e.assignedTeamMemberId) {
      activity.push({ kind: 'EXPERT_JOINED', at: e.acceptedAt.toISOString(), expertName: memberName.get(e.assignedTeamMemberId) ?? 'A teammate', ...base });
    }
    if (e.status === 'UNAVAILABLE') activity.push({ kind: 'UNANSWERED', at: e.createdAt.toISOString(), question: e.question.slice(0, 200), ...base });
  }
  activity.sort((a, b) => Date.parse(b.at) - Date.parse(a.at));

  // Prospects are stored per session, so "clients" are grouped by email (which is never returned).
  const clients = new Map<string, { name: string; company: string | null; demos: number }>();
  for (const r of rows) {
    if (!r.session.startedAt) continue;
    const key = r.prospectEmail.trim().toLowerCase();
    const client = clients.get(key);
    if (client) client.demos++;
    else clients.set(key, { name: r.prospectName, company: r.prospectCompany, demos: 1 });
  }

  const handoffs = new Map<string, number>();
  for (const e of escalations) if (e.acceptedAt && e.assignedTeamMemberId) handoffs.set(e.assignedTeamMemberId, (handoffs.get(e.assignedTeamMemberId) ?? 0) + 1);
  const topics = new Map<EscalationCategory, number>();
  for (const e of escalations) topics.set(e.category, (topics.get(e.category) ?? 0) + 1);

  return {
    generatedAt: now.toISOString(),
    demosRun: started.length,
    demosLast7Days,
    avgDurationSeconds: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
    followUpsBooked: summaries.filter((s) => s.followUpBooked).length,
    questionsAsked: reports.reduce((sum, r) => sum + r.questionsAsked.length, 0),
    unansweredQuestions: escalations.filter((e) => e.status === 'UNAVAILABLE').length,
    endedDemos: ended.length,
    metamateOnly: ended.filter((s) => !s.humanAssisted).length,
    humanAssisted: ended.filter((s) => s.humanAssisted).length,
    activity: activity.slice(0, 8),
    clients: [...clients.values()].sort((a, b) => b.demos - a.demos).slice(0, 5),
    experts: members
      .map((m) => ({ teamMember: toTeamMemberSummary(m), handoffs: handoffs.get(m.id) ?? 0 }))
      .sort((a, b) => b.handoffs - a.handoffs || a.teamMember.name.localeCompare(b.teamMember.name))
      .slice(0, 5),
    topics: [...topics.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
    sessions: summaries.slice(0, SUMMARY_LIMIT),
  };
}
