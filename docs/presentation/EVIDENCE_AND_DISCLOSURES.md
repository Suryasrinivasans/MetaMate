# Evidence and disclosures

Basis: repository at `devA` / `d206a4a` (11 Dec, 11:35 IST), audit reports in `docs/audit/` (11:03–11:35), plus one offline unit-test run made while preparing this deck. No services were started and no paid APIs were called.

## 1. Feature status

### Implemented and verified live
| Capability | Evidence |
|---|---|
| Product registration with AES-256-GCM encrypted test password | F0b.1, F0b.4; `utils/credentialCrypto.ts` |
| Demo request, LiveKit room, signed join keys | F1.1–F1.5; `utils/sessionJoinToken.ts` |
| Agent joins as a participant; native screen share of the cloud browser | F1.6, F1.15; `livekitScreenPublisher.ts` |
| Hyperbrowser + Playwright, automated login, allow-listed navigation | F1.11, F1.12, F1.14 |
| Idempotent cleanup; repeated sessions | F1.17, F1.18 |
| Knowledge-grounded answers, natural-language navigation (typed turns) | F2.6, F2.8 (J2) |
| Kokoro TTS (local), transcript persistence and live panel | F2.10, F2.13, F2.14 |
| Talk-to-a-human, AI-triggered escalation, role/availability routing | F3.1–F3.3 |
| Calendar invite notification; calendar free/busy; follow-up booking | F3.4, F3.5, F3.16 (reported by team, not re-run) |
| Expert briefing, same-call join, AI quiet, hand-back (UI), resume | F3.6–F3.11, F3.13 |
| 120 s timeout → UNAVAILABLE + follow-up offer | F3.15 |
| Learn from URL (≤5 pages), reuse on repeat URL | F4.1, F4.2, F4.13 |
| Post-demo analytics, session report, dashboard, overview | F4.6–F4.9 |

### Implemented, verified offline or with recorded audio only
- Voice input via Groq Whisper on a **recorded** audio fixture (F2.2, F2.3); **real microphone not verified** at audit time
- Voice hand-back "MetaMate, continue" (F3.12; tested with a text utterance)
- Interruption handling (F2.12), guards (F2.9), expert disconnect grace (F3.17)
- Live-view fallback (F1.16), Gemini TTS fallback (F2.11)
- Runtime route authorisation (`d206a4a`, `runtimeAuth.test.ts`, `runtimeRoutesHttp.test.ts`)

### Partial
- Confusion points: unanswered questions and escalation topics only (F4.10)
- Security: product POST/PATCH still without operator auth (S3); no rate limiting (S6)
- Phase 5 deployment: audit and runtime auth done; hosting not configured

### Not implemented / planned
- Text question box in the meeting UI (F2.15)
- Local browser fallback (F1.13, E6)
- Learning from expert answers (F4.11, E5); semantic retrieval (F4.12)
- Languages other than English (F2.5)
- `frontend/vercel.json`, `render.yaml`, hosted run, git tags (F5.1–F5.6)
- Frontend automated tests

## 2. Verified testing results
| Check | Result | Source |
|---|---|---|
| Backend unit tests at `d206a4a` | **162 / 162 pass**, 25 suites, ~25 s | Re-run for this deck (offline, mocked) |
| Backend unit tests at `49608f1` | 136 / 136 | audit 03 |
| Typecheck, build | PASS (chunk-size warning) | audit 03 (at `49608f1`, not re-run) |
| Frontend lint | 0 errors, 18 warnings | audit 03 |
| Live UI journey J2 | **19 / 19** with real providers; prospect turns typed | audit 01, 03 |
| Live UI journey J1 | 11 / 12; stopped at an unintended pricing escalation | audit 03 |
| Dev B live suites | journey 8/8, voice 3/3 (reported) | audit 03 |
| Phase 2 suites | unit 40/40, live journey 6/6, voice 3/3, Kokoro 3/3 | DEVELOPMENT_PLAN.md |
| Forced re-learn, Swag Labs | 11 items, ~30 s | audit 03 |
| Real-mic rehearsal | **Not run at audit time** | `[TEAM CONFIRMATION REQUIRED]` |

## 3. External dependencies and services
| Service | Use | Notes |
|---|---|---|
| LiveKit Cloud (`livekit-server-sdk`, `livekit-client`, `@livekit/rtc-node`) | Room audio and video, agent tracks | Vendor terms |
| Hyperbrowser (`@hyperbrowser/sdk`) + `playwright-core` | Cloud browser | Free plan: 1 concurrent session |
| Groq (`openai/gpt-oss-20b`, `whisper-large-v3-turbo`) | Conversation, intent, STT | No OpenAI API is called |
| Google Gemini (`gemini-3.5-flash` + lite fallback) | Learning, screenshots, analytics, optional TTS | Free-tier 429s |
| Kokoro-82M via `kokoro-js` (Apache-2.0) | Local TTS | 92 MB model, CPU |
| Google Calendar API (OAuth) | Free/busy, invites, follow-ups | Needs a real inbox for the expert |
| PostgreSQL + Drizzle ORM | Persistence | Neon production DB not verified |
| React 19, Vite, Tailwind v4, shadcn/ui, Express 5, zod, ws | App stack | DECISIONS #3–#5 |

