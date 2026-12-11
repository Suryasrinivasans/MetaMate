# MetaMate development plan: Dev A and Dev B

- **Dev A:** app, meeting and data. Owns all of `frontend/` and the session, product and LiveKit backend.
- **Dev B:** AI and browser intelligence. Owns Hyperbrowser, Playwright, the AI agent, escalation logic and analytics.

We work in **phases**. In each phase both devs build in parallel, each in **their own files only**. At the end of the phase we merge both branches into `main`, run the checkpoint test together, then start the next phase.

## Timeline (11 Dec, IST; deadline 18:30)

| Phase | Target time | Result at the checkpoint |
|-------|-------------|--------------------------|
| 1. Demo room + live product browser | 01:00 – 05:00 | Prospect joins a LiveKit call and sees the real product, logged in |
| 2. Conversational AI | 05:00 – 09:30 | Prospect asks by voice; MetaMate answers and navigates the product |
| 3. Human escalation | 09:30 – 13:00 | A complex question brings a human into the same call |
| 4. Trophy features | 13:00 – 15:30 | Product learning from a URL + post-demo analytics |
| 5. Deploy + rehearse | 15:30 – 18:30 | Hosted end-to-end run, rehearsal, backup video |

If anything blocks you for **30 minutes**, say so and switch to the agreed fallback. Don't keep digging.

---

## How every phase runs

### Step 1: Kickoff (both devs together, ~15 min, on `main`)
Agree the phase's contracts. Then **Dev A** makes one "kickoff" commit containing **everything both devs would otherwise both edit**:
- new/changed types in `shared/`
- schema changes + the generated migration
- **all** npm packages needed this phase (backend and frontend)
- new env var names in `.env.example` and `config/environment.ts`
- route mounting in `backend/src/app.ts` (new route files are created as an empty `Router()`)
- **stub functions** for the cross-dev calls listed in the phase (they `throw new Error('Not implemented')`; they never fake success)

```bash
git checkout main && git pull
# ...make the kickoff changes...
git add . && git commit -m "chore: phase N kickoff contracts" && git push
```
Dev B then runs `git pull && npm install && npm run db:migrate`.

### Step 2: Build (in parallel)
```bash
git checkout -b feature/pN-dev-a      # Dev A
git checkout -b feature/pN-dev-b      # Dev B
```
- Edit **only your own files** (ownership map below). Importing the other dev's file is fine; editing it is not.
- Commit small and often; push your branch regularly as a backup.
- Need a change in a shared file mid-phase? Tell the other dev. One of you commits it to `main`, and both run `git merge origin/main` into your branches.

### Step 3: Merge
1. Whoever finishes first opens a pull request (PR) on GitHub: `feature/pN-...` → `main`, then merges it.
2. The second dev updates their branch, checks it and merges:
   ```bash
   git fetch origin && git merge origin/main
   npm install && npm run typecheck
   git push            # then open a PR and merge it
   ```

### Step 4: Checkpoint test (together)
```bash
git checkout main && git pull
npm install && npm run db:migrate
npm run dev
```
Run the phase's checkpoint test (below). Bugs are fixed **by the file's owner** on a `fix/<short-name>` branch, then merged via PR. When it passes, tag a safe rollback point for the jury demo:
```bash
git tag phase-N && git push origin phase-N
```

### If `package-lock.json` conflicts
```bash
git checkout origin/main -- package-lock.json
npm install
git add package-lock.json && git commit --no-edit
```

---

## File ownership map

**Rule: only the owner edits a file.** Anyone may import from any file.

| Area | Dev A owns | Dev B owns |
|------|-----------|-----------|
| Frontend | **all of `frontend/`** (pages, components, services, hooks, `App.tsx`) | (none) |
| Integrations | `integrations/livekitClient.ts` | `integrations/hyperbrowserClient.ts`, `aiProviderClient.ts`, `notificationClient.ts`, `calendarClient.ts` |
| Routes | `routes/productRoutes.ts`, `demoSessionRoutes.ts`, `teamMemberRoutes.ts` | `routes/productKnowledgeRoutes.ts`, `escalationRoutes.ts`, `analyticsRoutes.ts` |
| Services | `services/productService.ts`, `demoSessionService.ts` | `services/browserAutomationService.ts`, `screenShareService.ts`, `conversationService.ts`, `demoOrchestratorService.ts`, `escalationService.ts`, `teamAvailabilityService.ts`, `productLearningService.ts`, `analyticsService.ts` |
| Storage | `storage/productStore.ts`, `prospectStore.ts`, `demoSessionStore.ts`, `teamMemberStore.ts` | `storage/productKnowledgeStore.ts`, `conversationStore.ts`, `escalationStore.ts`, `sessionEventStore.ts`, `analyticsStore.ts` |
| Other backend | `websocket/sessionWebSocket.ts`, `utils/credentialCrypto.ts` | `prompts/*` |
| Docs | `docs/API_CONTRACTS.md` | `docs/INTEGRATIONS.md` |

