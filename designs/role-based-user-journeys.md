# MetaMate — Role-Based User Journeys (Admin / Support / Client)

Derived from analysis of the working prototype (`MetaMate_prototype_V1.1.html`) plus the three access rules given:
- **Admin** — full access.
- **Support** — Team section only, plus the prospect-call join screen.
- **Client** — prospect screen only, no nav, arrives via an emailed link.

**Tested, not just read:** the journeys below were verified by actually running the prototype headlessly (Playwright) end-to-end — joined a demo, asked a pricing question, watched it escalate, accepted the handoff as the teammate, handed back, left the call, and completed the Close screen — rather than only inferring behavior from the source. Two real issues turned up; see §5, flagged first because they matter most.

**Standing gap:** the prototype today has no auth/role gating at all. Its top nav (`Admin · Prospect · Teammate · Analytics`) renders unconditionally in *every* state — it's a free demo-switcher so a solo presenter can jump between "views" on stage. None of the three rules below are enforced in code yet. Treat this doc as the target behavior once role-based routing is added, not a description of what the file currently does.

---

## 5. Verification findings — please resolve these

### 5a. Critical: "See analytics" button leaks the Admin-only report to the Client flow
After a demo ends and the client books a follow-up on the Close screen, the final "Thank you" state shows two buttons: **See analytics** and **Back to start**. "See analytics" is a one-click `set({view:'analytics'})` — it drops whoever clicks it (i.e., the client, in the real flow) straight into the cross-call Analytics/Overview screen that's supposed to be admin-only. This is almost certainly a leftover presenter convenience (so whoever's demoing solo on stage can show the analytics report right after a call) and needs to be removed or hidden for the Client role. "Back to start" is fine — it just resets to the Lobby.

### 5b. Critical (bigger than 5a): there's no per-session or per-tenant data scoping anywhere
I checked specifically for any mechanism that would let "give this link to a client" actually restrict *what data* they see — a URL param, a route, `localStorage`/`sessionStorage`, anything. There is none. The entire app is one `useState(SEED)` tree held in the browser tab; the global nav bar is rendered the same way regardless of view. Practically, that means: **if the real build ever ships this exact bundle to a client** (e.g. literally emailing this HTML or an equivalent single build), the client isn't just one click away from screens they shouldn't see — clicking Admin shows every product, every client's name/company/email, and the full schedule; clicking Teammate shows every pending handoff for every other client's live call, including full transcripts; clicking Analytics shows every company's call history. That's a cross-tenant data leak, not just a stray nav item. For the real build this needs to be solved server-side — role + tenant scoping on the API/data layer, with the client's build only ever receiving *their own* schedule record — not solved by hiding buttons in the frontend.

### 5c. Doubt to settle with the team: is "read-only" for Support's Team view really read-only?
Right now, in both Admin → People → Team and in Support's own "Teammate" header, the availability **status toggle ("Change status" / clicking a status pill) works on anyone's row**, not just your own — there's no "self vs. others" distinction in the code. For Support's Team view to be genuinely read-only per the stated rule, does that mean:
- Support can't change *anyone's* status from the Team list (fully read-only), and can only change **their own** status from their personal Teammate header (which already exists as a separate control), or
- Support shouldn't be able to change status at all, anywhere?

Worth a quick decision so the dev team doesn't just copy today's any-row-clickable behavior.

