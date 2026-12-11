# Slide 6 – Bottlenecks & Challenges

**Slot:** 1:30 min · **Judging focus:** Technical approach and feasibility (15%)

## Slide title
**What was hard, and what we learned**

## Key message
The hardest problems were real-time media, AI that has to act in a real product, and two developers merging live systems; we solved most of them and are open about the rest.

## On-slide content

| Challenge | Resolution | Learning |
|---|---|---|
| **Showing the product live** in the call | Captured the cloud browser and published it as a real video track; kept a live-view link as a labelled fallback | Build the fallback first, then the better path |
| **Giving the AI a voice** | Moved to local Kokoro voice (no cloud voice key), with sentence-by-sentence playback | Fewer paid services made it more reliable, but slower |
| **Two escalation designs collided** at merge | One engine owns hand-off state; the other side owns the API and UI | One owner per concern |
| **AI misreading intent** ("sort by price" → pricing) | Scripted around it; fix identified | Keyword guards need intent context |
| **One cloud browser slot** | Team rule: no learning or tests during a demo | Free tiers shape the architecture |
| **Securing a prototype** | Signed join links, encrypted passwords, runtime routes now need a key | Audit before you expose anything |

## Speaker notes (Challenge → Resolution → Learning)

1. **Live product screen in the call.**
   *Challenge:* LiveKit expects video tracks; a cloud browser gives screenshots. *Why hard:* we had to turn a Chrome screencast into continuous video frames on the server. *Resolution:* CDP screencast → JPEG decode → LiveKit video source, published by the agent as a real participant; Hyperbrowser live-view kept as a clearly labelled fallback. *Status:* working, verified live; frame rate not measured. *Learning:* plan the fallback early, then improve.

2. **The agent's voice.**
   *Challenge:* the planned cloud voice was replaced, and a cloud fallback (Gemini TTS) returns rate-limit errors on the free tier. *Why hard:* the voice model must run inside the backend, on CPU, inside a live call. *Resolution:* local Kokoro model with sentence pipelining, short replies, cooldowns on failing providers, and an honest "audio failed" event instead of silent success. *Status:* working, but ~1–1.5× real time; npm installs could break the model cache, so a setup script repairs it. *Learning:* local models remove quota risk but add latency and setup fragility.

3. **Merging human escalation.**
   *Challenge:* both developers built escalation logic in parallel. *Why hard:* two engines would double-send events, race on timers and deadlock the join. *Resolution:* DECISIONS #23: one in-memory hand-off coordinator owns presence, timeouts and hand-back; the HTTP, WebSocket and UI layer sits on top. *Status:* resolved, verified live (J2 steps 10–15). *Trade-off:* hand-off state is lost if the backend restarts. *Learning:* agree ownership of each concern before building, not at merge time.

4. **AI accuracy in a real product.**
   *Challenge:* the planner must choose real clicks. *Evidence:* in run J1 "sort products by price" triggered a pricing escalation; "log in and show inventory" failed while already on that page. *Resolution:* verified page changes, ≤5 steps per request, scripted demo wording; guard fix (E2) designed. *Status:* partially resolved. *Learning:* test with the exact words people will say.

5. **Free-tier limits.**
   *Challenge:* Hyperbrowser allows one browser session. *Why hard:* learning, demos and tests all need it, and there is no global lock. *Resolution:* operating rule plus a proposed 409 "browser busy" guard (E4). *Status:* open. *Learning:* account for provider limits in the design.

6. **Security under time pressure.**
   *Challenge:* the audit found unauthenticated runtime and learning routes. *Resolution:* commit `d206a4a` added `runtimeAuth` (join key or operator key per action) with tests. Product write routes still need the operator key. *Status:* partially resolved. *Learning:* a short read-only audit before deployment found the issues that mattered most.

7. **Testing in 24 hours.**
   162 backend unit tests, live provider suites and a 19-step automated UI journey; **no frontend tests**, and the real-mic path was not verified at audit time.

## Suggested visual layout
- Six cards in a 3×2 grid. Each card has three stacked bands: red "Challenge", green "Resolution", blue "Learning".
- Small status chip on each card: ✅ Resolved / 🟡 Partial / 🔴 Open.

## Supporting evidence
- Screen share: `services/livekitScreenPublisher.ts`, `screenShareService.ts`; `docs/INTEGRATIONS.md` → Screen share
- Voice: `docs/INTEGRATIONS.md` → TTS design (benchmark, npm install warning); `docs/DECISIONS.md` #15, #24; commits `3ada835`, `078f63b`
- Escalation merge: `docs/DECISIONS.md` #19, #20, #22 (superseded) and #23; commits `632c761`, `74b42f8`, `185530c`
- AI accuracy: `docs/audit/01_IMPLEMENTATION_INVENTORY.md` F2.7, F2.8; `05_…` L4
- Browser slot: `05_…` L1, E4
- Security: `docs/audit/04_SECURITY_AND_PERFORMANCE_REPORT.md` S1–S4; `backend/src/services/runtimeAuth.ts`; `test/unit/runtimeAuth.test.ts`, `runtimeRoutesHttp.test.ts`
- Testing: `docs/audit/03_TEST_AND_REGRESSION_REPORT.md`
