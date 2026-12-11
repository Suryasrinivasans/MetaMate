# Slide 5 – Live Application Demo

**Slot:** 8:00 min (largest block) · **Judging focus:** Prototype functionality and demonstration (30%), UX (10%)

## Slide title
**Live: MetaMate runs a real demo**

## Key message
Watch MetaMate learn a product, run the demo, call in a human and hand back, all on a real product in a real call.

## On-slide content
(Show this slide for only a few seconds, then switch to the app.)

> **Live demo** · Product: Swag Labs (public test store)
> 1 Learn → 2 Call → 3 Logged-in screen share → 4 Navigate → 5 Ask → 6 Hard question → 7 Expert joins → 8 Report

## Roles
- **Presenter (prospect):** laptop with a headset, demo machine running the backend.
- **Expert:** a teammate on a second device whose team member record has a **real inbox** `[TEAM CONFIRMATION REQUIRED: who]`.
- **Operator/backup:** watches backend logs and holds the backup video.

## Step-by-step script

### Step 1 — Product URL and learning (≈1:00)
- **Presenter action:** Open `/products/:id` for Swag Labs (already learned). Point at the learning panel. Optionally show `/products/new` with the URL field filled in, without submitting.
- **Audience sees:** pages analysed, item count, summary, learned page titles, "Suggested demo flow", last-learned time.
- **Dialogue:** "We gave MetaMate one thing: the product URL and a test login. It browsed the product on its own, read-only, and wrote down what each page does. If we enter the same URL again, it reuses this knowledge instead of crawling again."
- **Expected behaviour:** status "Learned" (or "Partially learned"); 11 items from the last forced re-learn.
- **Prerequisites:** product learned **before** judging; operator key entered on `/team`.
- **Failure points:** learning live takes ~30 s and uses the **only** Hyperbrowser slot (L1).
- **Fallback:** **do not run learning live.** If asked, describe it, or play the learning clip from the backup video.

### Step 2 — Start the live video call (≈0:45)
- **Presenter action:** `/demo` → choose Swag Labs → enter synthetic name/email → Start demo → allow camera and mic.
- **Audience sees:** meeting room, own camera tile, "In this call" list showing MetaMate.
- **Dialogue:** "I'm now a prospect asking for a demo. No booking, no waiting. MetaMate joins the call as a participant."
- **Expected:** room joined; status goes to in progress in under a second.
- **Prerequisites:** LiveKit credentials valid; browser media permissions; backend restarted within the last 30 min.
- **Failure points:** blocked camera/mic permissions; LiveKit outage.
- **Fallback:** continue without camera (the mic matters most); if LiveKit is down, switch to the backup video.

### Step 3 — Secure login and live screen share (≈0:45)
- **Presenter action:** Wait while MetaMate starts the browser.
- **Audience sees:** within ~18 s, the Swag Labs inventory **already logged in**, shown as a live video track; greeting audio.
- **Dialogue:** "MetaMate opened a real Chrome browser in the cloud and logged in with a test account. The password is stored encrypted and never reaches my browser. What you see is a live video stream, not a screenshot."
- **Expected:** native screen track (not the fallback label); greeting by name.
- **Prerequisites:** no other Hyperbrowser session active; Kokoro ready (`/api/tts/status`).
- **Failure points:** Hyperbrowser slot busy or down (L1, L2); login form briefly visible (masked password, S9); greeting silent if TTS fails.
- **Fallback:** if the screen shows "Live browser view (fallback)", say so plainly and carry on. If audio fails, the reply text still appears in the transcript (`agent:audio-failed`).

### Step 4 — MetaMate navigates the product (≈1:00)
- **Presenter action (voice):** "Open the cart." Then: "Go back to the products and sort them by name."
- **Audience sees:** screen changes each time; transcript shows the question and reply.
- **Dialogue (while it works):** "It's planning the clicks now. It's limited to safe actions: navigate, click, fill, scroll and go back, and only on allowed domains."
- **Expected:** reply and navigation in about 9–16 s per turn.
- **Prerequisites:** headset; quiet room.
- **Failure points:** **do not say "price"** here: "sort by price" was misread as a pricing question (L4). Background noise can produce junk turns (L6). It is not instant.
- **Fallback:** repeat more slowly; narrate the wait. Typed questions go through the runtime API only; there is **no text box in the meeting UI** (F2.15).

### Step 5 — Contextual product question (≈0:45)
- **Presenter action:** "What can I do on this page?" or "How do I check out?"
- **Audience sees:** an answer grounded in the learned knowledge and the current page; possibly navigation.
- **Dialogue:** "It answers from what it learned, and it won't invent features. If something doesn't exist, it says so."
- **Expected:** relevant answer, no invented features.
- **Failure points:** wrong intent classification (F2.7).
- **Fallback:** rephrase once; then move on.

