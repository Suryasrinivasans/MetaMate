/**
 * DEV ONLY — renders every page in every state with mock data, for review and screenshots.
 * Route: #/<screen-id>. Not part of the app; delete src/dev when integrating.
 * Callbacks are no-ops on purpose: the gallery shows states, it does not simulate the app.
 */
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { AdminShell } from '@/common/layout/AdminShell'
import type { AdminSection } from '@/common/layout/AdminShell'
import { SupportShell } from '@/common/layout/SupportShell'
import { ProspectLobbyPage } from '@/meeting/ProspectLobbyPage'
import type { ProspectLobbyPageProps } from '@/meeting/ProspectLobbyPage'
import { LiveMeetingPage } from '@/meeting/LiveMeetingPage'
import type { LiveMeetingPageProps } from '@/meeting/LiveMeetingPage'
import { CloseScreenPage } from '@/meeting/CloseScreenPage'
import type { CloseScreenPageProps } from '@/meeting/CloseScreenPage'
import { RequestDemoPage } from '@/request/RequestDemoPage'
import type { RequestDemoPageProps } from '@/request/RequestDemoPage'
import { SupportDashboardPage } from '@/support/SupportDashboardPage'
import type { SupportDashboardPageProps } from '@/support/SupportDashboardPage'
import { SupportTeamPage } from '@/support/SupportTeamPage'
import { ProductsPage } from '@/admin/products/ProductsPage'
import { NewProductModal } from '@/admin/products/NewProductModal'
import type { NewProductModalProps } from '@/admin/products/NewProductModal'
import { ProductDetailPage } from '@/admin/products/ProductDetailPage'
import type { ProductDetailPageProps } from '@/admin/products/ProductDetailPage'
import { PeoplePage } from '@/admin/people/PeoplePage'
import type { PeoplePageProps } from '@/admin/people/PeoplePage'
import { MemberModal } from '@/admin/people/MemberModal'
import { ClientModal } from '@/admin/people/ClientModal'
import { CalendarPage } from '@/admin/calendar/CalendarPage'
import type { CalendarPageProps } from '@/admin/calendar/CalendarPage'
import { ScheduleModal } from '@/admin/calendar/ScheduleModal'
import type { ScheduleModalProps } from '@/admin/calendar/ScheduleModal'
import { AnalyticsOverviewPage } from '@/admin/analytics/AnalyticsOverviewPage'
import type { AnalyticsOverviewPageProps } from '@/admin/analytics/AnalyticsOverviewPage'
import { CallsPage } from '@/admin/analytics/CallsPage'
import type { CallsPageProps } from '@/admin/analytics/CallsPage'
import { CallDetailPage } from '@/admin/analytics/CallDetailPage'
import type { CallDetailPageProps } from '@/admin/analytics/CallDetailPage'
import { NotFoundPage } from '@/errors/NotFoundPage'
import * as lobbyM from '@/meeting/ProspectLobbyPage.mock'
import * as liveM from '@/meeting/LiveMeetingPage.mock'
import * as closeM from '@/meeting/CloseScreenPage.mock'
import * as reqM from '@/request/RequestDemoPage.mock'
import * as supM from '@/support/SupportDashboardPage.mock'
import * as teamM from '@/support/SupportTeamPage.mock'
import * as prodM from '@/admin/products/ProductsPage.mock'
import * as peopleM from '@/admin/people/PeoplePage.mock'
import * as calM from '@/admin/calendar/CalendarPage.mock'
import * as anM from '@/admin/analytics/AnalyticsOverviewPage.mock'

const noop = () => {}

/* ---------- shells ---------- */
const admin = (active: AdminSection, node: ReactNode) => (
  <AdminShell active={active} onNavigate={noop} user={{ name: 'Sample Admin', email: 'admin@example.com' }} onSignOut={noop}>{node}</AdminShell>
)
const support = (active: 'dashboard' | 'team', node: ReactNode) => (
  <SupportShell active={active} onNavigate={noop} user={{ name: 'Priya Shah', role: 'Account Manager', status: 'available' }} onSignOut={noop}>{node}</SupportShell>
)

/* ---------- base props ---------- */
const lobby: ProspectLobbyPageProps = { loading: false, error: null, onRetry: noop, demo: lobbyM.lobbyDemoMock, status: 'ready', startsInLabel: 'starting now', camera: 'on', mic: 'on', onToggleCamera: noop, onToggleMic: noop, onJoin: noop, joining: false }

