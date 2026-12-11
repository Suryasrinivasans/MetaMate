# 01 · Implementation inventory (Phase 0–5)

## Status labels and evidence sources

**Status labels:**
- **VERIFIED LIVE:** real providers and a real journey.
- **VERIFIED OFFLINE:** unit tests with mocks.
- **IMPLEMENTED:** code present, meaningful execution not verified.
- **PARTIAL**, **BROKEN**, **NOT IMPLEMENTED**, **DEFERRED**, **NOT RUN**.

**Evidence sources:**
- **J2**: Dev A combined UI journey, 11 Dec ~10:51 IST. Session `49bcdadf`, Swag Labs. Headless Chrome with fake mic and camera, real Hyperbrowser, Groq, Gemini, LiveKit and Kokoro, 19/19 steps. The prospect's turns were typed through `POST /runtime/message`, not spoken.
- **J1**: the same journey's first run, which stopped at step 10 because the agent escalated by itself (session `ff02ea5b`).
- **B-live**: Dev B reported 8/8 live journey and 3/3 live voice tests. Reported, not re-run in this audit.
- **P3**: Dev A Phase 3 live results, as reported by the team.
- **U**: `npm test -w @metamate/backend`, 136/136 at 49608f1.

Owners: A = Dev A, B = Dev B. Paths are relative to `backend/src` or `frontend/src` unless otherwise stated.

## Phase 0: foundation (A)
| ID | Feature | Status | Evidence / code | Limitation |
|---|---|---|---|---|
| F0.1 | npm workspaces monorepo, `@metamate/shared` built to dist | VERIFIED OFFLINE | root `package.json`; typecheck and build pass | `postinstall` rebuilds shared |
| F0.2 | Health and readiness checks | VERIFIED LIVE | `routes/healthRoutes.ts`; `GET /api/health` → `database: up` | none |
| F0.3 | Environment validation (zod) | IMPLEMENTED | `config/environment.ts`. Provider keys are checked in the integrations | `.env.example` lists only 10 of about 25 variables (no HYPERBROWSER, GROQ, GEMINI, GOOGLE_*, TTS_*) |
| F0.4 | PostgreSQL + Drizzle schema, migrations, seed | VERIFIED LIVE | `storage/schema.ts`, `backend/migrations/`; DB used by every journey | Neon production DB not verified |
| F0.5 | Request logging and secret-safe logger | IMPLEMENTED | `utils/logger.ts`; no headers logged | no log shipping |
| F0.6 | Error envelope with `AppError` | VERIFIED OFFLINE | `middleware/errorHandler.ts`; contracts test | none |
| F0.7 | Operator authorization | VERIFIED LIVE (dev mode) | `middleware/requireOperator.ts`; open in dev when the key is unset, 503 in prod when unset | **The key is unset locally**, so every operator route is open |
| F0.8 | Shared contracts | VERIFIED OFFLINE | `shared/src/types/*`; `test/unit/contracts.test.ts` | none |

## Phase 0b: product management (A)
| ID | Feature | Status | Evidence / code | Limitation |
|---|---|---|---|---|
| F0b.1 | Create, list, get, edit products | VERIFIED LIVE | `routes/productRoutes.ts:67-91`, `pages/ProductSetupPage.tsx`, `ProductDetailsPage.tsx` | **No auth** ("admin, local only"). No delete (by design). |
| F0b.2 | Duplicate URL means same product (200) | IMPLEMENTED | `utils/normalizeUrl.ts`, unique `normalized_url` | none |
| F0b.3 | URL validation: blocks localhost, `.local`, `.internal` and private hosts | IMPLEMENTED | `normalizeUrl.ts:36` | DNS-rebinding not handled (LOW) |
| F0b.4 | Test password encrypted with AES-256-GCM, bound to the product id | VERIFIED LIVE (login works, J2) | `utils/credentialCrypto.ts`, `services/credentialAccess.ts` | Key rotation not supported |
| F0b.5 | Credentials redacted from DTOs | IMPLEMENTED | `productService.ts:53` (`hasTestCredentials` only) | none |
| F0b.6 | Learning status shown on product | VERIFIED LIVE (J2) | `components/products/ProductLearningPanel.tsx` | none |

