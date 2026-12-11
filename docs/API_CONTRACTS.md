# API contracts

All types live in `@metamate/shared` (`shared/src/`). Import them from there; never redeclare them.

**Status labels:**
- **Confirmed:** implemented or owned by Dev A and matching the database.
- **Proposed:** needs Dev B's agreement before either side builds against it. Change it by agreement in a phase kickoff commit.

## Conventions
- JSON only. Timestamps are ISO-8601 UTC strings (backend converts Drizzle `Date` with `.toISOString()`).
- **Response DTOs** use `T | null` for empty values (every key always present). **Request types** use optional `?` fields (omit what you don't send).
- Enum values are `as const` arrays in `shared`, which the Drizzle `pgEnum`s are built from, so the DB, backend and frontend always agree.
- The frontend never sees Drizzle row types. The backend maps each row to its shared DTO explicitly.

## Response envelope (Confirmed)
```ts
{ success: true,  data: T, message?: string }                     // ApiSuccessResponse<T>
{ success: false, error: { code: ApiErrorCode, message: string } } // ApiErrorResponse
```
| Code | HTTP | When |
|------|------|------|
| `INVALID_JSON` | 400 | Malformed JSON body |
| `BAD_REQUEST` | 4xx | Other unprocessable request |
| `VALIDATION_ERROR` | 400 | Request fails validation. Message: `field: rule` (up to 3, `;`-separated); never echoes values |
| `NOT_FOUND` | 404 | Unknown route or resource |
| `PAYLOAD_TOO_LARGE` | 413 | Body > 1 MB |
| `DATABASE_UNAVAILABLE` | 503 | `/api/ready` when the DB doesn't answer |
| `CREDENTIAL_ENCRYPTION_UNAVAILABLE` | 503 | Test credentials sent but `CREDENTIALS_ENCRYPTION_KEY` isn't configured |
| `CONFLICT` | 409 | Rare registration race that should be retried |
| `SERVICE_UNAVAILABLE` | 503 | A provider is down (future) |
| `INTERNAL_ERROR` | 500 | Anything unexpected (generic message; details only in server logs) |

Backend: `throw new AppError(status, code, message)`; `ErrorCode` is an alias of `ApiErrorCode`. Validate request input with `validate(schema, input)` from `middleware/validateRequest.ts` (zod). There is no separate per-field `details` array; the field name is in the message.

## Endpoints

| Endpoint | Request | Response `data` | Status |
|----------|---------|-----------------|--------|
| `GET /api/health` | (none) | `HealthStatus` (always 200; `database: 'up' \| 'down'`) | Live |
| `GET /api/ready` | (none) | `ReadinessStatus` (200) or 503 `DATABASE_UNAVAILABLE` | Live |
| `POST /api/products` | `CreateProductRequest` | `CreateProductResponse` (201 new, 200 if URL already exists) | Live (admin, local only, see below) |
| `GET /api/products`, `GET /api/products/:id` | (none) | `Product[]`, `Product` | Live (admin, local only) |
| `PATCH /api/products/:id` | `UpdateProductRequest` | `Product` | Live (admin, local only) |
| `POST /api/demo-sessions` | `CreateDemoSessionRequest` | `CreateDemoSessionResponse` (201) | Live (see Demo sessions API) |
| `GET /api/demo-sessions/:id` | (none) | `DemoSession` | Live |
| `POST /api/demo-sessions/:id/join` | `JoinDemoSessionRequest` | `JoinDemoSessionResponse` | Live |
| `POST /api/demo-sessions/:id/start`, `/end` | `{ joinKey }` (changed: was none) | `DemoSession` | Live |
| `GET/POST /api/team-members` | `CreateTeamMemberRequest` | `TeamMember[]`, `TeamMember` | Confirmed |
| `PATCH /api/team-members/:id/availability` | `UpdateTeamMemberAvailabilityRequest` | `TeamMember` | Confirmed |
| `POST /api/demo-sessions/:id/escalate` | `RequestEscalationRequest` | `Escalation` | **Proposed** (Dev B) |
| `POST /api/escalations/:id/accept` | join key (TBD) | `AcceptEscalationResponse` | **Proposed** (Dev B) |
| Product knowledge, learning, analytics | (TBD) | `ProductKnowledge`, `DemoAnalytics` | **Proposed** (Dev B) |

## Products API (Live)

Code: `routes/productRoutes.ts` (validation) → `services/productService.ts` (rules, DTO mapping) → `storage/productStore.ts` (Drizzle).

> **Access control: NOT implemented.** These are admin operations (they store test credentials). Use them for **local development only** and do **not** expose them on Render until admin authentication exists. CORS is not authentication. Use fictional products and test accounts only.

### `POST /api/products`
```jsonc
// request (CreateProductRequest)
{ "name": "Acme CRM", "url": "https://app.acme-demo.example/", "description": "Fictional CRM",
  "allowedDomains": ["auth.acme-demo.example"], "demoInstructions": "Start on the dashboard",
  "testUsername": "demo@acme-demo.example", "testPassword": "<fictional>" }
// 201 new                     | 200 already registered (same normalised URL)
{ "success": true,
  "data": { "product": { /* Product */ "hasTestCredentials": true, "learningStatus": "NOT_STARTED" },
            "reusedExisting": false },
  "message": "Product registered." }
```
- **Duplicates:** if the normalised URL already exists, the **existing** product is returned (`reusedExisting: true`, HTTP 200). Its name, credentials, knowledge and learning state are **not** changed, and any credentials in the request are ignored. Use `PATCH` to change them.
- **Concurrency:** insert uses `ON CONFLICT (normalized_url) DO NOTHING` and re-reads, so simultaneous requests create exactly one row (tested with 6 parallel requests).
- Never triggers learning, browsing or any network request.

### `GET /api/products` · `GET /api/products/:id`
- The list is ordered by `createdAt`, then `id`; it's `[]` when empty.
- `:id` must be a UUID: a malformed one gives 400, an unknown one gives 404.

### `PATCH /api/products/:id`
- Updatable: `name`, `description`, `allowedDomains`, `demoInstructions`, and `testUsername` + `testPassword` (together, replacing both).
- Omitted means unchanged. `demoInstructions: ""` clears it to `null`. An empty body gives 400.
- Rejected with 400 (unknown key): `url` (immutable; a different URL is a different product), `id`, `normalizedUrl`, `learningStatus`, `lastLearnedAt`, `createdAt`, `updatedAt`, `testPasswordEncrypted`, and anything else not listed.
- `updatedAt` is set automatically.

### Validation rules (zod, strict objects)
| Field | Rule |
|-------|------|
| `name` | string, trimmed, 1–200 |
| `url` | ≤ 2048 chars and passes the URL rules below |
| `description` | string, trimmed, ≤ 5000 (default `""`) |
| `allowedDomains` | ≤ 25 hostnames (e.g. `app.example.com`, no scheme or path); lowercased and de-duplicated |
| `demoInstructions` | string, trimmed, ≤ 10000 |
| `testUsername` / `testPassword` | both or neither; username trimmed 1–320; password 1–512 (not trimmed) |

### URL rules (`utils/normalizeUrl.ts`: `parseProductUrl` / `normalizeProductUrl`)
- **Accepted:** `http`/`https` only. The URL is trimmed.
- **Normalised form:** lowercase scheme and host, default port removed, `#fragment` removed, trailing slash removed.
  - Path case and the query string are kept, so different pages are not merged.
  - `http` and `https` versions count as different products.
- **Rejected:**
  - malformed URLs and other protocols;
  - embedded `user:password@`;
  - query parameters that usually carry secrets (`token`, `access_token`, `api_key`, `key`, `password`, `secret`, `session`, `sig`…);
  - more than 2048 characters;
  - obviously internal hosts: `localhost`, `*.local`, `*.internal`, private, loopback and link-local IPs, and the cloud metadata address `169.254.169.254`.
- **This is a syntax filter, NOT SSRF protection.** Dev B's browser layer must enforce destination rules **at connection time**: resolve DNS and block private, loopback, link-local and metadata ranges; re-check after every redirect; guard against DNS rebinding; and stay within `url` + `allowedDomains`.

### Test-credential security
- **Encryption:** AES-256-GCM (`utils/credentialCrypto.ts`) with a fresh 96-bit nonce per encryption and a 128-bit auth tag.
- **Tied to one product:** the associated data is `product:<productId>`, so a ciphertext copied onto another product won't decrypt.
- **Stored format:** `v1:<nonce>:<tag>:<ciphertext>` (base64url). The version prefix allows future formats.
- **Key:** `CREDENTIALS_ENCRYPTION_KEY`, a backend-only, base64 32-byte value. Generate it with the command in `backend/.env.example`. If it's missing, any request carrying credentials gets 503 `CREDENTIAL_ENCRYPTION_UNAVAILABLE`, and nothing is stored in plaintext. Products without credentials still work.
- **Never exposed:** responses expose only `hasTestCredentials`. Passwords, usernames, ciphertext and the key never appear in responses or logs; the request logger records method, path, status and duration only.
- **Shared key:** everyone who reads the same database (Dev A, Dev B, Render) needs the **same** key. Changing the key makes stored passwords unreadable, and they must be re-entered with `PATCH`.

### Integration with Dev B (PROPOSED, not yet agreed)
Dev B's browser login needs the product URL, `allowedDomains` and the decrypted credentials, **inside the backend only**. Proposed: Dev A adds a backend-only `getProductLoginConfig(productId)` in `productService`. It would return `{ url, allowedDomains, testUsername, testPassword }`, decrypted with `createCredentialCipher(...).decrypt(value, productCredentialContext(id))`. It is never exposed over HTTP, and its results must never be logged. Agree on it at the next kickoff. When credentials change via `PATCH`, any browser session already logged in with the old ones should be restarted (Dev B).

## Demo sessions API (Live, Phase 2 Batch 1)
Files: `routes/demoSessionRoutes.ts`, `services/demoSessionService.ts`, `storage/sessionStore.ts`, `storage/prospectStore.ts`, `integrations/livekitClient.ts`, `utils/sessionJoinToken.ts`.

- **Create** (`POST /api/demo-sessions`): validates (strict; `prospect.name` 1–200, valid `email` ≤320, optional `company`/`jobTitle` ≤200), checks the product (404), always creates a **new** prospect row (never matched by email, so nobody can pull up another person's details), inserts the session (`CREATED`, room `mm-<sessionId>`), moves it to `INITIALIZING`, creates the LiveKit room, then `READY`. Room failure → session `FAILED` (safe `failureReason`), 502 `LIVEKIT_ERROR`. DB failure after the room exists → room deleted. Returns the prospect's `joinKey` once. No learning or AI is started.
- **Join** (`POST /:id/join`, body `{ joinKey }`): the **role and identity come only from the signed key**; the body has no role field (unknown keys → 400). AGENT keys are refused over HTTP (403). Terminal session → 409 `SESSION_ENDED`; `CREATED`/`INITIALIZING` → 409 `SESSION_NOT_READY`. Re-creates the room if LiveKit closed it (idempotent). `Cache-Control: no-store`.
- **Start** (`POST /:id/start`, body `{ joinKey }`, PROSPECT or HUMAN): `READY` → `IN_PROGRESS`, sets `startedAt`. Idempotent once in progress. It does not start the AI or the browser.
- **End** (`POST /:id/end`, body `{ joinKey }`, **PROSPECT only**; HUMAN keys get 403, invited experts can only leave): non-terminal → `COMPLETED` + `endedAt`, deletes the LiveKit room (disconnects everyone), runs `onDemoSessionEnded` handlers once. Repeated end → 200 with the ended session (and retries room cleanup).
- **Get** (`GET /:id`): public `DemoSession` (no `calendarEventId`, tokens or keys). Not authenticated yet (local only, like products).
- **Errors:** 400 `VALIDATION_ERROR`, 401 `INVALID_JOIN_KEY` (malformed, tampered, expired, other session or other prospect; never says which), 403 `FORBIDDEN`, 404 `NOT_FOUND`, 409 `INVALID_STATUS_TRANSITION` / `SESSION_ENDED` / `SESSION_NOT_READY`, 502 `LIVEKIT_ERROR`, 503 `LIVEKIT_UNAVAILABLE` (no LiveKit env) / `SESSION_JOIN_UNAVAILABLE` (production without `SESSION_JOIN_SECRET`).

### Join keys (DECISIONS #16)
`mmj1.<base64url payload>.<HMAC-SHA256>`, payload `{ sid, role, sub, name, exp }`, signed with backend-only `SESSION_JOIN_SECRET` (not the credential or LiveKit key). Prospect keys last 4 h; human keys 30 min by default. Verified with `timingSafeEqual`. No DB column, so a key can't be revoked early; ending the session makes it useless (409). Bearer secret: keep it in memory or `sessionStorage`, send it only in JSON bodies, never log it.

### LiveKit tokens and participants
| Role | Identity | Can publish | Token TTL |
|------|----------|-------------|-----------|
| PROSPECT | `prospect-<prospectId>` | microphone, camera | 1 h |
| HUMAN | `human-<teamMemberId>` | microphone, camera | 1 h |
| AGENT | `agent-<sessionId>` (name "MetaMate", kind agent) | microphone, **screen_share**, screen_share_audio | 1 h |

All tokens: one room, `roomJoin`, subscribe + data; never `roomAdmin`/`roomCreate`/`roomList`/`roomRecord`/`hidden`. Participant attributes `{ role, sessionId }` let the room UI tell participants apart. **The product view is the AGENT's `screen_share` track** (frontend: subscribe to `Track.Source.ScreenShare` from the `agent-` participant; Dev B's live-view iframe remains the labelled fallback). Rooms: empty timeout 15 min, departure timeout 2 min, max 8 participants.

### Dev B boundary (backend-only, in `services/demoSessionService.ts`; never over HTTP)
- `createAgentConnection(sessionId)` → `LiveKitConnection` for the AI agent (session must be READY / IN_PROGRESS / ESCALATING).
- `createHumanInvitation(sessionId, teamMemberId, ttlSeconds?)` → `{ inviteUrl, expiresAt, teamMemberName }` for an invited expert (escalation accept / notification flow). `inviteUrl` = `<frontend>/join/<sessionId>#invite=<joinKey>`: the key is only in the `#fragment`; the `/join` page moves it into tab storage and strips it from the URL. Default lifetime 30 min. On join the backend re-checks signature, expiry, session and that the team member still exists. Send the link only to that person. (`issueHumanJoinKey` is the lower-level signer.) Local testing without escalation: `npm run dev:invite -w @metamate/backend -- <sessionId> [teamMemberId]` prints a link.
- **Not yet wired (Dev B):** `POST /api/escalations/:id/accept` is unauthenticated and returns no join credentials; it should call `createHumanInvitation` (or return `AcceptEscalationResponse.join`) once it checks the accepting team member. No `onDemoSessionEnded` handler is registered yet, so ending a demo does not close a Hyperbrowser session.
- `transitionDemoSessionStatus(sessionId, to, extra?)` → state-machine-checked, compare-and-set status change (409 if not allowed).
- `completeDemoSession(sessionId)` / `failDemoSession(sessionId, reason)` → end from the backend, with room cleanup and end handlers.
- `onDemoSessionEnded(handler)` → register cleanup (close the browser, disconnect the agent, generate analytics). Called once per session.
- **Needs Dev B change:** `demoOrchestratorService.startDemo` writes `INITIALIZING` then `IN_PROGRESS` directly via `sessionHooks.setStatus`. Sessions are now already `READY` when created, so `READY → INITIALIZING` breaks the state machine. The prospect's **Start demo** button in the meeting calls `POST /:id/start` (`READY → IN_PROGRESS`), so `startDemo` must **not** write status: trigger it after `/start` succeeds (Batch 3 wiring) and only open the browser + join the room via `createAgentConnection`. Use `failDemoSession` on unrecoverable errors, and `onDemoSessionEnded` for cleanup in place of `endDemo`'s status write.

**Frontend (Phase 2 Batch 2):** `/demo` (request) → `/demo/:id` (room). The join key is kept in `sessionStorage` for that tab only (cleared on end); LiveKit tokens are never stored. The room shows the agent's `screen_share` track in the main stage (`components/meeting/ProductScreen.tsx`) and a truthful waiting state until the agent joins. Status is polled every 5 s until the WebSocket exists.

## DTOs and what they deliberately hide

| DTO | Mirrors table | Backend-only (never sent) | Derived by backend |
|-----|---------------|---------------------------|--------------------|
| `Product` | `products` | `normalizedUrl`, `testUsername`, `testPasswordEncrypted` | `hasTestCredentials` |
| `ProductKnowledge` | `product_knowledge` | (none) | (none) |
| `Prospect` | `prospects` | (none) | (none) |
| `DemoSession` | `demo_sessions` | `calendarEventId` | (none) |
| `TeamMember` / `TeamMemberSummary` | `team_members` | Summary omits `email`, `availabilityStatus` and the timestamps | (none) |
| `ConversationMessage` | `conversation_messages` | (none) | `speakerName`; `timestamp` = `created_at` |
| `Escalation` | `escalations` | (none) | (none) |
| `SessionEvent` | `session_events` | (none) | `timestamp` = `created_at` |
| `DemoAnalytics` | `demo_analytics` | (none) | (none) |

A compile-time check confirmed (during Phase 1.4) that every DTO field matches a DB column or one of the derived fields above, that every column is exposed or listed as hidden, and that enum values are identical.

**Never in any response, event or log:** test-account passwords or usernames, LiveKit API key/secret, Hyperbrowser/AI/calendar keys, OAuth tokens, CDP/WebSocket browser connection URLs, cookies or browser storage state, `DATABASE_URL`, and join keys (except the single `CreateDemoSessionResponse` to the creator).

LiveKit participant tokens appear **only** in `JoinDemoSessionResponse` / `AcceptEscalationResponse`: short-lived and scoped to one room and identity. They never appear in session lists or events.

## Session lifecycle (Confirmed)
```
CREATED -> INITIALIZING -> READY -> IN_PROGRESS <-> ESCALATING
```
- Any non-terminal state can go to `COMPLETED` (ended or cancelled) or `FAILED` (with `failureReason`).
- `COMPLETED` and `FAILED` are terminal.
- Allowed moves are in `SESSION_STATUS_TRANSITIONS`. The backend must check `canTransitionSessionStatus(from, to)` before every status update.
- **Escalation** never ends a session. `ESCALATING` returns to `IN_PROGRESS` when the human joins or nobody is available.
- **Cancellation:** there is no `CANCELLED` value. A cancelled session is `COMPLETED` with `startedAt = null`. Add a real `CANCELLED` value via a kickoff migration only if scheduled demos are built.
- **Scheduled demos:** `type = 'SCHEDULED'` and `scheduledFor` exist in the schema. The request contract supports `INSTANT` only until calendar scheduling is agreed.

## WebSocket events
- **Envelope:** `{ type, sessionId, timestamp, payload }`.
- **Typing:** use `SessionWebSocketEvent`. `switch (event.type)` narrows the payload (see `WebSocketEventPayloads`).
- **Scope:** a client receives events for **one** session only, after authorising with that session's join key. Media never uses this channel.

| Event | Payload | Producer | Consumer | Status |
|-------|---------|----------|----------|--------|
| `session:initializing/ready/started/ended` | `SessionLifecyclePayload` | Dev A | Demo room, dashboard | Confirmed |
| `session:error` | `SessionErrorPayload` | Dev A | Demo room | Confirmed |
| `agent:thinking/speaking/idle` | `AgentStatusPayload` | Dev B | Demo room | Proposed |
| `browser:ready` | `BrowserReadyPayload` (incl. `ScreenShareInfo`) | Dev B | Demo room | Proposed |
| `browser:navigating/action-completed/error` | `Browser*Payload` | Dev B | Demo room | Proposed |
| `conversation:message` | `ConversationMessage` | Dev B (voice and text fallback) | Demo room transcript | Proposed |
| `escalation:requested/accepted/resolved` | `EscalationEventPayload` | Dev B | Demo room | Proposed |
| `escalation:assigned` | `EscalationAssignedPayload` (assignee without email) | Dev B | Demo room | Proposed |
| `human:joined/left` | `HumanParticipantPayload` | **TBD** (Dev B on accept, or Dev A from LiveKit webhooks) | Escalation status, AI pause | Proposed |
| `analytics:generating/ready` | `{}` / `AnalyticsReadyPayload` | Dev B | Analytics page | Proposed (trophy) |

For participant tiles and audio, the room UI uses **LiveKit's own participant events**. `human:joined/left` exist only to link a participant to an escalation and team member.

## Integration boundaries
**Dev A provides:** the session lifecycle and status transitions, session IDs and LiveKit room names, authorised participant join (`JoinDemoSessionResponse`, LiveKit tokens with a `ParticipantRole`), the WebSocket infrastructure (a `publishSessionEvent`-style emitter for Dev B), and the product, prospect and team-member data.

**Dev B provides:** agent status, browser status and safe navigation events, conversation messages, escalation events and assignment results, product knowledge and learning, and analytics.

Internal function signatures between services (e.g. starting the browser on session start) are **not** fixed here. The proposals in `DEVELOPMENT_PLAN.md` are agreed in each phase kickoff.

## Runtime validation
Types aren't checked at runtime. The backend validates request bodies with **zod** (already installed) at the route layer. Schemas stay in the backend; `shared` has no dependencies.

| Phase | Requests to validate |
|-------|----------------------|
| 1.5 | `CreateProductRequest`, `UpdateProductRequest` (http(s) URL via `normalizeProductUrl`, string lengths, domain list) |
| Sessions | `CreateDemoSessionRequest` (UUID productId, prospect name/email), `JoinDemoSessionRequest` |
| Team | `CreateTeamMemberRequest`, `UpdateTeamMemberAvailabilityRequest` (enum values) |
| Dev B | `RequestEscalationRequest`, knowledge requests, and **all** AI-requested browser actions |

## Pending decisions
1. ~~Join-key mechanism~~: **decided**, signed grant (DECISIONS #16), see Demo sessions API.
2. All **Proposed** rows above (Dev B sign-off).
3. **`human:joined/left` producer.**
4. **Escalation accept authorisation:** `escalations.join_key_hash` migration (planned for the Phase 3 kickoff).
5. **Validation error details** in `ApiErrorResponse` (only if forms need per-field errors).

## Staff auth, role scoping and meeting routes (UI revamp, Dev B)
Every route below checks access on the server. Hiding something in the UI is never what protects it.

**Credentials**
- **Staff:** `POST /api/auth/login` `{ email, accessCode }` → `StaffLoginResponse { token, expiresAt, user }`.
  - The token is `mms1.<payload>.<sig>`, valid for 12h and signed with `SESSION_JOIN_SECRET`.
  - Send it as `Authorization: Bearer <token>`.
  - An email in `ADMIN_EMAILS` plus `ADMIN_ACCESS_CODE` signs in as ADMIN. A `team_members` email plus `STAFF_ACCESS_CODE` signs in as SUPPORT.
  - Errors: 401 `INVALID_CREDENTIALS`, 503 `STAFF_LOGIN_UNAVAILABLE`.
- **Link holders** (prospect or invited teammate): the `mmj1` join key, sent in the JSON body (`joinKey`) or as the bearer token on GET routes.

| Endpoint | Who | Notes |
|---|---|---|
| `GET /api/auth/me`, `GET /api/me` | Staff | `MeResponse { user, teamMember }` |
| `PATCH /api/me/availability` | Support | Own record only; the id comes from the token (an extra field gives 400) |
| `GET /api/me/handoffs` | Support | `PendingHandoff[]`: ASSIGNED or ACCEPTED escalations for the caller in live sessions |
| `GET /api/team-members` | Admin, Support | `TeamMember[]` (read-only for Support) |
| `POST /api/team-members`, `PATCH`/`DELETE /api/team-members/:id` | Admin | 409 `EMAIL_IN_USE` |
| `GET /api/clients`, `POST /api/clients` | Admin | `ClientSummary[]` (prospects grouped by email); 409 `CLIENT_EXISTS` |
| `GET /api/demo-sessions` | Admin (all), Support (own) | `DemoListItem[]`. "Own" means standby, assignee, or the assignee of any escalation |
| `POST /api/demo-sessions` | Admin | Instant demo or test call. Now also returns `prospectJoinUrl` |
| `POST /api/demo-sessions/schedule` | Admin | `ScheduleDemoRequest` → `ScheduleDemoResponse`. Invite status is reported as-is: `SENT`, `NOT_CONFIGURED`, `FAILED`, `SKIPPED_TEST_ADDRESS` or `NOT_REQUESTED` |
| `GET /api/demo-sessions/:id` | Join key (own session), staff | The assignee is hidden from key holders |
| `POST /api/demo-sessions/:id/lobby` | Prospect or teammate key; Admin | `DemoLobby` (this session only) |
| `POST /api/demo-sessions/:id/transcript` | Keys; Admin; participating Support | `ConversationMessage[]` |
| `POST /api/demo-sessions/:id/handoff` | Teammate key | `HandoffBundle` (brief) |
| `POST /api/demo-sessions/:id/feedback` | Prospect key | Stored as a `prospect:feedback` session event; nothing is emailed |
| `POST /api/escalations/:id/join-key` | Support or Admin who is the **assignee** | `IssuedJoinKey` (30-minute teammate key) |
| `POST /api/demo-sessions/:id/runtime/message` | Prospect key; Admin | 409 once the demo has ended |
| `POST /api/demo-sessions/:id/runtime/human-message` | Teammate key | The team member comes from the key, never the body |
| `POST .../runtime/start\|end\|transcribe`, `GET .../runtime/view`, `POST /api/products/:id/learn` | Admin | |
| `/api/products/**`, product knowledge | Admin | |
| `GET /api/analytics/overview` | Admin | `AnalyticsOverview`, computed from stored data |
| `GET /api/demo-sessions/:id/report` | Admin; Support who took part | `CallReport`. The timeline is built from an allowlist of event types with labels written on the server; raw event metadata is never returned. Join keys are refused |
| `GET /api/demo-sessions/:id/analytics`, `POST .../analytics/generate` | Admin, participating Support / Admin | |
| `GET /api/demo-sessions/:id/escalations` | Keys for that session; staff | |

**Real-time events (replaces the WebSocket plan)**
- The backend forwards allowlisted session events into the session's own LiveKit room as reliable data messages on topic `metamate.events` (`services/meetingEvents.ts`), with envelope `{ type, sessionId, timestamp, payload }`.
- These events are never forwarded: `browser:ready` (contains the live-view URL), `escalation:notification`, `analytics:*`.
- Session payloads drop `assignedTeamMemberId`. Packets over about 14 KB are skipped.
- Every event is still persisted to `session_events`.