const live: LiveMeetingPageProps = {
  productName: 'Northwind Analytics', productUrl: 'app.northwind.example/dashboard', company: 'Acme Retail', elapsed: '12:04',
  connection: 'connected', onReconnect: noop, audioBlocked: false, onEnableAudio: noop, ended: false, onContinue: noop,
  screenState: 'live', aiState: 'speaking', talk: 'idle', listeningText: null,
  caption: { speaker: 'ai', name: 'MetaMate', text: 'This is the sales dashboard. Revenue by region updates every 15 minutes.' },
  transcript: liveM.transcriptMock, liveLine: null, client: liveM.clientMock, teammate: null, onCallNames: liveM.onCallMock,
  escalation: { status: 'none' }, suggestions: liveM.suggestionsMock, question: '', onQuestionChange: noop, onAsk: noop,
  micOn: true, cameraOn: true, captionsOn: true, transcriptOpen: true, fullscreen: false,
  onToggleMic: noop, onToggleCamera: noop, onToggleCaptions: noop, onToggleTranscript: noop, onToggleFullscreen: noop, onRaiseHand: noop, onLeave: noop,
  onTalkStart: noop, onTalkEnd: noop, onTalkLock: noop, onTalkSend: noop, onTalkCancel: noop, onEmailMe: noop, onBookFollowUp: noop, onContinueWithAi: noop,
}
const tm = liveM.teammateRefMock

const close: CloseScreenPageProps = { clientFirstName: 'Jordan', productName: 'Northwind Analytics', summary: closeM.closeSummaryMock, slots: closeM.followUpSlotsMock, slotsLoading: false, selectedSlotId: null, onSelectSlot: noop, email: 'jordan@example.com', onEmailChange: noop, rating: 0, onRate: noop, onSubmit: noop, submitting: false, submitError: null, submitted: false, onRequestAnother: noop }

const req: RequestDemoPageProps = {
  products: reqM.productOptionsMock, productsLoading: false, productsError: null, onRetryProducts: noop,
  form: { name: '', email: '', company: '', productId: null, message: '' }, onFormChange: noop, fieldErrors: {},
  stage: 'form', steps: [], matchedProductId: null, slots: [], booking: null, agentError: null,
  onSubmit: noop, onPickSlot: noop, pickedSlotId: null, onRetry: noop, onReset: noop, onOpenDemo: noop, onAddToCalendar: noop, onCopyLink: noop,
}

const dash: SupportDashboardPageProps = {
  user: { id: 'e1', firstName: 'Priya', fullName: 'Priya Shah', role: 'Account Manager', status: 'available' }, onChangeStatus: noop,
  handoff: null, onAccept: noop, onSnooze: noop, onDecline: noop, accepting: false,
  tab: 'upcoming', onTabChange: noop, upcoming: supM.upcomingMock, past: supM.pastMock, loading: false, error: null, onRetry: noop, onOpenDemo: noop, onOpenCall: noop,
}

const prodDetail: ProductDetailPageProps = {
  product: prodM.productsMock[0], learned: { areas: 6, features: 24 }, team: teamM.membersMock, clients: peopleM.clientsMock, demos: supM.upcomingMock,
  requestLink: 'demo.metamate.app/r/northwind', loading: false, error: null, onRetry: noop, onBack: noop, onEditUrl: noop, onCopyRequestLink: noop, onTestCall: noop,
  onSchedule: noop, onAddMember: noop, onEditMember: noop, onAddClient: noop, onEditClient: noop, onOpenDemo: noop,
}

const people: PeoplePageProps = { tab: 'team', onTabChange: noop, members: teamM.membersMock, clients: peopleM.clientsMock, products: teamM.productsMock, productFilter: '', onProductFilterChange: noop, search: '', onSearchChange: noop, loading: false, error: null, onRetry: noop, onAddMember: noop, onEditMember: noop, onAddClient: noop, onEditClient: noop }

const newProd: NewProductModalProps = { open: true, onClose: noop, values: { name: 'Northwind Analytics', url: 'app.northwind.example', tone: 'orange' }, onChange: noop, errors: {}, onSubmit: noop, submitting: false, learningStep: null, learnError: null, onRetry: noop, onDone: noop }

