# 07 · Final execution plan (11:45 → 18:30 IST)

The audit used about 11:03–11:40. That leaves about 6 h 45 min, of which about 1 h 30 min is reserved for meals, rest and buffer. Feature work is capped at about 1 h total.

## Ownership (from `docs/TASK_OWNERSHIP.md` and `DEVELOPMENT_PLAN.md`)
- **Dev A:** frontend, product, session, team, LiveKit and WebSocket backend.
- **Dev B:** browser, AI, voice, escalation, learning, analytics backend.
- **Temporary changes seen in git (Phase 4):**
  - Dev A built the analytics **frontend**.
  - Dev A added auth to Dev B's `analyticsRoutes.ts` and a `coverage` field to `productKnowledgeRoutes.ts`.
  - Dev A added `onnxruntime-common` (requested by Dev B).
  - Dev B should review these three changes.

**Merge owner:** **Dev A**, who owns `App.tsx`, `shared/` and the package files and did the last two consolidations.

## Schedule
| Time | Dev A | Dev B | Designer | BA |
|---|---|---|---|---|
| 11:45–12:00 | **G1** git checkpoint (below) | Review Dev A's edits to B's routes | Final designs for DemoRoom, DemoRequest, Product, Report | Draft demo script; pick a real-inbox expert |
| 12:00–12:45 | **D1** S3 + S4 + `vercel.json` + `.env.example` | **D2** S1 + S2 runtime and learn auth (+ E2 if under 20 min) | Hand off page HTML | Test data: Swag Labs product, expert AVAILABLE, calendar free |
| 12:45–13:15 | Merge D1/D2, typecheck, unit tests, **tag `p4-secured`** | Targeted live retest: one demo + escalation (Hyperbrowser exclusive) | Review | Observe the retest |
| 13:15–13:45 | **Lunch (staggered)** | **Lunch** | Lunch | Lunch |
| 13:45–15:15 | **U1** UI revamp on `ui-revamp` (DemoRoom styling → DemoRequest → Product → Report → Landing) | **P1** deployment prep: tunnel, Vercel project, production `.env` on the demo laptop; optional E4 | Visual QA per page | Slides and narrative |
| 15:15–15:45 | Merge `ui-revamp` → devA; 08 smoke tests | Vercel deploy + tunnel; hosted health check | Visual QA | Hosted smoke test with Dev B |
| 15:45–16:30 | Fix hosted issues only | Fix hosted issues only | Deck | **Full 08 regression** (hosted) |
| **16:30** | **FEATURE FREEZE, tag `demo-final`** | | | |
| 16:30–17:15 | Rehearsal 1 (real mic, real expert invite) | Monitor logs and quotas | Records the **backup video** | Times the script; notes issues |
| 17:15–17:45 | Rehearsal 2; only demo-blocking fixes | Same | Edit video | Jury Q&A prep |
| 17:45–18:15 | README, `AI_DISCLOSURE.md`, dependency disclosures | Provider status check, restart backend warm | Final deck | Submission checklist |
| 18:15–18:30 | Submit | Buffer | Buffer | Submit |

## Tasks
| ID | Owner | Scope | Files likely | Depends | Effort | Priority | Acceptance | Deadline | Cutoff |
|---|---|---|---|---|---|---|---|---|---|
| G1 | A | Merge devA → main (PR), tag `phase4-verified`, create `ui-revamp` and `deploy` branches | none | none | 15 min | P0 | `main` = devA; tag pushed | 12:00 | none |
| D1 | A | `requireOperator` on product POST/PATCH; send operator key from the product UI; `vercel.json`; complete `.env.example` | `routes/productRoutes.ts`, `services/productApi.ts`, `frontend/vercel.json`, `backend/.env.example` | G1 | 30 min | P0 | Without the key, writes get 401 (with the key set); deep link reload works in `vite preview` | 12:45 | If over 45 min, ship `vercel.json` only and keep the backend private |
| D2 | B | Auth on `runtime/*` (prospect/human join key or operator) and `/learn` + knowledge POST (operator); keep tests on service calls | `routes/demoRuntimeRoutes.ts`, `productKnowledgeRoutes.ts` | G1 | 30–40 min | P0 | Unauthenticated calls get 401; J2 path unaffected (the UI does not call `runtime/*` except `/learn`) | 12:45 | If over 60 min, keep the backend unexposed (local-only demo) |
| E1 | A | "Where the prospect needed help" panel | `SessionAnalyticsPage.tsx` | U1 | 20 min | P2 | Uses recorded fields only | 15:15 | Skip if U1 is late |
| E2 | B | Pricing guard false positive | `escalationTriggers.ts` + test | none | 20 min | P2 | New unit tests pass | 12:45 | Skip and script the wording instead |
| U1 | A (+ Designer) | Designer HTML into existing pages; no logic changes | pages and components listed in 06 | Designs | 90 min | P1 | 08 smoke passes per page | 15:15 | At 15:15 merge whatever pages are done |
| P1 | B (+ A) | Tunnel + Vercel + production variables | none (configuration) | D1, D2 | 45 min | P1 | Hosted J2 passes | 15:45 | Fallback: demo fully local on the laptop |
| R1/R2 | All | Rehearsals | none | Freeze | 30 min each | P0 | Two clean runs | 17:45 | none |
| V1 | Designer | Backup video of a full local run | none | R1 | 30 min | P0 | Video file saved in two places | 17:15 | none |

**Independent work:** U1 is independent of D2 and P1. E1 depends on U1 touching the same file, so do it inside U1.
**Needs coordination:** the merge of D1/D2, `App.tsx`, `shared/`, and any Hyperbrowser use (announce before every live run).

## Git checkpoint strategy (not executed by this audit)
1. Working tree is already clean at `49608f1` (pushed).
2. Open a PR devA → main and merge it. `origin/main` is 3 commits behind.
3. `git tag phase4-verified 49608f1 && git push --tags`.
4. Branch `fix/security` for D1/D2 → merge → tag `p4-secured` after typecheck, unit tests and one live journey.
5. Branch `ui-revamp` from `p4-secured`; merge page by page after smoke tests.
6. Branch `deploy` for configuration-only files (`vercel.json`, `.env.example`).
7. 16:30 feature freeze → tag `demo-final`. After that, only fixes for issues that block the demo, each tagged.
8. Rollback = check out the last tag and restart, or redeploy the previous Vercel build.

## Contingency
- **Hosted path fails at 15:45:** demo from the laptop (local frontend and backend) and show the Vercel URL only as a bonus.
- **Voice fails in rehearsal:** fall back to the Gemini TTS fallback, or present with typed questions (needs E3, or the BA reads the replies) and the backup video.
- **Hyperbrowser down:** backup video.
- **Expert invite email delayed:** open the invite with `npm run dev:invite` on a second device.
