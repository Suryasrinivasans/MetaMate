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
| `POST /api/demo-sessions` | `CreateDemoSessionRequest` | `CreateDemoSessionResponse` | Confirmed (join-key mechanism pending) |
| `GET /api/demo-sessions/:id` | (none) | `DemoSession` | Confirmed |
| `POST /api/demo-sessions/:id/join` | `JoinDemoSessionRequest` | `JoinDemoSessionResponse` | Confirmed |
| `POST /api/demo-sessions/:id/start`, `/end` | (none) | `DemoSession` | Confirmed |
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
1. **Join-key mechanism** (Dev A, session phase): a signed token (needs a `SESSION_SIGNING_SECRET` env var) or a hashed column (needs a migration).
2. All **Proposed** rows above (Dev B sign-off).
3. **`human:joined/left` producer.**
4. **Escalation accept authorisation:** `escalations.join_key_hash` migration (planned for the Phase 3 kickoff).
5. **Validation error details** in `ApiErrorResponse` (only if forms need per-field errors).
