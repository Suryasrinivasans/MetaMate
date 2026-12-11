# Jury Q&A preparation

Short answers first; evidence in brackets. If you don't know, say so; don't improvise numbers.

## Business

**Who is the customer and who pays?**
B2B software companies with a sales or pre-sales team that runs product demos. The buyer is likely sales leadership. *We have not validated pricing or willingness to pay.* `[TEAM CONFIRMATION REQUIRED if you have customer conversations]`

**How much time or money does this save?**
We haven't measured it with customers, so we won't quote a figure. What we can show is the mechanism: repeat walkthroughs are automated, and humans join only when a question needs judgement, already briefed.

**Why would a prospect accept an AI demo?**
It's immediate, it shows the real product, and a human is one click away. The agent introduces itself as an AI. [`backend/src/prompts/`; DEVELOPMENT_PLAN Phase 2]

**Does this replace sales engineers?**
No. It removes the repetitive part and routes judgement calls (pricing, discounts, commitments) to the right person, in the same call, with context.

**How is this different from a chatbot or a recorded demo?**
It drives the live product in response to the prospect's own questions, on a video call, and hands over to a human without ending the conversation.

## Innovation

**What's new here?**
Three things together: (1) the agent is a LiveKit participant publishing the cloud browser as a real video track; (2) learning a product from just its URL; (3) a live expert hand-off with a briefing, AI quiet mode and hand-back from the same page. [`livekitScreenPublisher.ts`, `productLearningService.ts`, `handoffCoordinator.ts`]

**Does it learn from expert answers?**
Not yet. It's our top roadmap item (E5). Today it learns from the product's pages and from manually added knowledge. [audit 01 F4.11]

## Architecture & technical

**Walk us through the architecture.**
React frontend; Node/Express backend; PostgreSQL. LiveKit carries video and voice. Playwright drives a Hyperbrowser cloud Chrome over CDP. Groq handles speech-to-text and planning, Gemini handles learning and analytics, Kokoro (local) handles voice, and Google Calendar handles availability and invites. [DECISIONS #15, INTEGRATIONS.md]

**How does the AI control the browser safely?**
Only whitelisted actions (navigate, inspect, click, fill, scroll, go back, screenshot). No arbitrary JavaScript. Domain allow-list enforced at the network level. Webpage text is treated as untrusted, and the prompt tells the agent to ignore instructions on pages. [`browserAutomationService.ts`, `browserPolicy.test.ts`]

**How fast is it?**
Product on screen ~18 s after start; replies with navigation 9–16 s (typed turns); expert assigned <3 s; report ~6 s after end. **Not real-time**; voice synthesis runs at about 1–1.5× real time on CPU. [audit 04]

**Why local TTS?**
No quota or cloud key in the main path, and it works offline after a 92 MB download. The cost is latency and the backend having to run on the demo machine. [INTEGRATIONS.md → TTS design]

## AI accuracy

**What if the AI makes things up?**
It is grounded in learned and manual knowledge. Prompts forbid inventing pricing or features, and guards push pricing and commitment questions to a human. Known weakness: "sort by price" once triggered a pricing escalation; analytics summaries can misattribute details, so they're labelled AI-generated and shown beside recorded facts. [audit 01 F2.7, F4.6; L4, L12]

**How do you measure accuracy?**
We don't have an accuracy benchmark. We have unit tests for the guards and triggers, plus live journey runs. [`conversationGuards.test.ts`, `escalationTriggers.test.ts`]

## Human escalation

**How is the right expert chosen?**
Question category → required role → team members who are AVAILABLE and free in Google Calendar (when readable). [`teamAvailabilityService.ts`, INTEGRATIONS.md]

**What if nobody answers?**
After 120 s the escalation is marked UNAVAILABLE. MetaMate tells the prospect honestly, records the unanswered question, and offers to book a follow-up in the calendar. [DECISIONS #23; F3.15–F3.16]

**How does the expert get in securely?**
Through an HMAC-signed link bound to that expert and that session, valid for 30 minutes, sent as a calendar invite. Trade-off: the calendar owner can see the link. [DECISIONS #16, #18; audit 04 S7]

## Security

**Where are credentials?**
Test passwords are encrypted with AES-256-GCM, bound to the product, and never returned to the frontend. Secrets live only in the backend `.env`, which is untracked. [DECISIONS #11; audit 04]

**Any known gaps?**
Yes. Runtime and learning routes were secured after the audit (`d206a4a`). Product create/edit routes still lack the operator key, there is no rate limiting, and there are no user accounts, only an operator key. That is why we run the backend locally and don't call it production-ready. [audit 04 S3–S6]

**What data goes to AI providers?**
Transcripts and page content go to Groq and Gemini; credentials are redacted first. [audit 04]

## Scalability, cost & production readiness

**Can it scale?**
Not as built: single process, call state in memory, and the Hyperbrowser free plan allows one browser at a time. To scale: persistent hand-off state, a browser pool or paid plan, hosted TTS or GPU workers, and rate limits. [L1, L10, L16]

**What does it cost to run?**
We used free or trial tiers and local TTS. We haven't measured per-demo cost. `[TEAM CONFIRMATION REQUIRED]`

**Is it production-ready?**
No. It's a working prototype. Before production it needs full auth, rate limiting, persistent state, hosted deployment, monitoring, frontend tests and broader product support. [audit 00 Go/No-go; 05]

**Does it work on any product?**
It's proven on Swag Labs (a public test store). It needs a login form Playwright can fill, and learning reads at most 5 pages. [L3]

**Which languages?**
English only today. [F2.5]

## AI disclosure

**Did you use AI to build this?**
`[TEAM CONFIRMATION REQUIRED]` The repository includes `AGENTS.md` (instructions for AI coding assistants), which suggests AI-assisted development. Confirm and state it plainly. Runtime AI components are listed in `docs/AI_DISCLOSURE.md`.