const monday = (() => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); d.setHours(0, 0, 0, 0); return d.toISOString() })()
const prodTones = prodM.productsMock.slice(0, 4).map((p) => ({ id: p.id, name: p.name, tone: p.tone }))
const cal: CalendarPageProps = {
  view: 'week', onViewChange: noop, rangeStart: monday, onPrev: noop, onNext: noop, onToday: noop, demos: calM.calendarDemosMock, products: prodTones,
  hiddenProductIds: [], onToggleProduct: noop, selectedDemoId: null, onSelectDemo: noop, activity: calM.activityMock, loading: false, error: null, onRetry: noop,
  onOpenAsClient: noop, onViewAnalytics: noop, onCancelDemo: noop, onSchedule: noop, now: new Date(),
}
const sched: ScheduleModalProps = { open: true, onClose: noop, products: teamM.productsMock, clients: peopleM.clientsMock, values: { productId: 'pj1', clientId: peopleM.clientsMock[0].id, date: '', time: '', durationMin: '30' }, onChange: noop, errors: {}, conflict: null, onSubmit: noop, submitting: false }

const overview: AnalyticsOverviewPageProps = { tab: 'overview', onTabChange: noop, kpis: anM.kpisMock, last7Days: anM.last7Mock, topics: anM.topicsMock, feed: anM.feedMock, loading: false, error: null, onRetry: noop, onOpenCall: noop, onOpenCalls: noop }
const calls: CallsPageProps = { tab: 'calls', onTabChange: noop, calls: anM.callsMock, search: '', onSearchChange: noop, loading: false, error: null, onRetry: noop, onOpen: noop }
const detail: CallDetailPageProps = { call: anM.callDetailMock, loading: false, error: null, onRetry: noop, crumbs: [{ label: 'Analytics', onClick: noop }, { label: 'Calls', onClick: noop }, { label: 'Jordan Mehta' }], onCopySummary: noop, onCopyFollowUp: noop, onMarkDone: noop, followUpDone: false }

/* ---------- screens ---------- */
interface Screen { id: string; group: string; title: string; mobile?: boolean; render: () => ReactNode }
const S = (group: string, id: string, title: string, render: () => ReactNode, mobile = false): Screen => ({ id, group, title, render, mobile })

