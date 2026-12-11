# 04 · Security and performance report

No secret values were printed or copied. `backend/.env` and `frontend/.env` are **not tracked** (`git log --all` shows no history for them); only the `.env.example` files are tracked, and they hold names only.

## Confirmed findings
| ID | Severity | Finding | Evidence | Fix (owner, effort) |
|---|---|---|---|---|
| S1 | **CRITICAL** (before any exposure) | `/api/demo-sessions/:id/runtime/{start,message,human-message,transcribe,view,end}` have no authorization. With a session id (which appears in URLs and analytics links), anyone can inject prospect turns, impersonate an expert (`human-message` takes any `teamMemberId`), end demos, burn STT quota, or read the Hyperbrowser **live-view URL** (fallback mode), which gives control of the logged-in product browser. | `routes/demoRuntimeRoutes.ts:49-90`; mounted bare at `app.ts:51` | B: require the PROSPECT join key (message, transcribe, end, view), HUMAN key (human-message), or the operator key. Keep the CLI and tests on direct service calls. 20–30 min |
| S2 | **CRITICAL** (before any exposure) | `POST /api/products/:id/learn` is unauthenticated (quota spend, browser slot denial of service). | `demoRuntimeRoutes.ts:37` | B: `requireOperator`; frontend sends the operator key (`productApi.startLearning`). 5 min plus A 5 min |
| S3 | **HIGH** | Products API (`POST`, `PATCH /api/products/:id`) and `POST /api/products/:id/knowledge` are unauthenticated. An attacker can change a product URL or test credentials, or insert knowledge the agent will repeat to prospects (knowledge poisoning). Documented as "admin, local only". | `productRoutes.ts:67-91`, `productKnowledgeRoutes.ts:42` | A/B: `requireOperator` on writes. 10 min |
| S4 | **HIGH** (deployment config) | `OPERATOR_API_KEY` is unset; operator routes are open in development mode. A tunnelled backend running with `NODE_ENV=development` exposes team admin, invitation links, the session list and analytics. | `requireOperator`; local `.env` has no key name | Ops: set the key, use `NODE_ENV=production` when exposed. 2 min |
| S5 | MEDIUM | `GET /api/demo-sessions/:id` is unauthenticated (session DTO only, no keys). | `demoSessionRoutes.ts:81` | Accept (UUID), disclose |
| S6 | MEDIUM | No rate limiting anywhere; `POST /api/demo-sessions` creates LiveKit rooms for anyone. | no `rate-limit` in src | Defer; do not publish the backend URL widely |
| S7 | MEDIUM | Expert invite link is visible to the demo calendar's owner (documented trade-off); the key is valid 30 min with no revocation. | INTEGRATIONS.md; DECISIONS #16 | Accept |
| S8 | MEDIUM (potential) | Prompt injection from crawled pages into stored knowledge and conversation. Credentials are redacted before storing; navigation is allow-listed at the network level; the planner is limited to whitelisted actions (no code execution). | `productLearningService`, `browserAutomationService.ts:120-190` | Disclose; demo only on trusted test products |
| S9 | LOW (potential) | The login page may be visible on the shared screen while the agent types; the password field is masked by the product. | Not verified visually | Verify in rehearsal |
| S10 | LOW | Product URL validation blocks localhost, `.local`, `.internal` and private hosts at registration. DNS rebinding is not handled, but browsing happens in Hyperbrowser's cloud, not the backend network, so SSRF reach is limited. | `normalizeUrl.ts:36` | Accept |
| S11 | LOW | Unused `OPENAI_API_KEY` sits in local `backend/.env`. | name only | Remove locally |
| S12 | LOW | LiveKit grants let participants publish data; the agent identity cannot be claimed (role comes from the signed key). | `livekitClient.ts:24-40` | Accept |

**Verified secure (code and live evidence):**
- Join keys are HMAC-signed, the role comes only from the payload, expiry is enforced, and the subject is bound (unit tests and J2).
- Handoff context is restricted to the assigned expert (J2: the prospect never saw the briefing).
- The WebSocket authenticates with the join key inside the first message (not the URL), one socket per session (P3).
- Analytics requires the operator key or the session's own join key (Phase 4).
- Test passwords use AES-256-GCM bound to the product id and never appear in DTOs.
- The operator key is not in the frontend bundle (it is entered at runtime into sessionStorage). The bundle was grepped for secret variable names: none found.

Data sent to AI providers: transcripts and page content go to Groq and Gemini; credentials are redacted. Disclose this in the README.

## Performance

Measured values come from J2 and server logs, not estimates.

| Metric | Value | Source |
|---|---|---|
| Kokoro warm init (server boot) | 2.6–4.1 s | Backend log, two boots today |
| Start Demo → IN_PROGRESS | <1 s | J2 |
| Start → product screen visible in the prospect UI | about 18 s (includes Hyperbrowser create, login, screencast) | J2 timestamps 7 s → 25 s |
| Typed turn → reply, navigation to cart | about 9 s | J2 step 7 |
| Typed turn → reply, sort plus navigation | about 16 s | J2 step 8 |
| Typed turn → reply after handback | about 12 s | J2 step 15 |
| Talk to a human → expert assigned | <3 s | J2 |
| Expert clicks join → ACCEPTED | about 3 s | J2 |
| Handback click → RESOLVED | about 2 s | J2 |
| End → analytics report visible | about 6 s | J2 |
| Forced learning (2 pages, 11 items) | about 30 s | J2 |

**Historical figures (Dev B benchmark, not re-measured):**
- Kokoro synthesis 2.3–5.4 s per sentence (about 1–1.5× real time).
- RSS 267 MB after init, about 370 MB after synthesis.
- Cold first-time download plus init: 126 s.

**NOT MEASURED:**
- STT latency on real speech.
- Time to first greeting audio.
- Playback queue delay.
- Screen FPS and resolution.
- CPU contention between Kokoro and frame encoding.
- Backend total memory during a call.

These need the rehearsal or a profiler.

**Low-risk improvements:**
- Keep replies short (already about 40 words).
- Keep the prewarmed greeting.
- Avoid learning during or just before a demo (it shares the browser slot).
- Restart the backend 5 minutes before judging so the Kokoro model is warm and no stale state remains.