## Phase 1: demo room and live product (A: room/session; B: browser)
| ID | Feature | Status | Evidence | Limitation |
|---|---|---|---|---|
| F1.1 | Prospect demo request form | VERIFIED LIVE (J2 step 3) | `pages/DemoRequestPage.tsx`, `POST /api/demo-sessions` | Anyone can create sessions (no rate limit) |
| F1.2 | Session creation and LiveKit room | VERIFIED LIVE | `services/demoSessionService.ts`, `integrations/livekitClient.ts` | none |
| F1.3 | Signed join keys (HMAC, expiry, role from payload) | VERIFIED LIVE / OFFLINE | `utils/sessionJoinToken.ts`, `escalationAuth.test.ts` | No revocation before expiry (DECISIONS #16) |
| F1.4 | LiveKit tokens with role grants | IMPLEMENTED | `livekitClient.ts:24-40` | Participants may publish data |
| F1.5 | Prospect join, auto-join on arrival | VERIFIED LIVE (J2 step 4) | `pages/DemoRoomPage.tsx` | none |
| F1.6 | Agent joins room | VERIFIED LIVE (J2: "In this call" shows MetaMate) | `integrations/livekitAgentClient.ts` | none |
| F1.7 | Human joins via invitation | VERIFIED LIVE (J2 step 11) | `pages/HumanJoinPage.tsx`, `/join` | none |
| F1.8 | Start demo | VERIFIED LIVE (J2 step 5) | `POST /:id/start` plus `runtime/start` | Two start paths, bridged by `sessionLifecycleBridge.ts` |
| F1.9 | End demo for everyone | VERIFIED LIVE (J2 step 16) | `POST /:id/end` (prospect key) and `runtime/end` (**no auth**) | none |
| F1.10 | Lifecycle transitions with CAS and no backward moves | VERIFIED OFFLINE (P3) | `storage/sessionStore.ts`; `handback.test.ts` | none |
| F1.11 | Hyperbrowser session plus Playwright over CDP | VERIFIED LIVE | `integrations/hyperbrowserClient.ts`, `browserAutomationService.ts` | **1 concurrent session (free plan); no global slot lock** |
| F1.12 | Automated product login with the test account | VERIFIED LIVE (J2: inventory shown logged in) | `browserAutomationService.ts` | Login form may be visible on the shared screen (not verified) |
| F1.13 | Local browser fallback | NOT IMPLEMENTED | none | Hyperbrowser outage means no demo |
| F1.14 | Allow-listed navigation (network-level route abort) | VERIFIED OFFLINE (`browserPolicy.test.ts`) | `browserAutomationService.ts:120-190` | none |
| F1.15 | Native screen share (CDP screencast → jpeg-js → LiveKit VideoSource) | VERIFIED LIVE (J2 step 6a) | `services/livekitScreenPublisher.ts` | FPS and resolution not measured |
| F1.16 | Live-view fallback | IMPLEMENTED | `screenShareService.ts` | Live-view URL returned by unauthenticated `runtime/view` |
| F1.17 | Idempotent cleanup on end | VERIFIED LIVE (0 Hyperbrowser sessions after J1 and J2) | `demoOrchestratorService.ts:405-440` | none |
| F1.18 | Repeated demo sessions | VERIFIED LIVE (J1 then J2 back-to-back) | none | none |
| F1.19 | Stale session recovery | VERIFIED OFFLINE plus dry run | `scripts/recoverStaleSessions.ts`; dry run found 1 stale (`2f244379`) | `--apply` needs approval |

## Phase 2: conversational AI (B; transcript UI A)
| ID | Feature | Status | Evidence | Limitation |
|---|---|---|---|---|
| F2.1 | Greeting (prewarmed during browser start) | VERIFIED LIVE (B-live); audio track present in J2 | `demoOrchestratorService.ts:100-141` | Audible playback not verified by a human in J2 |
| F2.2 | Mic capture, LiveKit audio subscription | VERIFIED LIVE (B-live, recorded PCM fixture) | `services/voiceService.ts` | **Real mic NOT verified** |
| F2.3 | Groq Whisper STT | VERIFIED LIVE (B-live fixture) | `aiProviderClient.groqTranscribe` | J2 showed the fake-mic tone transcribed as "so": **noise yields junk turns** |
| F2.4 | Energy VAD and silence filtering | VERIFIED OFFLINE (`voiceAudio.test.ts`) | `voiceService.ts` | Echo handling not verified |
| F2.5 | Language configuration | NOT IMPLEMENTED (English only) | none | disclose |
| F2.6 | Knowledge-grounded answers | VERIFIED LIVE (B-live "answers from manual knowledge") | `conversationService.ts` | none |
| F2.7 | Intent classification and planner | VERIFIED LIVE (J2: SHOW, ESCALATE, HANDOFF_QUIET) | `conversationService.ts` | **J1: "sort products by price" misclassified as a pricing escalation** |
| F2.8 | Natural-language navigation (≤5 steps, verified page change) | VERIFIED LIVE (J2 steps 7, 8, 15) | `demoOrchestratorService.ts:266` | J1: "log in and show inventory" answered "could not find the right control" while already there |
| F2.9 | Pricing, commitment and identity guards | VERIFIED OFFLINE (`conversationGuards.test.ts`) plus B-live | `escalationTriggers.ts` | none |
| F2.10 | Kokoro TTS (local) | VERIFIED LIVE (server "Kokoro TTS ready" 2.6–4.1 s; B-live voice) | `integrations/kokoroClient.ts`, `ttsClient.ts` | CPU synthesis about 1–1.5× real time |
| F2.11 | Gemini TTS fallback | IMPLEMENTED (opt-in live test) | `ttsClient.ts` | Free tier 429s |
| F2.12 | Sentence pipelining and interruption by epoch | VERIFIED OFFLINE (`tts.test.ts`) | `voiceService.ts` | none |
| F2.13 | Transcript persistence | VERIFIED LIVE | `conversation_messages` | none |
| F2.14 | Live transcript panel (WS, history, dedupe) | VERIFIED LIVE (J2 step 9) | `components/meeting/TranscriptPanel.tsx`, `hooks/useMeetingState.ts`, `GET /:id/messages` | Expert speech is transcribed only if the voice pipeline captures it |
| F2.15 | Text-input fallback in the UI | NOT IMPLEMENTED (API only: `runtime/message`) | none | none |
| F2.16 | Agent status display | IMPLEMENTED | meeting badge ("Bringing in a teammate") | none |
| F2.17 | Invalid JSON retry, provider failure handling | VERIFIED OFFLINE | `aiProviderClient` | none |
| F2.18 | Cancel pending replies on end | IMPLEMENTED | `stopAgent`, epoch | Not tested live |

## Phase 3: human escalation (B engine; A HTTP, WS and UI)
| ID | Feature | Status | Evidence | Limitation |
|---|---|---|---|---|
| F3.1 | Talk to a human button | VERIFIED LIVE (J2 step 10) | `components/meeting/TalkToHumanButton.tsx`, `POST /:id/escalate` | none |
| F3.2 | AI-triggered escalation | VERIFIED LIVE (J1, P3) | `escalationTriggers.ts` | Over-triggers on the word "price" |
| F3.3 | Role routing and expert selection by availability | VERIFIED LIVE (J2: HUMAN_REQUESTED → Priya Sales) | `handoffCoordinator.ts`, `teamAvailabilityService.ts` | none |
| F3.4 | Calendar free/busy | VERIFIED LIVE (P3, reported) | `calendarClient` | Not re-run |
| F3.5 | Calendar invitation as the notification channel | VERIFIED LIVE (P3, reported) | `expertNotificationService.ts` | Seed experts use example.com and are skipped; **needs one real inbox for the demo** |
| F3.6 | Signed expert invitation (30 min, member and session bound) | VERIFIED LIVE (J2) | `demoSessionService.ts:407-419` | Calendar owner can read the link |
| F3.7 | Handoff briefing (expert only) | VERIFIED LIVE (J2 expert view; not shown to the prospect) | `ExpertHandoffPanel.tsx`, `GET /escalations/:id/handoff-context` | none |
| F3.8 | Escalation banner driven by `escalation.status` | VERIFIED LIVE (J2 screenshots) | `EscalationBanner.tsx` | none |
| F3.9 | ACCEPTED only on real room entry; presence on both sides | VERIFIED LIVE (J2 steps 11–12) | `handoffCoordinator.ts` | none |
| F3.10 | AI quiet while the expert is live | VERIFIED LIVE (J2 step 13: `HANDOFF_QUIET`) | none | none |
| F3.11 | UI handback ("Return to MetaMate") | VERIFIED LIVE (J2 step 14) | `POST /escalations/:id/resolve` | none |
| F3.12 | Voice handback ("MetaMate, continue") | VERIFIED LIVE (B-live, text human utterance) | `handback.ts` | Real voice not verified |
| F3.13 | Resume from the current page | VERIFIED LIVE (J2 step 15) | none | none |
| F3.14 | Repeat escalation, dedupe while active | VERIFIED LIVE (B-live, P3) | none | none |
| F3.15 | Join timeout (120 s), UNAVAILABLE, follow-up offer | VERIFIED LIVE (B-live "nobody available"); offline tests | `followUpScheduler.ts` | none |
| F3.16 | Follow-up booking (calendar) | VERIFIED LIVE (P3, reported) | `POST /:id/follow-up` | none |
| F3.17 | Expert disconnect grace (20 s) | VERIFIED OFFLINE (`handoffCoordinator.test.ts`) | none | In-memory; lost on restart |
| F3.18 | Team management and availability | VERIFIED LIVE (P3) | `pages/TeamMembersPage.tsx` | none |

## Phase 4: learning and analytics (B engine; A UI and session list)
| ID | Feature | Status | Evidence | Limitation |
|---|---|---|---|---|
| F4.1 | Learn from URL (≤5 pages, read-only, allow-listed) | VERIFIED LIVE (J2: Swag Labs, 2 analysed, 0 skipped, 11 items, about 30 s) | `productLearningService.ts` | Shallow crawl (5 pages) |
| F4.2 | Async 202, reuse 200, 409 in progress | VERIFIED LIVE plus `productLearning.test.ts` | `demoRuntimeRoutes.ts:37` | **No auth** |
| F4.3 | Partial-failure recovery; old knowledge kept on failure | VERIFIED OFFLINE | `productLearningService.ts:90-97` | none |
| F4.4 | Learning UI (status, coverage, summary, resume polling) | VERIFIED LIVE | `ProductLearningPanel.tsx` | none |
| F4.5 | Knowledge preview | IMPLEMENTED (learned page titles plus "Suggested demo flow") | none | No full knowledge browser |
| F4.6 | Analytics on end, idempotent, AI-failure fallback | VERIFIED LIVE (J2: report in about 6 s) plus `analytics.test.ts` | `analyticsService.ts` | Summary misattributed which question caused the escalation (J2) |
| F4.7 | Session report UI (generating, timeout, empty, AI-unavailable states) | VERIFIED LIVE | `pages/SessionAnalyticsPage.tsx` | none |
| F4.8 | Session list API and dashboard | VERIFIED LIVE | `GET /api/demo-sessions`, `DashboardPage.tsx` | none |
| F4.9 | Analytics overview and Calls pages | VERIFIED LIVE (screenshots) | `AnalyticsOverviewPage.tsx`, `AnalyticsCallsPage.tsx`, `GET /api/analytics/overview` | Computed on read (500 rows) |
| F4.10 | Confusion points | PARTIAL | Shown as unanswered questions and escalation topics | No dedicated metric; do not claim one |
| F4.11 | Learning from expert answers | NOT IMPLEMENTED | none | Do not claim |
| F4.12 | Semantic retrieval / embeddings | NOT IMPLEMENTED | none | Do not claim |
| F4.13 | Second-call reuse of learned product knowledge | VERIFIED LIVE (200 `reused:true`) | none | This is product knowledge reuse, not reuse of expert answers |

## Phase 5: deployment (A + B)
| ID | Feature | Status | Notes |
|---|---|---|---|
| F5.1 | Vercel config (SPA rewrite) | NOT IMPLEMENTED | No `vercel.json` |
| F5.2 | Render config | NOT IMPLEMENTED | No `render.yaml`. `build`/`start` scripts exist. |
| F5.3 | Neon production DB and `db:migrate:prod` | IMPLEMENTED (script) / NOT RUN | none |
| F5.4 | Hosted Kokoro | NOT RUN | See 06 |
| F5.5 | Tunnel for a local backend | NOT IMPLEMENTED (documented only) | none |
| F5.6 | Hosted regression, rehearsal, backup video | NOT STARTED | none |

## Totals (88 features in the tables above)
| Status | Count |
|---|---:|
| VERIFIED LIVE (12 of them rely on reported P3/B-live evidence, not re-run in this audit) | 53 |
| VERIFIED OFFLINE | 12 |
| IMPLEMENTED (unverified) | 12 |
| PARTIAL | 1 |
| BROKEN | 0 |
| NOT IMPLEMENTED | 8 (5 in Phase 0–4, 3 in Phase 5) |
| NOT RUN | 2 (Phase 5) |