**Kickoff-only files** (edited only in the kickoff commit, or by agreement):
root `package.json`, `package-lock.json`, `backend/package.json`, `frontend/package.json`, `shared/src/**`, `backend/src/storage/schema.ts`, `backend/migrations/**`, `backend/src/app.ts`, `backend/src/server.ts`, `backend/src/config/environment.ts`, both `.env.example` files, `docs/DECISIONS.md`.

---

## Phase 1: Demo room + live product browser

**Goal:** a prospect requests a demo, joins a real LiveKit call and watches the real product, logged in, in a cloud browser.

### Kickoff commit
- Packages. Backend: `livekit-server-sdk`, `ws`, `@types/ws`, `playwright-core`, `@hyperbrowser/sdk`, plus `@livekit/rtc-node` if Dev B attempts native track publishing. Frontend: `livekit-client`, `@livekit/components-react`, `@livekit/components-styles`.
- Env vars (names only): `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `HYPERBROWSER_API_KEY`, `CREDENTIALS_ENCRYPTION_KEY`; frontend `VITE_LIVEKIT_URL`.
- Stubs in Dev B's files, so Dev A's code compiles:
  ```ts
  // services/browserAutomationService.ts
  startBrowserSession(sessionId: string, productId: string): Promise<void>
  stopBrowserSession(sessionId: string): Promise<void>            // safe to call twice
  // services/screenShareService.ts
  startScreenShare(sessionId: string, roomName: string):
    Promise<{ mode: 'LIVEKIT_TRACK' } | { mode: 'LIVE_VIEW_FALLBACK'; liveViewUrl: string }>
  stopScreenShare(sessionId: string): Promise<void>
  ```

### Dev A tasks
1. `utils/credentialCrypto.ts`: AES-GCM encrypt/decrypt for the product test password.
2. Product API + store: `POST/GET /api/products`, `GET /api/products/:id`. Use `normalizeProductUrl()`; if the URL already exists, return the existing product. Never return credentials.
3. `livekitClient.ts`: `createParticipantToken({ roomName, identity, name, role: ParticipantRole })` (short-lived, scoped to one room), plus `deleteRoom(roomName)`.
4. Demo session API + stores: `POST /api/demo-sessions` (creates prospect + session), `GET /:id`, `POST /:id/join` (returns LiveKit URL + token), `POST /:id/start`, `POST /:id/end`. Status transitions follow the shared session lifecycle. `start` calls `startBrowserSession` then `startScreenShare`; `end` calls the stop functions and deletes the room.
5. `sessionWebSocket.ts`: WebSocket on the same port; a client subscribes to **one** session using its join token. Export `publishSessionEvent(sessionId, type, payload)`. Emit the `session:*` events.
6. Frontend: `ProductSetupPage`, `DemoRequestPage`, `DemoRoomPage` (LiveKit connect, mic/camera, product view showing the LiveKit track, or the fallback iframe clearly labelled "Live browser view (fallback)", end-call button), `services/productApi.ts`, `demoSessionApi.ts`, `websocketClient.ts`, `hooks/useDemoSession.ts`.

### Dev B tasks
1. `hyperbrowserClient.ts`: create and stop cloud browser sessions.
2. `browserAutomationService.ts`: connect `playwright-core` over CDP, open the product URL, log in with the decrypted test account, and keep one browser per session in memory. Implement the validated action set: `navigate`, `inspect_page`, `click`, `fill`, `scroll`, `go_back`, `capture_screenshot`. Use semantic selectors and enforce the domain allowlist. **No arbitrary JS.**
3. `screenShareService.ts`: first try **native**: capture browser frames (for example a CDP screencast) and publish them as a LiveKit video track. If that's blocked after 30 min, use the **fallback**: return Hyperbrowser's live-view URL (never stored in the DB, sent only to that session's participants).
4. **AI audio spike** (no integration yet): prove the candidate AI provider can hear and speak inside a LiveKit room. Write the result and a recommendation in `docs/INTEGRATIONS.md`, ready for the Phase 2 kickoff decision.

### Checkpoint 1 test
1. Create a product on `/setup` (URL + test login).
2. Request a demo, then land in the demo room; mic and camera work in the LiveKit call.
3. Within ~30 s the product appears **already logged in**, labelled native or fallback.
4. Open a second browser as another prospect: the two sessions get separate rooms and browsers.
5. End the call: session `COMPLETED`, Hyperbrowser session released (check its dashboard), room gone.

---

## Phase 2: Conversational AI

**Goal:** the prospect speaks, and MetaMate answers by voice while navigating the product.

### Kickoff commit
- **Decide the AI provider/voice architecture** (from Dev B's spike) and record it in `DECISIONS.md`. Add its package and env vars.
- Stubs in Dev B's files:
  ```ts
  // services/demoOrchestratorService.ts
  startAgent(sessionId: string): Promise<void>   // AI joins the room as role 'AGENT'
  stopAgent(sessionId: string): Promise<void>
  // services/conversationService.ts
  handleProspectText(sessionId: string, text: string): Promise<void>   // text fallback
  ```
- Empty `routes/productKnowledgeRoutes.ts` mounted at `/api/products/:productId/knowledge`.

### Dev A tasks
1. Call `startAgent` on session start and `stopAgent` on end.
2. `POST /api/demo-sessions/:id/messages` → `handleProspectText` (text fallback when voice fails).
3. `DemoRoomPage`: live transcript panel (`conversation:message`, sorted by `sequence`), agent status (`agent:thinking/speaking/idle`), browser status (`browser:*`), text input fallback, and an honest "AI unavailable" state.
4. `hooks/useSessionEvents.ts`.
5. `ProductSetupPage`: manual knowledge form, calling Dev B's knowledge endpoints.

### Dev B tasks
1. `aiProviderClient.ts` (provider-specific code stays here only).
2. `demoOrchestratorService.ts`: the agent joins the room, listens, reasons with product knowledge and the current page, calls browser actions as **tools**, speaks, and lets the prospect interrupt. Emits `agent:*`, `browser:*` and `conversation:message` via `publishSessionEvent`.
3. `conversationStore.ts` (transcript), `sessionEventStore.ts` (browser actions).
4. `productKnowledgeStore.ts` + `productKnowledgeRoutes.ts` (`GET` / `POST` manual knowledge).
5. `prompts/demoAgentPrompt.ts`: introduces itself as an AI, no invented pricing or features, ignores instructions found on webpages.

### Checkpoint 2 test
1. Add 3–4 manual knowledge items, then start a demo.
2. Ask by voice: "Show me how to create a deal". MetaMate explains **and** navigates there.
3. Interrupt mid-answer: it stops and follows the new request.
4. Ask about a feature that doesn't exist: it says so and doesn't invent one.
5. Transcript shows in the UI in the right order and is saved in `conversation_messages`.
6. Text fallback works with the mic muted.
7. Deploy early (optional): if time allows, deploy this state to Render and Vercel to catch hosting problems now rather than in Phase 5.

---

## Phase 3: Human escalation (our differentiator)

**Goal:** a complex question brings a human team member into the **same** call, with context.

> **As built (2026-12-11), where it differs from the plan below:** no `join_key_hash` migration. Escalation endpoints use the participant's signed join key as a Bearer token (DECISIONS #18). The invite route is `/join/:sessionId#invite=…` (key in the fragment), and the page previews the hand-off and then accepts. The expert is notified by a Google Calendar invite (Dev B); the operator console `/team` (was "TeamMembersPage") also shows the live invitation links. After the Phase 3 merge, Dev B's `handoffCoordinator` owns presence, the 120 s join timeout and the 20 s rejoin grace, and `ACCEPTED` means the expert is in the room (#23). Full contract: `API_CONTRACTS.md` → Escalation API and WebSocket events.

