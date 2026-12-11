# 05 · Limitations and enhancement roadmap

## Limitations register
| # | Limitation | Feature | Why | Judged demo? | Production? | Workaround | Fix effort | Recommendation |
|---|---|---|---|---|---|---|---|---|
| L1 | One Hyperbrowser session at a time, no global lock | Demo, learning | Free plan | **Yes** if anyone else uses it | Yes | Team rule: nobody runs learning or tests during judging | 20 min (guard) | Fix the guard if time allows; otherwise enforce the rule |
| L2 | No local browser fallback | Demo | Scope | Yes (provider outage) | Yes | Backup video | >60 min | Disclose, defer |
| L3 | Supported products: login forms Playwright can fill; ≤5 learned pages | Learning, login | Scope | No (Swag Labs proven) | Yes | Demo on Swag Labs only | n/a | Disclose |
| L4 | Intent false positives ("sort by price" → pricing escalation) | Conversation | Keyword-sensitive guard | **Yes** | Yes | Script the demo wording; avoid "price" outside the pricing moment | 20 min (B) | Fix if cheap, otherwise script around it |
| L5 | Voice latency about 9–16 s per turn with navigation (typed); CPU TTS about 1–1.5× real time | Voice | Local CPU Kokoro, multi-step planner | Yes (perceived slowness) | Yes | Short replies, prewarm; narrate while the agent works | n/a | Disclose; don't claim real-time |
| L6 | Real-mic path unverified today; noise becomes junk turns ("so") | Voice | Energy VAD | Yes | Yes | Headset, quiet room, push-to-talk discipline | none | **Rehearse** |
| L7 | Interruptions (barge-in) only drop queued sentences | Voice | Design | Minor | Yes | Wait for the agent to finish | n/a | Disclose |
| L8 | Expert speech is transcribed only if captured by the voice pipeline | Transcript, analytics | Design | Minor | n/a | none | n/a | Do not claim full expert transcription |
| L9 | Calendar invite is the only expert channel; seed experts use example.com | Escalation | No email/Slack provider | **Yes** | Yes | Give the demo expert a real team inbox; `dev:invite` fallback | 5 min (data) | **Fix now** (BA) |
| L10 | Handoff and agent state are in memory | Reliability | Prototype | Yes if the backend restarts | Yes | `recoverStaleSessions`; don't restart mid-call | >60 min | Disclose |
| L11 | "Confusion points" not a dedicated metric | Analytics trophy | Not recorded | Jury may ask | n/a | Unanswered questions and escalation topics | 20 min (E1) | Enhance or disclose |
| L12 | AI summary can misattribute details (J2) | Analytics | LLM | Minor | Yes | Recorded metrics shown separately | n/a | Disclose "AI-generated" |
| L13 | No learning from expert answers / semantic retrieval | Proposed extras | Not built | Only if claimed | n/a | none | >60 min | **Do not claim**; defer |
| L14 | Unauthenticated runtime, learn and product write routes | Security | Built for local dev | Only if exposed | **Yes** | Keep the backend local | 30–45 min | **Fix before any exposure** |
| L15 | Kokoro hosting unproven; model cache in `node_modules` | Deploy | Local design | If hosted | Yes | Local backend plus tunnel | n/a | Decide hosting model |
| L16 | No rate limiting, single process, no horizontal scale | Scalability | Prototype | No | Yes | none | n/a | Disclose |
| L17 | Groq/Gemini/LiveKit/Hyperbrowser quotas not monitored | Reliability | No dashboarding | Possible | Yes | Check provider consoles before judging | 10 min (manual) | BA checklist |
| L18 | No frontend tests | Quality | Time | Regression risk during the UI revamp | Yes | Manual checklist (08) | n/a | Accept |

