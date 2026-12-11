import type { AnalyticsOverview, CallReport, CallTimelineEntry, EscalationCategory, ProspectFeedback, TeamMemberSummary } from '@metamate/shared';
import { AppError } from '../middleware/errorHandler.js';
import { getAnalytics, listAllAnalytics } from '../storage/analyticsStore.js';
import { listEscalationsForSession, listEscalationsForSessions } from '../storage/escalationStore.js';
import { findProductById } from '../storage/productStore.js';
import { findProspectById } from '../storage/prospectStore.js';
import type { SessionEventRow } from '../storage/schema.js';
import { listEvents, listEventsOfType } from '../storage/sessionEventStore.js';
import { findSessionById, listSessionsWithDetails } from '../storage/sessionStore.js';
import { listTeamMembers } from '../storage/teamMemberStore.js';
import { toDto as toAnalyticsDto } from './analyticsService.js';
import { toDemoSession, toEscalation, toTeamMemberSummary } from './dtoMappers.js';
import { getTranscript } from './escalationService.js';

/**
 * Staff reports. Callers are authorised by the routes (Admin, or Support who took part).
 * Timelines come from an allowlist of event types with labels written here, so raw event metadata
 * (which can hold provider URLs or invite details) never leaves the backend.
 */

const str = (value: unknown): string | null => (typeof value === 'string' && value.trim() ? value.trim() : null);
const nested = (value: unknown, key: string): unknown => (value && typeof value === 'object' ? (value as Record<string, unknown>)[key] : undefined);

export function timelineEntry(e: SessionEventRow): CallTimelineEntry | null {
  const m = e.metadata;
  const at = e.createdAt.toISOString();
  switch (e.eventType) {
    case 'session:started':
      return { at, kind: 'session', label: 'Demo started' };
    case 'session:ended':
      return { at, kind: 'session', label: 'Demo ended' };
    case 'session:error':
      return { at, kind: 'issue', label: str(m.message) ?? 'A problem was reported' };
    case 'browser:action-completed': {
      const label = str(m.description);
      return label ? { at, kind: 'page', label } : null;
    }
    case 'escalation:requested':
      {
      // Two stored shapes: the event payload ({ escalation }) or the escalation service's flat record ({ category }).
      const question = str(nested(m.escalation, 'question'));
      const category = str(m.category) ?? str(nested(m.escalation, 'category'));
      return { at, kind: 'handoff', label: question ? `Asked for a person: “${question}”` : `Asked for a person${category ? ` (${category.charAt(0)}${category.slice(1).toLowerCase()})` : ''}` };
    }
    case 'escalation:assigned':
      return { at, kind: 'handoff', label: `${str(nested(m.assignee, 'name')) ?? str(m.teamMemberName) ?? 'A teammate'} was invited` };
    case 'human:joined':
      return { at, kind: 'handoff', label: `${str(nested(m.teamMember, 'name')) ?? str(m.teamMemberName) ?? 'A teammate'} joined the call` };
    case 'human:left':
      return { at, kind: 'handoff', label: `${str(nested(m.teamMember, 'name')) ?? str(m.teamMemberName) ?? 'The teammate'} left the call` };
    case 'escalation:resolved':
      return { at, kind: 'handoff', label: 'Handed back to MetaMate' };
    case 'agent:audio-failed':
      return { at, kind: 'issue', label: 'MetaMate’s voice was unavailable; replies were shown as text' };
    case 'prospect:feedback':
      return { at, kind: 'feedback', label: typeof m.rating === 'number' ? `Prospect rated the demo ${m.rating}/5` : 'Prospect left feedback' };
    default:
      return null;
  }
}

function toFeedback(e: SessionEventRow): ProspectFeedback {
  const m = e.metadata;
  return {
    rating: typeof m.rating === 'number' ? m.rating : null,
    comment: str(m.comment),
    recapEmail: str(m.recapEmail),
    at: e.createdAt.toISOString(),
  };
}

