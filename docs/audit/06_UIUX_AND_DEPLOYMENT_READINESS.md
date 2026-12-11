# 06 · UI/UX and deployment readiness

## Frontend page inventory (routes from `frontend/src/App.tsx`)
| Route | File | Purpose | APIs | Loading / error / empty | Data accuracy | Revamp risk | Effort for designer HTML | Jury visibility |
|---|---|---|---|---|---|---|---|---|
| `/` | `pages/LandingPage.tsx` | Entry | none | n/a | n/a | Low (presentational) | 30 min | High (first screen) |
| `/demo` | `pages/DemoRequestPage.tsx` | Prospect demo request | products list, `POST /demo-sessions` | Yes / yes / no products | OK | Low; keep field ids and submit handler | 30 min | **High** |
| `/demo/:id` | `pages/DemoRoomPage.tsx` + `components/meeting/*` | Meeting: screen, tiles, banner, transcript, controls | join, start, end, escalations, WS, LiveKit, messages | Yes / yes (`MeetingView` media warning) / transcript empty state | Verified live (J2) | **HIGH**: LiveKit context, `useMeetingState`, join key, WS, end confirm | 60–90 min (style only) | **Highest** |
| `/join/:id` | `pages/HumanJoinPage.tsx` | Expert accepts and joins | invitation, accept, join | Yes / yes | Verified live | Medium: reads `#invite=` hash | 30 min | High (expert moment) |
| `/dashboard` | `pages/DashboardPage.tsx` | Products, recent sessions | products, `GET /demo-sessions` | Yes / yes plus operator hint / yes | OK | Low | 30 min | Medium |
| `/products/new` | `pages/ProductSetupPage.tsx` | Register product and credentials | `POST /products` | Yes / field errors | OK | Low; keep validation mapping | 30 min | Medium |
| `/products/:id` | `pages/ProductDetailsPage.tsx` + `ProductLearningPanel.tsx` | Details, edit, learning | product, `/learn`, status, knowledge | Yes / yes / not learned | Verified live | Medium: polling logic lives in the panel | 30 min | **High** (trophy 1) |
| `/team` | `pages/TeamMembersPage.tsx` | Experts, availability, invitations, operator key | team, invitations | Yes / yes | Verified (P3) | Low | 30 min | Medium |
| `/analytics` | `pages/AnalyticsOverviewPage.tsx` | Overview (already built to `designs/image.png`) | `/analytics/overview` | Yes / yes plus key hint / partial | Recorded facts only | Low | 15 min (already designed) | **High** (trophy 2) |
| `/analytics/calls` | `pages/AnalyticsCallsPage.tsx` | Session table plus filters | overview | Yes / yes / yes | OK | Low | 20 min | Medium |
| `/analytics/sessions/:id` | `pages/SessionAnalyticsPage.tsx` | Per-demo report | session, analytics | Generating / timeout / errors / no conversation | Verified live | Low; keep polling and the join-key state | 20 min | **High** |
| `*` | `pages/NotFoundPage.tsx` | 404 | none | n/a | n/a | Low | 5 min | Low |

**Accessibility (spot checks):**
- Status badges have `aria-label`.
- Meeting sections are labelled.
- The transcript uses a `section` with a heading.
- Charts have `aria-label` and title tooltips.
- Gap: the meeting is dark-only, while the app shell is light. Contrast was fixed for transcript labels.
- Not audited: keyboard focus order in the meeting, and mobile layouts. Layouts are responsive grids, but the meeting was only tested at 1440 px.

### Safest way to integrate designer HTML
1. Port only markup and classes into the **existing** components. Keep every hook, handler, `useEffect`, `LiveKitRoom`/`RoomContext`, `useMeetingState`, `apiClient` call and route.
2. Revamp in jury order: DemoRoom (style wrappers only) → DemoRequest → ProductDetails/Learning → SessionAnalytics → Landing.
3. Never rename routes, props passed to `MeetingView`, form field names, or the `state={{ joinKey }}` navigation.
4. After each page, run `npm run typecheck`, then the 08 smoke tests for that page.
5. Do it on branch `ui-revamp` from the tagged checkpoint; merge page by page.

**Presentational versus logic-affecting:**
- Purely presentational: colours, layout, typography, cards, icons, empty-state copy.
- Logic-affecting (avoid):
  - the meeting control bar (start, end, leave, talk to a human);
  - the escalation banner state machine;
  - the join flow;
  - learning polling;
  - analytics polling.

