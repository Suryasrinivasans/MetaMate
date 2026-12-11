# UI revamp: what's built, what's deferred, what's unverified

Design source: `designs/MetaMate prototype V.1.0.html` plus `designs/MetaMate-Design-System.md`. The V1.1 prototype was not in the repo when this was built. If it appears, diff its CSS and screens against V1.0. The prototype's simulated logic, mock data and role switcher were **not** copied. Every state shown in the app comes from the backend or LiveKit.

## Built

| Area | Screens | Roles (enforced by the API) |
|---|---|---|
| Sign-in | `/login` (email + access code) | Admin, Support |
| Admin | Products (tiles, new-product modal), product detail (learning, knowledge, demos, test call, settings), People (team + clients), Calendar (week view + schedule modal with copyable links and real invite status) | Admin |
| Analytics | Overview, Calls (filters), Call detail | Admin (all); Support (only calls they took part in) |
| Support | My demos (own status, live handoff alert polled every 4s, upcoming and past), Team (read-only), Call detail | Support |
| Prospect | `/join/:id#invite=…` → lobby → live call → close screen (rating, comment and recap address stored as a session event) | Prospect join key |
| Teammate in the call | Brief before joining, pinned brief, "Hand back to MetaMate" | Teammate join key (from the invite link or issued in-app) |

The live call has:
- the product screen (LiveKit screen share)
- captions, the transcript, and typed questions
- suggestion chips from learned knowledge
- hold-to-talk (button or Space)
- a hand-raise button
- escalation steps driven by real events
- "nobody is free" and "resuming" banners
- a "leave" or "end for everyone" choice
- reconnect and disconnect handling

Events reach the browser as LiveKit data messages on topic `metamate.events`. The transcript and escalations are re-fetched on every (re)connect, and escalations are also polled while a handoff is in flight.

## Deferred (disabled or labelled in the UI)

| Feature | What the UI shows |
|---|---|
| Handoff **Snooze / Decline** | Disabled buttons, "Coming soon" |
| Follow-up slot booking on the close screen | "Coming soon; the team will reach out" |
| Recap **email delivery** | The address is stored for the team; the screen says emails aren't sent automatically |
| Product **logo upload**, product delete | "Logo upload is coming soon"; no delete |
| Assigning teammates to products | Note in the teammate modal |
| Client **edit / delete** | Note under the clients table |
| Calendar **Day / Month** views | Disabled segments |
| Teammate's own calendar tab | Note on the Support dashboard |
| Full-screen call mode, intro splash | Not built |
| Admin "view as teammate" | Not built on purpose (it would be impersonation) |
| Live learning progress steps | Indeterminate "Learning…" plus real counts when done (no fake timer) |
| Multi-tenant isolation | There is no tenant model. Access is scoped by role and by session only |

## Known limitations
- Staff sign-in uses shared access codes (`ADMIN_ACCESS_CODE`, `STAFF_ACCESS_CODE`). The token is an HMAC bearer token kept in `localStorage` for 12 hours, and it can't be revoked before it expires. Fine for the hackathon; production needs real identity.
- A prospect link is a bearer secret. It is shown once to the Admin who scheduled the demo. If it's lost, schedule again.
- The calendar week grid clamps demos outside 08:00–19:00 into the first or last row (the real time is still shown).
- "Live" counts include sessions that were never ended. Stale sessions stay live until someone ends them.
- The overview gauge counts a demo as "needed a person" only after a teammate actually joined (escalation ACCEPTED or RESOLVED).

## Verification status
| Check | How | Result |
|---|---|---|
| Backend unit tests | `npm test -w @metamate/backend` | 154/154 pass |
| Typecheck and build | `tsc` for the backend; `tsc -b` and `vite build` for the frontend | Clean |
| Authorization | Scripted HTTP checks against the local backend: no credentials, cross-session keys, expired and tampered keys, forged handback, Support on Admin routes, Support on others' calls | 56/56 pass, plus 24 directory and 7 analytics checks |
| Screens | Headless Chrome screenshots at 1440×900; lobby and staff pages at 390px | Reviewed |
| **Live call with real providers** (agent speaking, screen share, escalation → teammate joins → handback → end → report) | Needs one coordinated run (single Hyperbrowser session) | **Not yet executed.** The meeting UI is verified by typecheck and code review only |