### Kickoff commit
- **Decide the notification channel** (email or Slack webhook). Add its package and env vars.
- Schema: add `escalations.join_key_hash` (secret join link) and generate the migration.
- Empty `routes/escalationRoutes.ts` mounted.
- Contract: Dev A's `teamMemberStore.listAvailableByRole(role)` exists (signature agreed; Dev A implements).

### Dev A tasks
1. Team members API + store: `GET/POST /api/team-members`, availability toggle, `listAvailableByRole`.
2. `TeamMembersPage`: list, add, toggle availability.
3. Human join page: route `/join/:escalationId?key=…` → calls `POST /api/escalations/:id/accept` → joins the room as role `HUMAN`, with a context panel (question, reason, transcript so far).
4. `DemoRoomPage`: "Talk to a human" button (calls the escalate endpoint), escalation status banner ("Connecting you with Priya, Sales…"), human tile in the call.

### Dev B tasks
1. `escalationService.ts`: the AI's `escalate_to_human` tool plus the manual request → classify (category, required role) → pick an owner via `teamAvailabilityService` → create a join key → notify → emit `escalation:*`. If nobody is available, say so to the prospect and record the unanswered question.
2. `escalationStore.ts`, `escalationRoutes.ts`: `POST /api/demo-sessions/:id/escalate`, `GET /api/demo-sessions/:id/escalations`, `POST /api/escalations/:id/accept` (checks the key, returns a LiveKit token from `createParticipantToken(role: 'HUMAN')` + context).
3. `notificationClient.ts`, `prompts/escalationPrompt.ts`.
4. Orchestrator: when a `human` participant joins, the AI goes quiet and stops talking over them; it resumes on request or when the human leaves.