## 4. AI tools and AI-generated components
- **Runtime AI:** listed in `docs/AI_DISCLOSURE.md` (Kokoro, Gemini, Groq) and above. The analytics summary is AI-generated and labelled as such in the UI.
- **AI-assisted development:** `AGENTS.md` contains instructions for AI coding assistants. The extent of AI-generated code is **not documented**. `[TEAM CONFIRMATION REQUIRED]`
- **This presentation content** was drafted with an AI assistant from repository evidence. `[TEAM CONFIRMATION REQUIRED: decide whether to disclose]`

## 5. Known limitations (from audit 05, updated)
L1 single browser slot, no lock · L2 no local browser fallback · L3 only simple login forms, ≤5 learned pages · L4 "price" false positive · L5 9–16 s turns, CPU TTS · L6 real mic unverified, noise → junk turns · L7 barge-in drops only queued sentences · L8 expert speech transcribed only if captured · L9 calendar is the only expert channel · L10 in-memory hand-off state · L11 confusion points partial · L12 AI summary can misattribute · L13 no expert-answer learning · L14 **partly fixed** (runtime and learn routes now authorised; product writes still open) · L15 hosted Kokoro unproven · L16 no rate limiting or scaling · L17 quotas unmonitored · L18 no frontend tests.

## 6. Claims requiring team confirmation
1. Anything done after commit `d206a4a` (11:35): hosting, UI revamp, E1–E4 fixes, tags
2. Real-microphone rehearsal result
3. Backup video recorded and stored
4. Name and real inbox of the demo expert ("Priya" is the seed/example name)
5. Whether the demo runs locally, or with a Vercel frontend and tunnelled backend
6. Team member names and roles for the title or closing slide (Dev A, Dev B, Designer, BA in docs)
7. Extent of AI-assisted coding
8. Any market or business figures you wish to add (none exist in the repo)
9. Per-demo running cost
10. Slide order: demo after Slide 4 (as briefed) or after Slide 2

## 7. Discrepancies found
| Topic | Documentation says | Implementation / evidence shows |
|---|---|---|
| Phase status | `TASK_OWNERSHIP.md` shows Phases 1, 2, 4 "Not started"; Phase 0b/3 "uncommitted" | All are committed and merged; audit confirms phases 0–4 done |
| Number of phases | Plan lists Phases 1–5 | Phase 0 foundation tracked separately; deck uses 0–5 |
| Security S1/S2 | Audit (11:35) lists them as CRITICAL open | Fixed in `d206a4a` (`runtimeAuth.ts`) |
| Unit test count | Audit: 136 | Now 162 (new auth tests) |
| Hosting | README: frontend on Vercel, backend on Render | No deploy config; audit recommends a local backend plus tunnel because of Kokoro |
| Notification channel | Plan: email or Slack; DECISIONS #22: console links | Google Calendar invite (console stays as fallback) |
| TTS | Plan/commit names reference OpenAI | OpenAI TTS removed; Kokoro primary (DECISIONS #15) |
| Escalation timers | DECISIONS #20: 180 s / 45 s | Superseded by #23: 120 s / 20 s |
| Expert join route | Plan: `/join/:escalationId?key=` | Built: `/join/:sessionId#invite=…` |
| `.env.example` | Should list all variables | Lists ~10 of ~25 (audit F0.3) |

## 8. Repository references for major claims
| Claim | Reference |
|---|---|
| Native screen share via LiveKit | `backend/src/services/livekitScreenPublisher.ts`; audit F1.15 |
| Safe browser actions and allow-list | `backend/src/services/browserAutomationService.ts`; `test/unit/browserPolicy.test.ts` |
| Same-call human hand-off | `services/handoffCoordinator.ts`, `handback.ts`; `frontend/src/pages/HumanJoinPage.tsx`; DECISIONS #23 |
| Calendar notification honesty statuses | `services/expertNotificationService.ts`; INTEGRATIONS.md |
| Learn from URL | `services/productLearningService.ts`; `test/unit/productLearning.test.ts` |
| Analytics from recorded facts | `services/analyticsService.ts`; DECISIONS #24 |
| Encrypted credentials | `utils/credentialCrypto.ts`; DECISIONS #11 |
| Signed join keys | `utils/sessionJoinToken.ts`; DECISIONS #16 |
| Runtime auth | `services/runtimeAuth.ts`; commit `d206a4a` |
| 19/19 journey, timings | `docs/audit/01`, `03`, `04` |
