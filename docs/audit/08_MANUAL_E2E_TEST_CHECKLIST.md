# 08 · Manual end-to-end acceptance checklist

Run this after the UI revamp and deployment.

**Testers:**
- **BA:** prospect role.
- **Dev A:** operator.
- **Dev B:** expert, plus backend logs.

**Data rules:**
- Synthetic prospect data only (for example `qa.prospect@example.com`).
- The product is Swag Labs with its public test account.
- The expert is a team member with a real team inbox.
- Announce before every run that uses Hyperbrowser.

**Columns per test:** Actual result ☐ and Pass/Fail ☐ are to be filled in during the run.

## Preconditions (all runs)
- [ ] Backend restarted within the last 30 min; `GET /api/health` shows `database: up`; `GET /api/tts/status` shows `kokoro.state: ready`.
- [ ] Hyperbrowser has no other active session (nobody learning or testing).
- [ ] Operator key entered on `/team`; demo expert AVAILABLE; their calendar free for the next 30 min.
- [ ] Prospect uses a headset; expert on a second device or browser profile.

## Full regression
| # | Test | Steps | Expected | Evidence | Tester |
|---|---|---|---|---|---|
| 1 | Product creation, encrypted credentials | `/products/new` with URL and test user/password | Product page shows "test credentials configured"; the password never appears in UI or network responses | Screenshot plus response body | A |
| 2 | Product learning | Product page → Learn product (or Learn again) | "Learning in progress…", then "Learned" or "Partially learned" without a refresh | Screenshot | A |
| 3 | Learned knowledge display | Same page | Pages analysed/skipped, summary, learned page titles, last learned time | Screenshot | A |
| 4 | Start a prospect demo | `/demo` → fill → Start demo | Redirect to the meeting; camera and mic prompt | Screenshot | BA |
| 5 | LiveKit joining | Allow media | Own tile visible; "In this call" lists you | Screenshot | BA |
| 6 | Automated login | Start demo | Product screen shows the logged-in inventory; the password is not readable on screen | Screenshot | BA |
| 7 | Live screen share | Watch for 30 s | Screen updates live, not a static image | Short clip | BA |
| 8 | Audible greeting | Listen | MetaMate greets by name within about 20 s of start | Clip with audio | BA |
| 9 | Voice question | Ask "What can I do on this page?" | Transcript shows your words correctly; agent answers by voice | Clip | BA |
| 10 | Contextual answer | Ask about a product item | Answer matches the product, with no invented features | Transcript | BA |
| 11 | Multiple navigation requests | "Open the cart", then "Go back to products" | Screen changes each time; agent says what it opened | Clip | BA |
| 12 | Follow-up question | "And how do I check out?" | Uses context; navigates or explains | Transcript | BA |
| 13 | Question needing a human | "Can we get volume pricing for 200 seats?" | Agent says it is inviting a named expert; banner "Connecting you with …" | Screenshot | BA |
| 14 | Correct expert | Same | Sales role chosen for pricing | Banner name | BA |
| 15 | Availability check | Set the sales expert BUSY beforehand (separate run) | A different or unavailable path is taken | Screenshot | A |
| 16 | Invitation delivery | Expert inbox | Calendar invite "Join live demo now" arrives with a join link | Email screenshot (hide the link) | B |
| 17 | Handoff context | Expert opens the link | Question, reason, briefing (pages shown, recent conversation) | Screenshot | B |
| 18 | Expert joins the same call | Accept and join | Prospect sees "{expert} has joined the call" and the tile; banner turns green | Screenshots, both sides | B/BA |
| 19 | AI stays quiet | Prospect asks something | Agent does not answer while the expert is live | Clip | BA |
| 20 | Human answers | Expert speaks | Prospect hears the expert | Clip | B |
| 21 | Handback | Expert: "Return to MetaMate" (or says "MetaMate, continue") | Banner clears; agent gives a short recap | Clip | B |
| 22 | Resume without reset | Prospect: "Show me the cart" | Agent navigates from the current page; no re-login | Clip | BA |
| 23 | Second escalation | Request a human again | New hand-off works; no duplicate while one is open | Screenshot | BA |
| 24 | Unavailable recovery | Expert ignores the invite for 120 s | Banner: expert unavailable; agent continues the demo | Screenshot | BA |
| 25 | Follow-up booking | Schedule a follow-up → pick a slot → Book | Confirmation shown; calendar event exists | Screenshot | BA |
| 26 | End demo | End demo for everyone → confirm | "This demo has ended" for all participants | Screenshot | BA |
| 27 | Cleanup | Backend logs, Hyperbrowser console | No active browser; room closed | Log line | B |
| 28 | Analytics generation | End screen → View demo insights | "Generating demo insights…" then the report within about 30 s | Screenshot | BA |
| 29 | Report correctness | Compare with what happened | Duration, questions, escalations, unanswered and pages match; AI summary labelled | Screenshot | A |
| 30 | Dashboard history | `/dashboard`, `/analytics/calls` | New session first, status Completed, Analytics link works | Screenshot | A |
| 31 | Another demo | Start a new demo immediately | Starts normally (browser was released) | Screenshot | BA |

## Safe failure-path tests
| # | Test | Expected |
|---|---|---|
| F1 | Open `/analytics/sessions/<random uuid>` without the operator key | "Not found" or a key-required message, not a crash |
| F2 | Open an expired or tampered `/join/<id>#invite=x` | Invalid-invitation message |
| F3 | Reload the meeting tab mid-demo | Rejoins; transcript history reloads without duplicates |
| F4 | Expert closes the tab without handing back | After about 20 s the agent resumes |
| F5 | Learn again while learning | Second click disabled, or "already running" (409) |
| F6 | End the demo during the expert hand-off | Both leave cleanly; report generated |

## Judged demo (short version, about 6 min)
1. Product page: show learned knowledge (pre-learned; **do not run learning live**).
2. Start the demo as the prospect, then the greeting and logged-in product on screen.
3. Two voice requests with navigation (cart, sort by name).
4. Pricing question, then the expert invite arrives, the expert joins, and MetaMate is quiet.
5. The expert answers, then "MetaMate, continue", then MetaMate resumes on the same page.
6. End, demo insights report, analytics overview.

Avoid the word "price" in navigation requests (known false positive L4).