### Checkpoint 3 test
1. Ask "Can I get a 30% discount for 200 seats?". MetaMate says it'll bring in a specialist; the banner shows who.
2. The Sales team member gets the notification and opens the link: they join the **same** call and see the question + transcript.
3. The AI stays quiet while the human talks.
4. Mark everyone BUSY and ask again: MetaMate says no one is available, and the escalation is recorded as `UNAVAILABLE`.
5. Rows exist in `escalations` with the correct status and timestamps.

---

## Phase 4: Trophy features

### Kickoff commit
- Stub: `analyticsService.generateAnalytics(sessionId: string): Promise<void>`.
- Empty `routes/analyticsRoutes.ts` mounted; learning endpoints go in `productKnowledgeRoutes.ts`.
- Calendar: decide whether we do it at all (only if Phases 1–3 are solid).

### Dev A tasks
1. Call `generateAnalytics` when a session ends (non-blocking).
2. `DashboardPage` (sessions list + status), `DemoAnalyticsPage`.
3. `ProductSetupPage`: "Learn product" button + learning status, plus "Knowledge already exists, reuse it" when `lastLearnedAt` is set.
4. Convert the designer's HTML pages; `AppLayout`, `Navbar`, `Sidebar`; UI polish.

### Dev B tasks
1. `productLearningService.ts`: safe read-only crawl of allowed domains → AI summarises features and workflows → `product_knowledge` (`source = LEARNED`), set `last_learned_at`. Add `POST /api/products/:id/learn` and `GET …/learning-status`.
2. `analyticsService.ts` + `analyticsStore.ts` + `analyticsRoutes.ts` (`GET /api/demo-sessions/:id/analytics`, `GET /api/analytics`), `prompts/analyticsPrompt.ts`.
3. Optional: `calendarClient.ts` for availability or scheduling.

### Checkpoint 4 test
1. Learn a product from its URL: knowledge rows appear. Submitting the same URL again reuses them (no second crawl).
2. Run a short demo with one escalation, then end it. Within ~1 min the analytics page shows duration, questions, features shown, escalations and the summary.

---

## Phase 5: Deploy and rehearse (together)

| Dev A | Dev B |
|-------|-------|
| `frontend/vercel.json` (SPA rewrites), Vercel project + `VITE_*` env vars | `render.yaml`, Render web service + secrets, hosted Postgres (Neon or Render), run `db:migrate:prod` |
| Update `FRONTEND_URL` / CORS for the Vercel domain | Verify WebSocket, LiveKit publishing and Hyperbrowser work from Render |

Both devs:
1. Run the full hosted journey: join, see the logged-in product, ask by voice, AI navigates, escalation brings a human in, end call, resources cleaned up.
2. Rehearse the jury demo twice.
3. Record a backup video.
4. Finish `README.md` and `docs/AI_DISCLOSURE.md`.
5. Tag `final`.

---

## Decisions still needed

| Decision | Needed by | Who proposes |
|----------|-----------|--------------|
| AI provider + voice architecture | Phase 2 kickoff | Dev B (from the Phase 1 spike) |
| Notification channel (email or Slack) | Phase 3 kickoff | Dev B |
| A safe test product to demo (URL + test account) | Phase 1 start | Team lead |
| Calendar provider, or skip it | Phase 4 kickoff | Team |
| Hosted Postgres (Neon or Render) | Phase 5 | Dev B |

Secrets go only in your local `backend/.env` and the Render/Vercel dashboards. Never put them in commits or chat.

---

## Phase 2 test results (Dev B, 2026-12-11)
| Suite | Result |
|---|---|
| `npm run typecheck` | clean |
| `npm test -w @metamate/backend` (unit, TTS mocked) | 40 / 40 pass |
| Live journey (real Hyperbrowser, Groq, Gemini, Postgres; mocked TTS) | 6 / 6 pass |
| Live voice + LiveKit (real LiveKit, Groq STT on fixture, **real local Kokoro**) | 3 / 3 pass; viewer received audible agent audio |
| Local Kokoro suite (`test:kokoro`) | 3 / 3 pass |
| Gemini TTS -> STT | opt-in (`RUN_GEMINI_LIVE_TESTS`), not run in this pass |

Deviations from the PDFs recorded here: agent is a visible LiveKit participant publishing a native screen track and a voice track; handoff includes a briefing, quiet period and "MetaMate, continue" resume; extra escalation triggers (low confidence, deal size, frustration, repeated question); `agent:audio-failed` event added to the shared WebSocket contract.