export const SCREENS: Screen[] = [
  // Prospect lobby (mobile too)
  S('Lobby', 'lobby-ready', 'Ready to join', () => <ProspectLobbyPage {...lobby} />, true),
  S('Lobby', 'lobby-early', 'Too early', () => <ProspectLobbyPage {...lobby} status="early" startsInLabel="in 2 h 10 min" />, true),
  S('Lobby', 'lobby-joining', 'Joining', () => <ProspectLobbyPage {...lobby} joining />),
  S('Lobby', 'lobby-devices-blocked', 'Camera and mic blocked', () => <ProspectLobbyPage {...lobby} camera="blocked" mic="blocked" />, true),
  S('Lobby', 'lobby-ended', 'Demo ended', () => <ProspectLobbyPage {...lobby} status="ended" />),
  S('Lobby', 'lobby-cancelled', 'Cancelled', () => <ProspectLobbyPage {...lobby} status="cancelled" />),
  S('Lobby', 'lobby-invalid', 'Invalid link (empty)', () => <ProspectLobbyPage {...lobby} demo={null} />),
  S('Lobby', 'lobby-loading', 'Loading', () => <ProspectLobbyPage {...lobby} loading />),
  S('Lobby', 'lobby-error', 'Error', () => <ProspectLobbyPage {...lobby} error="We couldn't load this demo." />),
  S('Lobby', 'lobby-long', 'Long text', () => <ProspectLobbyPage {...lobby} demo={lobbyM.lobbyDemoLongMock} />, true),

  // Live meeting (mobile too)
  S('Meeting', 'meeting-speaking', 'AI speaking', () => <LiveMeetingPage {...live} />, true),
  S('Meeting', 'meeting-listening', 'Client holding to talk', () => <LiveMeetingPage {...live} aiState="listening" talk="holding" listeningText="Can it send reports every Monday" caption={null} />, true),
  S('Meeting', 'meeting-locked', 'Hands-free (locked)', () => <LiveMeetingPage {...live} aiState="listening" talk="locked" listeningText="And export to PDF?" caption={null} />),
  S('Meeting', 'meeting-thinking', 'AI thinking', () => <LiveMeetingPage {...live} aiState="thinking" caption={null} />),
  S('Meeting', 'meeting-connecting', 'Connecting', () => <LiveMeetingPage {...live} connection="connecting" screenState="loading" caption={null} />, true),
  S('Meeting', 'meeting-reconnecting', 'Reconnecting', () => <LiveMeetingPage {...live} connection="reconnecting" />),
  S('Meeting', 'meeting-failed', 'Connection failed', () => <LiveMeetingPage {...live} connection="failed" />),
  S('Meeting', 'meeting-audio-blocked', 'Audio blocked', () => <LiveMeetingPage {...live} audioBlocked />, true),
  S('Meeting', 'meeting-requested', 'Teammate requested', () => <LiveMeetingPage {...live} aiState="speaking" escalation={{ status: 'requested', topic: 'pricing for 25 seats', step: 2 }} />, true),
  S('Meeting', 'meeting-assigned', 'Teammate assigned', () => <LiveMeetingPage {...live} escalation={{ status: 'assigned', topic: 'pricing for 25 seats', teammate: tm }} />),
  S('Meeting', 'meeting-joined', 'Teammate joined', () => <LiveMeetingPage {...live} aiState="silent" teammate={liveM.teammateMock} escalation={{ status: 'joined', topic: 'pricing for 25 seats', teammate: tm }} caption={{ speaker: 'teammate', name: 'Priya Shah', text: 'For 25 people you would be on the Team plan.' }} />, true),
  S('Meeting', 'meeting-unavailable', 'No teammate available', () => <LiveMeetingPage {...live} escalation={{ status: 'unavailable', topic: 'pricing for 25 seats' }} />, true),
  S('Meeting', 'meeting-handed-back', 'Handed back to AI', () => <LiveMeetingPage {...live} escalation={{ status: 'handed-back', teammate: tm, recap: 'Team plan, 25 seats, annual billing.' }} />),
  S('Meeting', 'meeting-paused', 'Screen paused', () => <LiveMeetingPage {...live} screenState="paused" />),
  S('Meeting', 'meeting-screen-unavailable', 'Screen unavailable', () => <LiveMeetingPage {...live} screenState="unavailable" />),
  S('Meeting', 'meeting-fullscreen', 'Full screen', () => <LiveMeetingPage {...live} fullscreen />),
  S('Meeting', 'meeting-no-panel', 'Transcript closed, captions off', () => <LiveMeetingPage {...live} transcriptOpen={false} captionsOn={false} />),
  S('Meeting', 'meeting-ended', 'Demo ended', () => <LiveMeetingPage {...live} ended />, true),

  // Close screen (mobile too)
  S('Close', 'close-default', 'Default', () => <CloseScreenPage {...close} />, true),
  S('Close', 'close-filled', 'Slot picked and rated', () => <CloseScreenPage {...close} selectedSlotId={closeM.followUpSlotsMock[0].id} rating={5} />),
  S('Close', 'close-slots-loading', 'Slots loading', () => <CloseScreenPage {...close} slotsLoading />),
  S('Close', 'close-no-slots', 'No slots (empty)', () => <CloseScreenPage {...close} slots={[]} />),
  S('Close', 'close-errors', 'Validation and submit error', () => <CloseScreenPage {...close} email="jordan@" emailError="Enter a valid email" submitError="We couldn't save that. Try again." />),
  S('Close', 'close-submitting', 'Submitting', () => <CloseScreenPage {...close} submitting />),
  S('Close', 'close-submitted', 'Submitted', () => <CloseScreenPage {...close} submitted />, true),

  // Request demo (mobile too)
  S('Request', 'request-form', 'Empty form', () => <RequestDemoPage {...req} />, true),
  S('Request', 'request-filled', 'Filled', () => <RequestDemoPage {...req} form={reqM.formMock} />),
  S('Request', 'request-errors', 'Field errors', () => <RequestDemoPage {...req} form={{ ...reqM.formMock, email: 'sana@' }} fieldErrors={{ email: 'Enter a valid email' }} />),
  S('Request', 'request-thinking', 'Agent working', () => <RequestDemoPage {...req} form={reqM.formMock} stage="thinking" steps={reqM.stepsMock.slice(0, 2)} matchedProductId={reqM.productOptionsMock[0].id} />, true),
  S('Request', 'request-slots', '3 times offered', () => <RequestDemoPage {...req} form={reqM.formMock} stage="slots" steps={reqM.stepsMock} matchedProductId={reqM.productOptionsMock[0].id} slots={reqM.slotsMock} />, true),
  S('Request', 'request-booking', 'Booking', () => <RequestDemoPage {...req} form={reqM.formMock} stage="booking" steps={reqM.stepsMock} matchedProductId={reqM.productOptionsMock[0].id} slots={reqM.slotsMock} pickedSlotId={reqM.slotsMock[1].id} />),
  S('Request', 'request-done', 'Booked', () => <RequestDemoPage {...req} form={reqM.formMock} stage="done" steps={reqM.stepsMock} matchedProductId={reqM.productOptionsMock[0].id} booking={reqM.bookingMock} />, true),
  S('Request', 'request-no-slots', 'No times available', () => <RequestDemoPage {...req} form={reqM.formMock} stage="slots" steps={reqM.stepsMock} slots={[]} />),
  S('Request', 'request-agent-error', 'Agent error', () => <RequestDemoPage {...req} form={reqM.formMock} stage="thinking" steps={reqM.stepsMock.slice(0, 1)} agentError="We couldn't reach the calendars." />),
  S('Request', 'request-products-loading', 'Products loading', () => <RequestDemoPage {...req} productsLoading />),
  S('Request', 'request-products-error', 'Products error', () => <RequestDemoPage {...req} products={[]} productsError="We couldn't load products." />),
  S('Request', 'request-products-empty', 'No products (empty)', () => <RequestDemoPage {...req} products={[]} />),

  // Support
  S('Support', 'support-dashboard', 'Dashboard', () => support('dashboard', <SupportDashboardPage {...dash} />)),
  S('Support', 'support-handoff', 'Pull-in request', () => support('dashboard', <SupportDashboardPage {...dash} handoff={{ state: 'pending', brief: supM.briefMock }} />)),
  S('Support', 'support-in-call', 'In the call', () => support('dashboard', <SupportDashboardPage {...dash} handoff={{ state: 'joined', brief: supM.briefMock }} />)),
  S('Support', 'support-past', 'Past tab', () => support('dashboard', <SupportDashboardPage {...dash} tab="past" />)),
  S('Support', 'support-empty', 'No demos (empty)', () => support('dashboard', <SupportDashboardPage {...dash} upcoming={[]} />)),
  S('Support', 'support-loading', 'Loading', () => support('dashboard', <SupportDashboardPage {...dash} loading />)),
  S('Support', 'support-error', 'Error', () => support('dashboard', <SupportDashboardPage {...dash} error="We couldn't load your demos." />)),
  S('Support', 'support-team', 'Team', () => support('team', <SupportTeamPage members={teamM.membersMock} products={teamM.productsMock} productFilter="" onProductFilterChange={noop} currentUserId="e1" loading={false} error={null} onRetry={noop} />)),
  S('Support', 'support-team-long', 'Team, 60 rows', () => support('team', <SupportTeamPage members={teamM.manyMembersMock} products={teamM.productsMock} productFilter="" onProductFilterChange={noop} currentUserId="e1" loading={false} error={null} onRetry={noop} />)),
  S('Support', 'support-team-empty', 'Team empty', () => support('team', <SupportTeamPage members={[]} products={teamM.productsMock} productFilter="" onProductFilterChange={noop} currentUserId="e1" loading={false} error={null} onRetry={noop} />)),

  // Admin: products
  S('Products', 'products', 'Products', () => admin('products', <ProductsPage products={prodM.productsMock} loading={false} error={null} onCreate={noop} onOpen={noop} onRetry={noop} />)),
  S('Products', 'products-long', 'Long names', () => admin('products', <ProductsPage products={prodM.productsLongMock} loading={false} error={null} onCreate={noop} onOpen={noop} onRetry={noop} />)),
  S('Products', 'products-empty', 'Empty', () => admin('products', <ProductsPage products={[]} loading={false} error={null} onCreate={noop} onOpen={noop} onRetry={noop} />)),
  S('Products', 'products-loading', 'Loading', () => admin('products', <ProductsPage products={[]} loading error={null} onCreate={noop} onOpen={noop} onRetry={noop} />)),
  S('Products', 'products-error', 'Error', () => admin('products', <ProductsPage products={[]} loading={false} error="We couldn't load products." onCreate={noop} onOpen={noop} onRetry={noop} />)),
  S('Products', 'new-product', 'New product', () => admin('products', <NewProductModal {...newProd} values={{ name: '', url: '', tone: 'orange' }} />)),
  S('Products', 'new-product-errors', 'New product errors', () => admin('products', <NewProductModal {...newProd} values={{ name: '', url: 'northwind', tone: 'ink' }} errors={{ name: 'Add a name', url: 'Enter a full URL, like https://app.example.com' }} />)),
  S('Products', 'new-product-learning', 'Learning', () => admin('products', <NewProductModal {...newProd} learningStep={2} />)),
  S('Products', 'new-product-done', 'Learned', () => admin('products', <NewProductModal {...newProd} learningStep={5} />)),
  S('Products', 'new-product-failed', 'Learning failed', () => admin('products', <NewProductModal {...newProd} learningStep={1} learnError="We couldn't open that URL." />)),
  S('Products', 'product-detail', 'Product detail', () => admin('products', <ProductDetailPage {...prodDetail} />)),
  S('Products', 'product-detail-learning', 'Detail, still learning', () => admin('products', <ProductDetailPage {...prodDetail} product={prodM.productsMock.find((x) => x.status === 'learning') ?? prodM.productsMock[0]} learned={undefined} demos={[]} />)),
  S('Products', 'product-detail-empty', 'Detail, no team or clients', () => admin('products', <ProductDetailPage {...prodDetail} team={[]} clients={[]} demos={[]} />)),
  S('Products', 'product-detail-loading', 'Detail loading', () => admin('products', <ProductDetailPage {...prodDetail} product={null} loading />)),
  S('Products', 'product-detail-error', 'Detail error', () => admin('products', <ProductDetailPage {...prodDetail} product={null} error="We couldn't load this product." />)),

  // Admin: people
  S('People', 'people-team', 'Team', () => admin('people', <PeoplePage {...people} />)),
  S('People', 'people-clients', 'Clients', () => admin('people', <PeoplePage {...people} tab="clients" />)),
  S('People', 'people-long', '60 rows, long text', () => admin('people', <PeoplePage {...people} members={teamM.manyMembersMock} />)),
  S('People', 'people-no-match', 'No search results', () => admin('people', <PeoplePage {...people} search="zzz" />)),
  S('People', 'people-empty', 'Empty', () => admin('people', <PeoplePage {...people} members={[]} />)),
  S('People', 'people-loading', 'Loading', () => admin('people', <PeoplePage {...people} loading />)),
  S('People', 'people-error', 'Error', () => admin('people', <PeoplePage {...people} error="We couldn't load people." />)),
  S('People', 'member-add', 'Add teammate', () => admin('people', <MemberModal open mode="add" values={{ name: '', email: '', role: '', category: 'product', topics: '', productIds: [] }} onChange={noop} products={teamM.productsMock} errors={{}} onSave={noop} saving={false} onClose={noop} />)),
  S('People', 'member-edit-errors', 'Edit teammate, errors', () => admin('people', <MemberModal open mode="edit" values={{ name: 'Priya Shah', email: 'priya@', role: '', category: 'pricing', topics: 'pricing, contracts', productIds: ['pj1'] }} onChange={noop} products={teamM.productsMock} errors={{ email: 'Enter a valid email', role: 'Add a role' }} onSave={noop} saving={false} onRemove={noop} onClose={noop} />)),
  S('People', 'client-add', 'Add client', () => admin('people', <ClientModal open mode="add" values={{ name: '', email: '', company: '', productIds: ['pj1'] }} onChange={noop} products={teamM.productsMock} errors={{}} onSave={noop} saving={false} onClose={noop} />)),

  // Admin: calendar
  S('Calendar', 'calendar-week', 'Week', () => admin('calendar', <CalendarPage {...cal} />)),
  S('Calendar', 'calendar-selected', 'Demo selected', () => admin('calendar', <CalendarPage {...cal} selectedDemoId={calM.calendarDemosMock[0].id} />)),
  S('Calendar', 'calendar-day', 'Day', () => admin('calendar', <CalendarPage {...cal} view="day" rangeStart={new Date().toISOString()} />)),
  S('Calendar', 'calendar-month', 'Month', () => admin('calendar', <CalendarPage {...cal} view="month" />)),
  S('Calendar', 'calendar-empty', 'No demos (empty)', () => admin('calendar', <CalendarPage {...cal} demos={[]} activity={[]} />)),
  S('Calendar', 'calendar-loading', 'Loading', () => admin('calendar', <CalendarPage {...cal} loading />)),
  S('Calendar', 'calendar-error', 'Error', () => admin('calendar', <CalendarPage {...cal} error="We couldn't load the calendar." />)),
  S('Calendar', 'schedule-modal', 'Book manually', () => admin('calendar', <ScheduleModal {...sched} />)),
  S('Calendar', 'schedule-modal-conflict', 'Book manually, clash', () => admin('calendar', <ScheduleModal {...sched} values={{ ...sched.values, date: '2026-12-14', time: '11:00' }} conflict="Northwind already has a demo at 11:00. Pick another time." />)),

  // Admin: analytics
  S('Analytics', 'analytics-overview', 'Overview', () => admin('analytics', <AnalyticsOverviewPage {...overview} />)),
  S('Analytics', 'analytics-empty', 'No demos (empty)', () => admin('analytics', <AnalyticsOverviewPage {...overview} kpis={null} />)),
  S('Analytics', 'analytics-loading', 'Loading', () => admin('analytics', <AnalyticsOverviewPage {...overview} loading />)),
  S('Analytics', 'analytics-error', 'Error', () => admin('analytics', <AnalyticsOverviewPage {...overview} error="We couldn't load analytics." />)),
  S('Analytics', 'calls', 'Calls', () => admin('analytics', <CallsPage {...calls} />)),
  S('Analytics', 'calls-long', 'Calls, 55 rows', () => admin('analytics', <CallsPage {...calls} calls={anM.manyCallsMock} />)),
  S('Analytics', 'calls-empty', 'Calls empty', () => admin('analytics', <CallsPage {...calls} calls={[]} />)),
  S('Analytics', 'calls-loading', 'Calls loading', () => admin('analytics', <CallsPage {...calls} loading />)),
  S('Analytics', 'call-detail', 'Call detail', () => admin('analytics', <CallDetailPage {...detail} />)),
  S('Analytics', 'call-detail-no-handoff', 'Call detail, AI only', () => admin('analytics', <CallDetailPage {...detail} call={{ ...anM.callDetailMock, teammate: null, questions: anM.callDetailMock.questions.filter((q) => q.answeredBy === 'ai'), confusion: [], timeline: anM.callDetailMock.timeline.filter((e) => e.by === 'ai') }} />)),
  S('Analytics', 'call-detail-loading', 'Call detail loading', () => admin('analytics', <CallDetailPage {...detail} call={null} loading />)),
  S('Analytics', 'call-detail-error', 'Call detail error', () => admin('analytics', <CallDetailPage {...detail} call={null} error="We couldn't load this call." />)),

  S('Errors', 'not-found', '404', () => <NotFoundPage onHome={noop} />, true),
]