### Step 6 — Question that needs human judgement (≈0:30)
- **Presenter action:** "Can we get volume pricing for 200 seats?" (or press **Talk to a human**).
- **Audience sees:** MetaMate says it is inviting a named teammate; banner "Connecting you with …".
- **Dialogue:** "This is a commercial decision. MetaMate is designed not to guess at prices or commitments."
- **Expected:** Sales role selected; expert assigned in under 3 s.
- **Prerequisites:** sales expert AVAILABLE; their calendar free.
- **Failure points:** expert marked busy → unavailable path.
- **Fallback:** the button gives the same flow deterministically.

### Step 7 — Expert assignment and human hand-off (≈1:30)
- **Expert action:** opens the calendar invite "Join live demo now" → join page shows the briefing → accept.
- **Audience sees:** expert tile appears; banner turns green; MetaMate goes quiet. Expert answers. Expert clicks **Return to MetaMate** (or says "MetaMate, continue"). MetaMate recaps and continues from the same page. Then the presenter asks "Show me the cart" to prove it resumed.
- **Dialogue:** "Priya got a calendar invite with a personal link that works only for her and only for this call. She joined the same call and saw a briefing of what I'd asked. MetaMate stepped back. Now she hands back, and MetaMate picks up exactly where we were."
- **Expected:** accepted ~3 s after join; hand-back ~2 s.
- **Prerequisites:** real inbox for the expert; `SESSION_JOIN_SECRET` set; expert on a second device.
- **Failure points:** calendar email delayed; seed experts use example.com and are skipped (L9); voice hand-back not verified with a real mic.
- **Fallback:** open the link from the `/team` operator console, or `npm run dev:invite -w @metamate/backend -- <sessionId> <memberId>` on the operator machine; use the button rather than the voice phrase.

### Step 8 — End the call and show analytics (≈1:00)
- **Presenter action:** End demo for everyone → confirm → View demo insights → then `/analytics` overview.
- **Audience sees:** "Generating demo insights…", then the report: duration, questions, pages shown, escalations, unanswered questions, AI summary (labelled).
- **Dialogue:** "When the call ends, the cloud browser is shut down and a report is created. The numbers come from what was recorded; the summary is AI-written and labelled as such."
- **Expected:** report in about 6 s (≤30 s).
- **Failure points:** AI summary may get a detail wrong (L12); Gemini rate limit → "AI summary unavailable", but recorded metrics still show.
- **Fallback:** show a report from an earlier session in `/analytics/calls`.

## What is simulated, partial or unavailable
| Item | Status |
|---|---|
| Product learning in the judged demo | Real feature, **pre-run** (not live) to protect the browser slot |
| Voice with a real microphone | Implemented; **not verified at audit time**. `[TEAM CONFIRMATION REQUIRED: rehearsal result]` |
| Text box in the meeting | **Not implemented** (API only) |
| "Confusion points" | Partial: shown as unanswered questions and escalation topics |
| Learning from expert answers | **Not implemented**; do not claim |
| Hosted deployment | Not done at last commit; demo runs locally |

## Pre-demo readiness checklist
- [ ] Backend restarted ≤30 min before; `GET /api/health` → database up; `GET /api/tts/status` → Kokoro ready
- [ ] Nobody else using Hyperbrowser (no learning, no tests); 0 active sessions
- [ ] Swag Labs already learned; product page open in a tab
- [ ] Operator key entered on `/team`; sales expert AVAILABLE with a **real inbox**; calendar free for 30 min
- [ ] Expert's second device signed in to that inbox; `/team` open as fallback
- [ ] Headset on; quiet room; browser mic/camera allowed
- [ ] Script avoids "price" until Step 6
- [ ] Groq/Gemini/LiveKit/Hyperbrowser quotas checked in their consoles
- [ ] Backup video ready on two devices `[TEAM CONFIRMATION REQUIRED: recorded?]`
- [ ] A previous session's report available in `/analytics/calls`

## Speaker notes
- Narrate during waits; turns take seconds, so explain what MetaMate is doing.
- Keep the expert moment unhurried; it's the differentiator.
- If something fails, name it plainly, switch to the fallback, and keep going. Jurors trust honesty more than a perfect run.

## Suggested visual layout
- Title slide with the 8-step strip as numbered chips; then the screen switches to the app.
- Optional: a small corner overlay with the current step number, kept updated by the operator.

## Supporting evidence
- Judged-demo sequence and full regression: `docs/audit/08_MANUAL_E2E_TEST_CHECKLIST.md`
- Timings: `docs/audit/04_SECURITY_AND_PERFORMANCE_REPORT.md`
- Limitations L1, L2, L4, L6, L9, L12: `docs/audit/05_LIMITATIONS_AND_ENHANCEMENT_ROADMAP.md`
- Invite fallback, notification statuses: `docs/INTEGRATIONS.md` → Expert escalation and notification
- Routes: `frontend/src/App.tsx`; pages under `frontend/src/pages/`