export async function getCallReport(sessionId: string): Promise<CallReport> {
  const session = await findSessionById(sessionId);
  if (!session) throw new AppError(404, 'NOT_FOUND', 'Demo session not found');
  const [product, prospect, analytics, escalationRows, transcript, events, team] = await Promise.all([
    findProductById(session.productId),
    findProspectById(session.prospectId),
    getAnalytics(sessionId),
    listEscalationsForSession(sessionId),
    getTranscript(sessionId),
    listEvents(sessionId),
    listTeamMembers(),
  ]);
  const byId = new Map(team.map((m) => [m.id, m]));
  const summary = (id: string | null): TeamMemberSummary | null => {
    const m = id ? byId.get(id) : undefined;
    return m ? toTeamMemberSummary(m) : null;
  };

  const pagesShown: CallReport['pagesShown'] = [];
  for (const e of events) {
    if (e.eventType !== 'browser:action-completed') continue;
    const state = nested(e.metadata, 'state');
    const url = str(nested(state, 'currentUrl'));
    if (!url || pagesShown.at(-1)?.url === url) continue;
    pagesShown.push({ title: str(nested(state, 'pageTitle')), url });
  }
  const feedbackEvents = events.filter((e) => e.eventType === 'prospect:feedback');

  return {
    session: toDemoSession(session),
    productName: product?.name ?? 'Product',
    prospect: { name: prospect?.name ?? 'Prospect', email: prospect?.email ?? '', company: prospect?.company ?? null, jobTitle: prospect?.jobTitle ?? null },
    standby: summary(session.supportTeamMemberId),
    analytics: analytics ? toAnalyticsDto(analytics) : null,
    escalations: escalationRows
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((e) => ({ escalation: toEscalation(e), assignee: summary(e.assignedTeamMemberId) })),
    transcript,
    pagesShown,
    timeline: events.map(timelineEntry).filter((t): t is CallTimelineEntry => t !== null),
    feedback: feedbackEvents.length ? toFeedback(feedbackEvents[feedbackEvents.length - 1]!) : null,
  };
}