function useHash() {
  const [h, setH] = useState(() => window.location.hash.replace(/^#\/?/, ''))
  useEffect(() => { const on = () => setH(window.location.hash.replace(/^#\/?/, '')); window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on) }, [])
  return h
}

export function Gallery() {
  const id = useHash()
  const screen = SCREENS.find((s) => s.id === id)
  if (screen) return <>{screen.render()}</>
  const groups = [...new Set(SCREENS.map((s) => s.group))]
  return (
    <main className="mm-page" style={{ maxWidth: 960, margin: '0 auto' }}>
      <h1 className="mm-h1">MetaMate UI: screens and states</h1>
      <p className="mm-caption">{SCREENS.length} states. Dev-only gallery with mock data; delete <code className="mm-mono">src/dev</code> when integrating.</p>
      {groups.map((g) => (
        <section key={g} style={{ marginTop: 24 }}>
          <h2 className="mm-h3">{g}</h2>
          <ul style={{ columns: 2, paddingLeft: 18 }}>
            {SCREENS.filter((s) => s.group === g).map((s) => <li key={s.id}><a href={`#/${s.id}`}>{s.title}</a>{s.mobile && <span className="mm-fine"> · mobile</span>}</li>)}
          </ul>
        </section>
      ))}
    </main>
  )
}
