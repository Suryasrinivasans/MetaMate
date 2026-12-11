# 02 · Architecture and code audit

## Actual stack (installed versions read from `node_modules`)
| Component | Library / service | Version | Purpose | Runs in | Config (names only) | Fallback | Deploy notes | vs. original plan |
|---|---|---|---|---|---|---|---|---|
| Frontend | React 19, Vite 8, TS 7, Tailwind v4, shadcn, React Router | per lockfile | SPA | Browser / Vercel | `VITE_API_BASE_URL`, `VITE_WS_URL`, `VITE_LIVEKIT_URL` | none | Needs SPA rewrite | same |
| Meeting UI | `@livekit/components-react` | ^2.9 | Room, tiles, audio | Browser | none | none | none | same |
| API | Express 5 (ESM, nodenext) | 5.3.0 | REST | Node ≥20 (local Node 26.15) | `PORT`, `FRONTEND_URL` (CORS and invite origin) | none | none | same |
| Realtime | `ws` on the same HTTP server, `/ws` | 8.23.2 | Session events | Backend | none | Client resyncs over REST | Needs `wss://` behind HTTPS | Added in Phase 3 (DECISIONS #17) |
| DB | PostgreSQL + Drizzle (`pg`) | drizzle 0.45.4 | Persistence | Neon / local | `DATABASE_URL` | none | `db:migrate:prod` | Replaced in-memory plan (#8) |
| Room media | LiveKit Cloud; `livekit-server-sdk`, `@livekit/rtc-node` | 2.20.2 / 1.2.4 | Rooms, tokens, agent audio and video tracks | Backend (native addon) | `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` | none | Native addon; check Linux | same |
| Cloud browser | Hyperbrowser SDK + `playwright-core` over CDP | 1.6.0 / 1.65.2 | Product login, navigation, screencast | Hyperbrowser cloud | `HYPERBROWSER_API_KEY` | **None** (no local browser) | Free plan: 1 session | same |
| Conversation, intent, STT | Groq (`groq-sdk`) | 1.6.0 | Chat (`GROQ_CHAT_MODEL`), Whisper STT | Cloud | `GROQ_API_KEY`, `GROQ_CHAT_MODEL`, `GROQ_STT_MODEL` | Retries | Quotas unverified | Replaced OpenAI |
| Learning, analytics, TTS fallback | Gemini (`@google/genai`) | 3.9.0 | Page analysis, summary, optional TTS | Cloud | `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL` | Lite model on 429; metrics-only report | Quotas unverified | Replaced OpenAI |
| TTS | `kokoro-js` → transformers.js → `onnxruntime-node` (win32/linux/darwin binaries present) | 1.2.1 / ORT 1.21.0 | Local voice | **Backend process, CPU** | `TTS_PROVIDER`, `TTS_FALLBACK_PROVIDER`, `KOKORO_*` | Gemini TTS; text-only plus `agent:audio-failed` | Model cache under `node_modules`, about 370 MB RSS | Replaced OpenAI TTS |
| Calendar | `googleapis` (OAuth refresh token) | 191.0.0 | Free/busy, expert invite, follow-up | Cloud | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_REDIRECT_URI`, `GOOGLE_CALENDAR_ID` | `NOT_CONFIGURED`; `dev:invite` CLI | No callback route at runtime (refresh token) | Calendar used as the notification channel |
| Frames | `jpeg-js` | 0.4.4 | Decode screencast JPEG to I420 | Backend CPU | none | Live-view URL | CPU cost unmeasured | none |

Unused but configured: `OPENAI_API_KEY` is present in the local `backend/.env` but referenced nowhere in `backend/src` (LOW: remove it). Every runtime dependency in `backend/package.json` is imported.

## Runtime architecture
```mermaid
flowchart LR
  subgraph Browser["Prospect / Expert / Operator browser (React SPA)"]
    UI[Pages: Demo, Join, Product, Team, Analytics]
    LKC[LiveKit client]
    WSC[WS client]
  end
  subgraph Backend["Backend process (Express 5, Node)"]
    API[REST /api]
    WSS[ws /ws]
    ORCH[demoOrchestrator]
    CONV[conversationService]
    VOICE[voiceService + Kokoro ONNX]
    HC[handoffCoordinator in-memory]
    LEARN[productLearningService]
    AN[analyticsService]
    SCR[livekitScreenPublisher]
  end
  DB[(PostgreSQL / Neon)]
  LK[(LiveKit Cloud)]
  HB[(Hyperbrowser)]
  GROQ[(Groq chat + Whisper)]
  GEM[(Gemini)]
  GCAL[(Google Calendar)]
  UI -->|REST + Bearer join/operator key| API
  WSC <-->|subscribe with join key| WSS
  LKC <-->|WebRTC audio/video| LK
  API --> DB
  ORCH --> HB
  ORCH --> SCR -->|video track| LK
  VOICE <-->|agent audio track / prospect audio| LK
  VOICE --> GROQ
  CONV --> GROQ
  ORCH --> CONV
  HC --> GCAL
  HC -->|presence from agent room events| LK
  LEARN --> HB
  LEARN --> GEM
  AN --> GEM
  AN --> DB
  ORCH -->|sessionEventBus| WSS
```

## Journey traces (code evidence plus runtime evidence)
| Journey | Entry → path | State writes | External calls | Cleanup / errors | Runtime evidence |
|---|---|---|---|---|---|
| A. Product setup | `ProductSetupPage` → `POST /api/products` → zod → `normalizeProductUrl` → `credentialCrypto.encrypt` → `products` | products row | none | 409/400 envelopes | Local use (Phase 0b report) |
| B. Start demo | `DemoRequestPage` → `POST /demo-sessions` (room created, READY) → `/demo/:id` auto `POST /:id/join` (LiveKit token) → Start → `POST /:id/start` (IN_PROGRESS) → `sessionLifecycleBridge` → `startDemo` (prewarm greeting, `startBrowserSession` (idempotent per session), login, `startScreenShare`, agent joins, greeting) | sessions, session_events | LiveKit, Hyperbrowser, Groq, Kokoro | Room or browser failure gives FAILED with a safe reason | J2: start→first frame in UI about 18 s |
| C. Conversational navigation | Prospect audio → `voiceService` (VAD) → Groq STT → `handleProspectText` → `conversationService` (intent, knowledge) → planner (≤5 browser steps, allow-list) → `agentSay` → Kokoro → `AudioSource` | conversation_messages | Groq, Hyperbrowser, LiveKit | Epoch drops stale sentences | J2 typed turns 9–16 s per turn including navigation; real-mic STT **not run** |
| D. Escalation | Trigger (guard/intent) or `POST /:id/escalate` → `handoffCoordinator.pickOwnerNow` (role, availability, free/busy) → `createHumanInvitation` → ASSIGNED → calendar invite (background) → expert `/join` → `/accept` pre-flight → LiveKit join → coordinator sets ACCEPTED → agent quiet → `/resolve` or voice cue → `handBack` → recap → resume | escalations, session_events | Calendar, LiveKit | 120 s join timeout, 20 s disconnect grace (in-memory) | J2 steps 10–15 |
| E. Unavailable expert | Timeout → UNAVAILABLE → `escalation:unavailable` → banner offers follow-up → `POST /:id/follow-up` | escalations, sessions.calendar_event_id | Calendar | none | B-live "nobody available"; P3 |
| F. End | `POST /:id/end` (prospect) **or** `runtime/end` (no auth) → `endDemo`: `stopAgent` → `cleanupResources` (voice, screencast, agent disconnect, `stopBrowserSession`, `handoffs.clearSession`) → COMPLETED → `session:ended` → `generateAnalytics` (async) | sessions | LiveKit, Hyperbrowser, Gemini | Idempotent (`alreadyDone`) | J1/J2: 0 browsers left; report in about 6 s |
| G. Learning | `ProductLearningPanel` → `POST /products/:id/learn` → `startLearning` (inFlight set gives 409) → browser → ≤5 pages → Gemini per page → `replaceLearnedKnowledge` only on success → COMPLETED/FAILED | product_knowledge, products | Hyperbrowser, Gemini | Browser always closed; failure keeps old knowledge | J2: 30 s, 2 pages |
| H. Analytics | End → `generateAnalytics` → demo_analytics; `GET /:id/analytics` (operator or join key) → 404 `ANALYTICS_NOT_READY` triggers generation → UI polls 4 s, up to 120 s | demo_analytics | Gemini | Metrics-only fallback | J2 |

## Integration issues and debt (code evidence)
1. **Two entry points per lifecycle action.** start: `/:id/start` and `runtime/start`; end: `/:id/end` and `runtime/end`. The status writes are CAS-guarded and `endDemo` is idempotent, so double-ending is safe. The `runtime/*` duplicates exist for tests and the CLI and bypass authorization.
2. **No cross-session browser slot management.** `starting` in `browserAutomationService.ts:73` dedupes per session only. Learning (`productLearningService`) and demos compete for the single Hyperbrowser slot, and a second consumer fails at `sessions.create`. Not verified how that failure surfaces to the prospect.
3. **Process-local state.** Handoff timers, voice epochs, screen share and the browser map are all in memory. A restart mid-call orphans sessions (mitigated by `recoverStaleSessions`). This matters on Render free tier (spin-down, restarts).
4. **Overview analytics computed on read** over 500 sessions. Fine at hackathon scale.
5. **Frontend bundle.** `DemoRoomPage` chunk is 674 kB (182 kB gzip). Acceptable.
6. **Outdated docs.** `TASK_OWNERSHIP.md` status table shows phases 1, 2 and 4 "Not started" and 0b/3 "uncommitted". `DEVELOPMENT_PLAN.md` timeline (Phase 4 13:00–15:30) no longer matches reality. `API_CONTRACTS.md` line "Product knowledge, learning, analytics (TBD)" was fixed in Phase 4.
7. **`.env.example` incomplete** (10 of about 25 variable names). A fresh deploy cannot be configured from it.
8. **Ownership drift.** Dev A edited Dev B's `analyticsRoutes.ts` (auth) and `productKnowledgeRoutes.ts` (coverage field) in Phase 4. This is documented in `API_CONTRACTS.md`, but Dev B should review it.

## Not fully inspected (timebox)
- `voiceService.ts` internals (echo and interruption).
- `conversationService.ts` prompt content (prompt-injection hardening).
- `livekitScreenPublisher.ts` frame pacing.
- The frontend `HumanJoinPage` and `TeamMembersPage` error paths.