const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function getOverview(now = new Date()): Promise<AnalyticsOverview> {
  const [sessions, analyticsRows, feedbackRows, team] = await Promise.all([
    listSessionsWithDetails({ limit: 2000 }),
    listAllAnalytics(),
    listEventsOfType('prospect:feedback'),
    listTeamMembers(),
  ]);
  const escalations = await listEscalationsForSessions(sessions.map((s) => s.session.id));
  const byMember = new Map(team.map((m) => [m.id, m]));
  const sessionById = new Map(sessions.map((s) => [s.session.id, s]));

  const assistedSessions = new Set(escalations.filter((e) => e.status === 'ACCEPTED' || e.status === 'RESOLVED').map((e) => e.sessionId));
  const analyticsForKnown = analyticsRows.filter((a) => sessionById.has(a.sessionId));
  const durations = analyticsForKnown.map((a) => a.durationSeconds).filter((d) => d > 0);
  const ratings = feedbackRows.map((f) => f.metadata.rating).filter((r): r is number => typeof r === 'number');

  const isLive = (status: string) => status === 'IN_PROGRESS' || status === 'ESCALATING';
  const upcoming = sessions.filter((s) => s.session.status === 'READY' && s.session.scheduledFor && s.session.scheduledFor > now);

  // Last 14 days by the day the demo happened (started), or was created when it never started.
  const byDay: AnalyticsOverview['byDay'] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    byDay.push({ date: dayKey(d), demos: 0, humanAssisted: 0 });
  }
  const dayIndex = new Map(byDay.map((d, i) => [d.date, i]));
  for (const { session } of sessions) {
    if (!session.startedAt) continue;
    const i = dayIndex.get(dayKey(session.startedAt));
    if (i === undefined) continue;
    byDay[i]!.demos += 1;
    if (assistedSessions.has(session.id)) byDay[i]!.humanAssisted += 1;
  }

  const experts = new Map<string, { handoffs: number; resolved: number }>();
  const topics = new Map<EscalationCategory, number>();
  for (const e of escalations) {
    topics.set(e.category, (topics.get(e.category) ?? 0) + 1);
    if (!e.assignedTeamMemberId || !byMember.has(e.assignedTeamMemberId)) continue;
    const x = experts.get(e.assignedTeamMemberId) ?? { handoffs: 0, resolved: 0 };
    x.handoffs += 1;
    if (e.status === 'RESOLVED') x.resolved += 1;
    experts.set(e.assignedTeamMemberId, x);
  }

  const clients = new Map<string, { name: string; company: string | null; demos: number }>();
  for (const { prospect } of sessions) {
    const key = prospect.email.trim().toLowerCase();
    const c = clients.get(key) ?? { name: prospect.name, company: prospect.company, demos: 0 };
    c.demos += 1;
    clients.set(key, c);
  }

  const recent: AnalyticsOverview['recent'] = [];
  for (const { session, prospect, productName } of sessions) {
    if (session.startedAt) recent.push({ sessionId: session.id, at: session.startedAt.toISOString(), kind: 'demo', text: `${prospect.name} saw the ${productName} demo` });
  }
  for (const e of escalations) {
    const s = sessionById.get(e.sessionId);
    const who = e.assignedTeamMemberId ? byMember.get(e.assignedTeamMemberId)?.name : null;
    recent.push({ sessionId: e.sessionId, at: e.createdAt.toISOString(), kind: 'handoff', text: `${s?.prospect.name ?? 'A prospect'} asked for a person${who ? `; ${who} was invited` : '; nobody was free'}` });
  }
  for (const f of feedbackRows) {
    const s = sessionById.get(f.sessionId);
    if (!s) continue;
    const rating = typeof f.metadata.rating === 'number' ? ` (${f.metadata.rating}/5)` : '';
    recent.push({ sessionId: f.sessionId, at: f.createdAt.toISOString(), kind: 'feedback', text: `${s.prospect.name} left feedback${rating}` });
  }
  recent.sort((a, b) => b.at.localeCompare(a.at));

  const nextActions: AnalyticsOverview['nextActions'] = [];
  for (const a of analyticsForKnown) {
    const s = sessionById.get(a.sessionId)!;
    if (a.unansweredQuestions.length > 0) nextActions.push({ sessionId: a.sessionId, prospectName: s.prospect.name, reason: `${a.unansweredQuestions.length} unanswered question${a.unansweredQuestions.length > 1 ? 's' : ''}` });
  }
  for (const e of escalations.filter((x) => x.status === 'UNAVAILABLE')) {
    const s = sessionById.get(e.sessionId);
    if (s) nextActions.push({ sessionId: e.sessionId, prospectName: s.prospect.name, reason: `Asked for a person when nobody was free: “${e.question.slice(0, 80)}”` });
  }

  return {
    totals: {
      demos: sessions.length,
      completed: sessions.filter((s) => s.session.status === 'COMPLETED' && s.session.startedAt).length,
      live: sessions.filter((s) => isLive(s.session.status)).length,
      upcoming: upcoming.length,
      humanAssisted: assistedSessions.size,
      avgDurationSeconds: durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null,
      questions: analyticsForKnown.reduce((n, a) => n + a.questionsAsked.length, 0),
      unanswered: analyticsForKnown.reduce((n, a) => n + a.unansweredQuestions.length, 0),
      averageRating: ratings.length ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10 : null,
      ratings: ratings.length,
    },
    byDay,
    experts: [...experts.entries()]
      .map(([id, x]) => ({ member: toTeamMemberSummary(byMember.get(id)!), ...x }))
      .sort((a, b) => b.handoffs - a.handoffs),
    topics: [...topics.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count),
    clients: [...clients.values()].sort((a, b) => b.demos - a.demos).slice(0, 8),
    recent: recent.slice(0, 12),
    nextActions: nextActions.slice(0, 8),
  };
}
