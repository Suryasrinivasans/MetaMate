# Slide 3 – Development Timeline: 6 Phases

**Slot:** 1:30 min · **Judging focus:** Technical approach and feasibility (15%)

## Slide title
**From empty repo to working prototype in six phases**

## Key message
Two developers built in parallel phase by phase, merging and testing together at every checkpoint, so each new capability was added on top of a working one.

## On-slide content

**Compact horizontal timeline** (times are commit timestamps, IST, 10–11 Dec)

| 0 · Foundation | 1 · Demo room + live browser | 2 · Conversational AI | 3 · Human escalation | 4 · Trophy features | 5 · Deploy + rehearse |
|---|---|---|---|---|---|
| Monorepo, DB schema | LiveKit call, cloud browser, auto-login, native screen share | Voice in/out, answers, navigation | Expert routing, same-call join, hand-back | Learn from URL, post-demo analytics | Security fixes, hosting, rehearsal |
| ✅ 23:58 | ✅ by 02:51 | ✅ by 05:31 | ✅ by 10:29 | ✅ by 10:58 | 🟡 In progress |

**How we worked:** shared typed contracts → parallel build (Dev A: app, meeting, data · Dev B: AI, browser, escalation) → merge → joint checkpoint test

## Phase detail (for speaker notes / appendix)

| Phase | Objective | Key activities | Deliverables | Status | Validation |
|---|---|---|---|---|---|
| **0. Foundation** | One codebase both devs can build on | npm workspaces; shared types package; Express 5 + React 19 scaffold; PostgreSQL + Drizzle schema and migrations; product API with encrypted test credentials | Monorepo, schema, health check, product setup UI | Complete (commit `128b10f`, 10 Dec 23:58) | Typecheck/build; health check reports database up |
| **1. Demo room + live product browser** | Prospect joins a real call and sees the real product, logged in | LiveKit tokens and rooms; signed join keys; Hyperbrowser + Playwright over CDP; automated login; domain allow-list; CDP screencast published as a LiveKit video track | Demo request page, demo room, native screen share, idempotent cleanup | Complete (`147c4d8`, `54b7031`, merged `fe0dcbc` 02:51) | Allow-list unit tests; later live journeys show logged-in product and 0 leftover browser sessions |
| **2. Conversational AI** | Prospect asks; MetaMate answers and navigates | Groq STT + planner; knowledge-grounded answers; ≤5-step verified navigation; pricing/commitment guards; TTS switched to local Kokoro (OpenAI path removed); WebSocket transcript | Speaking agent, transcript panel, guardrail prompts | Complete (`7bb2a9f`, `1c160e6`, `3ada835`, merged `2c07690` 05:31) | Dev B report: 40/40 unit, 6/6 live journey, 3/3 live voice, 3/3 Kokoro |
| **3. Human escalation** | A complex question brings a human into the same call | Escalation triggers; role routing + availability + calendar free/busy; Google Calendar invite with signed link; expert briefing; AI quiet mode; hand-back by button or voice; 120 s timeout and follow-up booking; merge of two escalation engines into one | Talk-to-a-human, expert join page, banner, team console | Complete (`632c761`, `74b42f8`, conflicts resolved `185530c` 10:29) | Unit tests (handoff, handback, auth); live J2 steps 10–15 |
| **4. Trophy features** | Learn from a URL; post-demo analytics | Read-only crawl (≤5 pages) summarised by Gemini; reuse on repeat URL; analytics on call end with AI-failure fallback; dashboard, overview and per-session report | Learning panel, analytics pages | Complete for local use (`ae89d5b`, `49608f1` 10:58) | Live J2 19/19; learning 11 items in ~30 s; report in ~6 s |
| **5. Deploy + rehearse** | Hosted end-to-end run, rehearsal, backup video | Audit; runtime and learning routes put behind auth (`d206a4a`, 11:35) | Audit reports, runtime auth + tests | **In progress** at last commit: no `vercel.json` / `render.yaml`, no tags. `[TEAM CONFIRMATION REQUIRED]` for anything done after 11:35 | 162/162 backend unit tests pass (re-run for this deck) |

## Speaker notes
- We planned the build as phases with a test at the end of each one, so we always had something that worked.
- Two developers with clear file ownership. Before each phase we agreed the shared types and stubs in one "kickoff" commit; then each built only their own files; then we merged and ran the checkpoint test together.
- Phase 0 started just before midnight. By about 3 a.m. a prospect could join a LiveKit call and see the real product logged in. By about 5:30 MetaMate could talk and navigate. Escalation, our differentiator, took the longest, until about 10:30, mainly because we merged two escalation designs into one. Product learning and analytics landed by 11:00.
- Phase 5 is about making it safe and repeatable: an internal audit, auth on runtime routes, and rehearsals.
- Do not describe Phase 5 as finished unless the team confirms it. `[TEAM CONFIRMATION REQUIRED]`

## Suggested visual layout
- One horizontal arrow across the slide with six circular nodes; phases 0–4 filled green, phase 5 amber.
- Under each node: phase name (bold), one-line result, time badge.
- Small swim-lane strip underneath showing "Dev A" and "Dev B" bars running in parallel and meeting at each checkpoint diamond.

## Supporting evidence
- `docs/DEVELOPMENT_PLAN.md` — phase definitions, targets, checkpoint tests, Phase 2 test results table, Phase 3 "as built" note
- `git log` — commit hashes and timestamps quoted above
- `docs/audit/00_EXECUTIVE_SUMMARY.md` — "Phase 4 complete for local use", "Phase 5 not started" (at 11:03–11:35)
- `docs/audit/01_IMPLEMENTATION_INVENTORY.md` — per-phase feature status
- `docs/DECISIONS.md` #23 — Phase 3 merge of the two escalation engines
- Discrepancy: the plan names 5 numbered phases; Phase 0 (foundation) is tracked separately in `docs/TASK_OWNERSHIP.md` and the audit. This deck counts 0–5 as the six phases.