## A. Must fix before deployment (not scored)
1. **S1, S2:** auth on `runtime/*` and `/learn` (B, 30 min, with A 5 min for the frontend key header).
2. **S3:** operator key on product, credential and knowledge writes (A for `productRoutes`, B for knowledge; 10 min).
3. **S4:** set `OPERATOR_API_KEY`, `NODE_ENV=production`, `SESSION_JOIN_SECRET` and `FRONTEND_URL` on the exposed backend (A, 5 min).
4. `frontend/vercel.json` SPA rewrite, plus `VITE_*` variables on Vercel (A, 10 min).
5. Complete `backend/.env.example` with every variable name, values blank (A, 10 min).

## B. Must fix before the live demonstration
1. Real-mic rehearsal; confirm the greeting and answers are audible (BA + A, 15 min).
2. Demo expert with a real inbox and AVAILABLE status; calendar free in the demo slot (BA, 5 min).
3. Script the demo questions around the L4 false positive (BA, 10 min). Optionally have Dev B fix it (E2).
4. Restart the backend and confirm `GET /api/tts/status` shows ready; no other Hyperbrowser user (A, 5 min).
5. Decide `recoverStaleSessions --apply` for `2f244379` (needs approval; it is harmless to leave).

## Enhancement scoring

Value = 0.30·F + 0.25·B + 0.20·I + 0.15·T + 0.10·UX. Priority = Value ÷ (hours × risk). These are subjective planning estimates.

| ID | Enhancement | Gap addressed | Reuses | Scope | Effort (incl. test) | Risk | F | B | I | T | UX | Value | Priority | Owner | Parallel? |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| E1 | "Where the prospect needed help" panel on the session report | L11 confusion points | `DemoAnalytics.unansweredQuestions`, escalation topics, questions | Presentational panel from recorded fields; no new metric | 20 min | Low 1.0 | 1 | 4 | 2 | 5 | 3 | 2.75 | **8.3** | A | Yes (UI revamp file) |
| E2 | Pricing-guard false positive ("sort by price") | L4 | `escalationTriggers.ts`, tests | Require pricing intent (cost, plan, discount) and not sort/filter verbs; add unit tests | 20 min | Med 1.5 | 3 | 2 | 0 | 4 | 1 | 2.10 | **4.2** | B | Yes |
| E3 | In-meeting text question box (mic fallback) | L6 | `runtime/message` (with S1 auth via prospect key) | Small input in `MeetingView` controls | 25 min | Low 1.0 | 2 | 2 | 1 | 5 | 3 | 2.35 | **5.6** | A (+B auth) | After S1 |
| E4 | Hyperbrowser slot guard (refuse learning while a demo holds the browser, with a clear message) | L1 | `activeBrowserCount()` | 409 `BROWSER_BUSY` in `startLearning` | 20 min | Med 1.5 | 3 | 1 | 0 | 4 | 2 | 1.95 | **3.9** | B | Yes |
| E5 | Learn from approved expert answers | L13 | conversation and knowledge stores | Expert approves the answer → manual knowledge row | 90 min | High 2.0 | 2 | 4 | 5 | 2 | 2 | 3.10 | 1.0 | B | No |
| E6 | Local browser fallback | L2 | playwright-core | Launch local Chromium when Hyperbrowser fails | 90+ min | High 2.0 | 2 | 1 | 0 | 3 | 0 | 1.30 | 0.4 | B | No |

**Groups:**
- **C. Quick wins (<15 min):** none beyond the A/B fixes; those are the quick wins.
- **D. 15–30 min:** E1, E3, E2, E4 (in priority order).
- **E. 30–60 min:** none recommended.
- **F. >60 min:** E5, E6.
- **G. Defer until after the hackathon:**
  - E5, E6.
  - Rate limiting.
  - Horizontal scaling and persistent handoff state.
  - Semantic retrieval.
  - Multi-language support.
  - Hosted Kokoro.

**Explicitly not recommended (already working, do not rebuild):** live captions (the transcript panel exists), agent status badge, escalation banner and expert briefing, analytics pages, product learning reuse.