### 5d. Confirmed correct (no action needed)
- Handoff brief (what's covered / trigger / what the client cares about / transcript) is visible **the moment the pending banner appears**, not only after clicking Join — so Support sees the brief before deciding to join, snooze, or decline.
- The Close screen's follow-up slot, "Email for the recap" field, and 5-star rating are all real and present (they just don't show as plain text in a quick scrape, since they're an input and icon buttons) — the Client journey's description of Close was accurate.
- "MetaMate, continue" correctly hands back and returns Support's screen to their idle Upcoming/Past list; the client sees a one-line recap and the demo resumes without repeating anything.

---

## 0. Screen inventory → role mapping

| Area (component) | What it contains | Admin | Support | Client |
|---|---|---|---|---|
| Global nav switcher | Admin / Prospect / Teammate / Analytics tabs | ✅ all four | ❌ hidden — lands straight in their one screen | ❌ hidden — lands straight in their one screen |
| **Admin → Products** (`ProjectsList`, `ProjectDetail`, `NewProjectModal`) | Add product by URL, "MetaMate is learning…" progress, per-product team/client counts, test-call button | ✅ | ❌ | ❌ |
| **Admin → People** (`People`, `PeopleCard`, `AddExpertModal`, `AddClientModal`, `EditPersonModal`) — **"Team" tab** | Support-team directory: name, role, topics, products assigned, availability status | ✅ (view + add/edit/remove) | ✅ **view-only** (see §5c — status-toggle scope needs a decision) | ❌ |
| **Admin → People — "Clients" tab** | Client directory: name, company, email, demo history | ✅ | ❌ | ❌ |
| **Admin → Calendar** (`CalendarView`, `ScheduleModal`) | Book a demo: pick client, pick/auto-assign support person, pick day/slot → generates the schedule + invite | ✅ | ❌ | ❌ |
| **Prospect** (`Lobby` → `Live` → `Close`) | Join demo lobby, live call with MetaMate, escalation cue, teammate-present view, resume cue, wrap-up | ✅ (as a preview/test-call, via the "test" action on a product tile) | ❌ | ✅ **this is their entire app** |
| **Teammate** (`Teammate`, pending-handoff banner, `Escalating`, handoff brief panel, live call view, `TeammateUpcoming`/`TeammatePast`/`CallDetail`) | "MetaMate needs you" notification → Join call → handoff brief (what's covered / trigger / what client cares about / transcript) → live call → say "MetaMate, continue" to hand back → their own upcoming/past demos | ✅ (can view as any expert) | ✅ **this is the "prospect joining screen"** — their whole operational job | ❌ |
| **Analytics** (`Overview`, Calls list, `CallDetail`) | Cross-product KPIs, per-call demo report (what was asked, where they stalled, when/why escalated) | ✅ | ❌ | ❌ — **currently reachable via the "See analytics" leak in §5a; must be blocked** |

So in plain terms: **Support's two permitted surfaces are (1) a Team roster inside People, read-only except possibly their own status, and (2) today's full "Teammate" screen** (the notification → join → handoff-brief → live call → handback flow, plus their own upcoming/past demo list). Everything under Products, the Clients sub-tab, Calendar, and Analytics is admin-only.

---

## 1. Admin journey

**Who:** the person setting MetaMate up — not jury/prospect-facing.

1. **Add a product** (`Admin → Products → New product`)
   - Enter product name + URL, optional logo/cover.
   - Click "Create product" → watches MetaMate's 5-step learning sequence (*opening the product in a secure cloud browser → signing in → mapping navigation → learning features → building the knowledge base*).
   - Lands on the new product's detail page with a nudge: *"Add your team and clients next."*
2. **Build the team** (`Admin → People → Team` or from inside a product)
   - `Add teammate` → `AddExpertModal`: name, role, category/topics, availability, calendar-connect or manual-availability toggle.
   - Repeat per specialist (sales, BA, account manager, product, ops).
3. **Add clients** (`Admin → People → Clients`)
   - `Add client` → `AddClientModal`: name, company, email → **"Add and send invite"** (this is the mechanism that later becomes the client's emailed join link).
4. **Schedule a demo** (`Admin → Calendar`)
   - `ScheduleModal`: pick the client, pick a support person (or leave "auto" — MetaMate assigns by topic/category), pick day + time slot.
   - System generates the unique schedule record the client's link will resolve to.
5. **Verify it works** — run a **test call** from the product tile (routes admin straight into the `Prospect` lobby for that product's next booked slot) before trusting it live.
6. **Monitor after calls** (`Analytics`)
   - `Overview`: cross-product KPIs (demo count, avg. duration, % human-assisted, follow-ups).
   - `Calls`: open any `CallDetail` — per-call summary, what was asked, where the prospect stalled, who was pulled in and why, timeline, outcome/follow-up.
7. Can also open `Teammate` as "viewing as [any expert]" to check on handoff load, and `People → Team` to rebalance availability/status.

**Admin touches every screen in the inventory above.**

---

## 2. Support journey

**Who:** the sales/BA/account-manager/product/ops specialist MetaMate escalates to mid-call. Lands directly in their restricted view — no Admin nav, no Clients list, no Calendar, no Analytics.

1. **Idle state** — opens their restricted app and sees "Hi [name]" + their role + current availability `Status` (available/busy/offline), with a `Change status` toggle for themself. Below that: their own **Upcoming / Past / Calendar** tabs for demos they're attached to (not the global calendar — just theirs).
2. **Check the Team roster** (their one extra permission) — can open the **Team** list: everyone on the support bench, their topics, which products they cover, and live availability status. Intended to be read-only — see §5c for the open question on whether today's any-row status toggle should be locked down to "self only" or removed entirely from this view.
3. **Gets pulled in** — a banner appears immediately with the handoff brief already attached: *"MetaMate needs you — [client] asked about [topic]"* plus **what's been covered, the exact trigger question, what the client cares about, and the transcript so far** — all visible before deciding. Options: **Join call**, **Snooze**, **Decline**.
   - Decline/snooze → MetaMate tries the next available person in that category automatically (support never sees that fallback logic, just stops being asked).
4. **Join call** → the handoff brief stays pinned alongside the live call view.
5. **Live on the call** — MetaMate briefs them aloud, then goes visibly silent (status reads "MetaMate silent" — present, not gone). Support answers the client directly; the client never has to repeat themselves.
6. **Hands back** — says *"MetaMate, continue"* (typed command field in the prototype stands in for voice) → MetaMate gives a one-line recap and resumes the live demo. Support's screen returns to their idle Upcoming/Past list — confirmed by test, this transition works cleanly.
7. **Afterwards** — can open their own **Past** demos to see outcome, or drill into a call they were part of via `CallDetail` for that one call (not the full cross-team Analytics view).

**Support never sees:** Products/onboarding, the Clients directory, Calendar/scheduling, or cross-team Analytics/Overview.

---

## 3. Client journey

**Who:** the prospect. Never sees any nav, never logs in, never sees Admin/Support/Analytics in any form (once §5a and §5b are fixed).

1. **Receives an email/link** (sent when Admin adds them as a client and/or schedules their demo). The link is pre-scoped to their specific `scheduleId` — it is not a generic app URL.
2. **Clicks the link → lands in the Lobby**, already personalized:
   - Scheduled date/time, product name, a short "MetaMate will walk you through the product live and answer your questions" line, and who's on standby.
   - Their own face/name card + the standby support person's card.
   - One button: **Join demo** (shows "starting soon" / countdown if early). Caption: *"No download or sign-in needed."*
3. **Live call starts** — MetaMate's avatar, shared product screen, live caption/transcript strip. The client can engage three ways, confirmed in the running prototype: a free-text question box, a **"Hold to talk"** push-to-talk control, or one of the pre-offered suggestion chips (e.g. *"What do the plans cost?", "Is SSO supported?", "Can it integrate with our ERP?", "Show me the reports", "Talk to a human"*). MetaMate navigates the real product based on what's actually asked, not a fixed script.
4. **If escalation triggers** (pricing/negotiation, deep technical question, explicit "Talk to a human" ask, low confidence, frustration signal):
   - Sees the **escalation cue**: a visible "Bringing in [name], [role]…" sequence (checking calendars → confirming free → preparing brief → notifying) — confirmed, takes a few seconds on screen.
   - Support joins; both MetaMate and the teammate are visible — product screen stays up, nothing blacks out.
5. **Resumes** — after the teammate hands back, MetaMate gives a one-line recap ("[Name] covered pricing — I'll email the details") before continuing the walkthrough. Client never repeats a question.
6. **Demo ends → Close screen** (reached via the "Leave" control) — wrap-up: pick a follow-up slot, confirm/edit the email for the recap, optional 5-star rating, "Book and finish." On the final "Thank you" state: **"Back to start" is correct for Client; "See analytics" must not be — see §5a.**

**Client touches exactly three screens:** Lobby → Live (with escalation/teammate-present/resume as in-call states, not separate destinations) → Close. Nothing else should be reachable — no back-door to Admin, Support, or Analytics, once §5a/§5b are addressed.

---

## 4. Open items for the dev team

1. **No role/auth layer exists yet** (see §5b — this is the big one). Need: a route guard keyed off who's logged in (or, for Client, off the signed schedule link) that picks one of three top-level renders instead of today's free nav switcher, backed by real per-tenant data scoping on the server, not just a frontend toggle.
2. **Remove the "See analytics" shortcut from the Close screen for Client** (§5a) — trivial fix, but easy to miss since it only appears after the "done" state.
3. **Decide the status-toggle scope for Support's Team view** (§5c).
4. **Support's "Team section" is view-only** in this spec — confirm whether Support should ever see the Clients tab (they don't today, per the stated rule) or self-serve adding a teammate.
5. **Client's link needs to be schedule-scoped**, not account-scoped — the prototype's `ScheduleModal` already generates a per-schedule record (`sc.id` + a code), which is the natural hook for this.
6. **Support's own Analytics drill-down** — today `CallDetail` is reachable for Support only via their own Past-demos list, scoped to calls they were part of. Confirm that's intended rather than full Analytics.