## Deployment readiness
| App | Build | Start | Root | Runtime | Env names | System deps | DB | External | Persistent / ephemeral | Health | Blockers |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Frontend (Vercel) | `npm run build -w @metamate/shared && npm run build -w @metamate/frontend` (repo root, workspaces) | static | repo root, output `frontend/dist` | Node ≥20 build | `VITE_API_BASE_URL`, `VITE_LIVEKIT_URL` (`VITE_WS_URL` optional, derived from the API base) | none | none | Backend, LiveKit | Stateless | none | **No `vercel.json` rewrite → deep links 404 (invite links)** |
| Backend (Render or local + tunnel) | `npm ci && npm run build` | `npm run start -w @metamate/backend` | repo root | Node ≥20; `onnxruntime-node` linux-x64 binary (present in the package) | `NODE_ENV`, `PORT`, `FRONTEND_URL`, `DATABASE_URL`, `CREDENTIALS_ENCRYPTION_KEY`, `SESSION_JOIN_SECRET`, `OPERATOR_API_KEY`, `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `HYPERBROWSER_API_KEY`, `GROQ_API_KEY`, `GROQ_CHAT_MODEL`, `GROQ_STT_MODEL`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FALLBACK_MODEL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`, `GOOGLE_REDIRECT_URI`, `GOOGLE_CALENDAR_ID`, `TTS_PROVIDER`, `TTS_FALLBACK_PROVIDER`, `KOKORO_*` | Kokoro model (92 MB) download at first boot | Neon via `DATABASE_URL`; `db:migrate:prod` | All providers | **Ephemeral:** model cache, browser and handoff state. **Persistent:** DB only | `GET /api/health`, `/api/ready` | S1–S4; Kokoro memory and cold start; in-memory state is lost on spin-down |

### Kokoro on Render (assessment, not verified)
- Kokoro's 92 MB model is a fraction of the process footprint. Measured locally: about 370 MB RSS after synthesis for Kokoro plus Node. On top of that come `@livekit/rtc-node` (native WebRTC), JPEG decode and I420 conversion for every screencast frame, the Playwright client and Express.
- A 512 MB instance is very likely insufficient. Plan limits, CPU share and spin-down behaviour are **unverified**; check current Render documentation and the account.
- CPU-only synthesis at about 1–1.5× real time on a 12-core laptop will be slower on a shared vCPU.
- The model cache lives in `node_modules`, so it is redownloaded on every deploy or cold start (126 s cold measured locally).
- **Fallback if Kokoro fails:** Gemini TTS (`TTS_FALLBACK_PROVIDER=gemini`; free tier returns 429 under load), then text-only with `agent:audio-failed`. The demo would be silent or rate-limited.
- **Recommendation:** run the backend on the demo laptop and expose it through a tunnel. This is the design already documented in INTEGRATIONS.md. Deploy only the frontend to Vercel.

### Other deployment checks
- **CORS:** `FRONTEND_URL` is a comma list. **The first entry is also the invite-link origin** (`demoSessionService.ts:417`), so put the Vercel URL first.
- **WebSocket:** derived from `VITE_API_BASE_URL` (`websocketClient.ts:55`). An HTTPS API gives `wss://`, so the tunnel must support WebSocket upgrades (cloudflared and ngrok do).
- **Google OAuth:** a refresh token is used at runtime, so no callback route is needed. Expert links in calendar invites use the `FRONTEND_URL` origin.
- **localhost defaults:** only as fallbacks (`apiClient.ts:3`, `websocketClient.ts:55`, `environment.ts:46`, `devCreateSession.ts` (dev CLI)). Setting the variables removes them.
- **Migrations:** `npm run db:migrate:prod` against Neon. Run it once; never edit a pushed migration.

## Minimal runbook (recommended topology: Vercel frontend + local backend behind a tunnel)
1. Tag the checkpoint (see 07).
2. Fix S1–S4 and add `frontend/vercel.json`:
   ```json
   { "rewrites": [{ "source": "/(.*)", "destination": "/index.html" }] }
   ```
3. Start the tunnel to `localhost:4000` and note the HTTPS URL.
4. Set the backend `.env`:
   - `FRONTEND_URL=<vercel url>,http://localhost:5173`
   - `OPERATOR_API_KEY`, `SESSION_JOIN_SECRET`, `NODE_ENV=production`
   - Then restart and check `/api/health` and `/api/tts/status` (ready).
5. In Vercel, set:
   - Root: repo.
   - Install: `npm ci`.
   - Build: `npm run build -w @metamate/shared && npm run build -w @metamate/frontend`.
   - Output: `frontend/dist`.
   - Variables: `VITE_API_BASE_URL=<tunnel>/api`, `VITE_LIVEKIT_URL`.
6. Hosted smoke test: 08 tests 4–8, then the full journey.
7. **Rollback:** redeploy the previous Vercel deployment (one click). Backend: `git checkout <tag>` and restart. The local frontend (`npm run dev`) stays available as the final fallback, as does the backup video.
