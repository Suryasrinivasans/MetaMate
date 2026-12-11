# UI: what's built, what's deferred, what's unverified

**Visual source of truth:** the UI/UX team's delivery in `designs/metamate-ui/` (left untouched). Its pages are copied into `frontend/src/{common,meeting,admin,support,errors,request}`.

Thin containers in `frontend/src/routes/` fetch real data with the existing services and map it to the delivered prop types. Only two delivered files were edited, both to keep the copy truthful:
- `meeting/CloseScreenPage.tsx`: the thank-you line.
- `meeting/ProspectLobbyPage.tsx`: the copy shown when no standby specialist is assigned.

The delivered `*.mock.ts` files and the `dev/` gallery are **not** used at runtime; no route imports a mock. The prototype's role switcher was not copied. Every state comes from the backend or LiveKit.

## Built

| Route | Delivered page | Data source |
|---|---|---|
| `/login` | Rebuilt from delivered `Logo`, `Orb`, `Input`, `Button` (no delivered login page) | `loginStaff`, safe `next` redirect |
| `/admin/products` | `ProductsPage`, `NewProductModal` | `createProduct` → `learnProduct`, real status polled every 3s |
| `/admin/products/:id` | `ProductDetailPage`, plus a settings modal (delivered `Modal`/`Input`) opened from the pencil | product, knowledge, demos; `updateProduct`, re-learn, test call, schedule |
| `/admin/people` | `PeoplePage`, `MemberModal`, `ClientModal` | directory API (team CRUD, add client) |
| `/admin/calendar` | `CalendarPage` (week / day / month), `ScheduleModal` | `listDemos`; `scheduleDemo` with the real invite status and a copyable prospect link |
| `/admin/analytics`, `/calls`, `/calls/:id` | `AnalyticsOverviewPage`, `CallsPage`, `CallDetailPage` | analytics API |
| `/support`, `/support/team`, `/support/calls/:id` | `SupportShell`, `SupportDashboardPage`, `SupportTeamPage`, `CallDetailPage` | own profile and availability, handoffs polled every 4s, demos, read-only roster |
| `/demo/:id` (prospect) | `ProspectLobbyPage` → `LiveMeetingPage` → `CloseScreenPage` | lobby API, LiveKit, `useMeetingEvents`, feedback and follow-up APIs |
| `/demo/:id` (teammate) | `HandoffBrief` (pending) → `LiveMeetingPage` + `HandoffBrief` (joined) + "Hand back to MetaMate" | same room; no new room, no agent restart |
| `*` | `NotFoundPage` | Home is based on role |

The meeting maps live state onto the delivered props, with no timers:
- `useConnectionState` → connection.
- Speaking participants → AI state (silent, thinking, speaking, listening).
- The screen-share `VideoTrack` → `screenVideo`.
- Escalation events → requested, assigned, joined, unavailable, handed back.
- `useAudioPlayback` → the audio-blocked banner.

Hold-to-talk briefly unmutes the microphone. The camera and microphone toggles control the real LiveKit tracks.

## Deferred (no backend; the UI says so rather than pretending)

| Feature | Behaviour |
|---|---|
| Self-serve **request page** (`request/RequestDemoPage`) | Copied in, **not routed**. The product page's "request link" says it is not available yet. |
| Handoff **Snooze / Decline** | Toast: not available yet. Accept works. |
| "**Email me**" when no specialist is free | Honest note: there is no email provider, and the question is already stored on the escalation. "Continue with AI" dismisses the banner. In-call "Book follow-up" points to the close screen, where booking is real (calendar-backed follow-up API). |
| Calendar **cancel demo**, "**open as client**" | Toast: not available yet (the prospect link is a one-time secret). |
| Call detail **mark done** | Toast: not stored yet. |
| People **product filter** and product assignment | "All products" only; there is no teammate-to-product model. |
| Client **edit / remove** | Add only. |
| **Learning steps** in the new-product modal | Step 0 while learning, then done or failed. There is no per-step progress from the backend, so no fake progress is shown. |
| Agent use of the prospect's **camera** | The camera publishes to the room, but the agent ignores video. |
| Product **logo upload**, product delete | Not built. |
| Admin "view as teammate" | Not built, on purpose (it would be impersonation). |
| Multi-tenant isolation | There is no tenant model. Access is scoped by role and by session only. |

## Known limitations
- **Staff sign-in:**
  - It uses shared access codes (`ADMIN_ACCESS_CODE`, `STAFF_ACCESS_CODE`).
  - The token is an HMAC bearer token kept in `localStorage` for 12 hours, and it can't be revoked before it expires.
  - Fine for the hackathon; production needs real identity.
- **Prospect links:** a prospect link is a bearer secret. It is shown once to the Admin who scheduled the demo. If it's lost, schedule again.
- **Mobile:**
  - The delivered admin and support shells have no mobile design.
  - At 390px the top navigation scrolls horizontally, as delivered.
  - Prospect-facing pages follow the delivered mobile screenshots.
- **Stale sessions:** "Live" counts include sessions that were never ended. Stale sessions stay live until someone ends them.
- **Unset tile colours:** tile colours are saved per browser (`localStorage`). Products without a saved colour get a stable colour derived from their id.

## Verification status
| Check | How | Result |
|---|---|---|
| Backend unit tests | `npm test -w @metamate/backend` | 180/180 pass |
| Typecheck and build | root `npm run typecheck`; `vite build` | Clean (only a chunk-size warning) |
| No mock data at runtime | `grep "\.mock" frontend/src/routes frontend/src/pages` | No matches |
| Authorization | Scripted HTTP checks against the local backend: no credentials, cross-session keys, expired and tampered keys, forged handback, Support on Admin routes, Support on others' calls | Security 56/56, directory 23/23, merge 11/11, analytics checks found no leaks |
| Screens | Headless Chrome at 1440×900 and 390×844, compared with `designs/metamate-ui/screenshots/` | Lobby, products, product detail, new product, people, calendar, analytics, support, login and 404 reviewed. A Support user who opens an Admin URL is redirected to `/support`. |
| **Live call with real providers** (agent speaking, screen share, escalation → teammate joins → handback → end → close screen → report) | Needs one coordinated run (single Hyperbrowser session) | **Not yet executed.** The meeting UI is verified by typecheck and code review only. |
