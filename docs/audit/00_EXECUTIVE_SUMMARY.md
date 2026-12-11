# 00 · Executive summary (Phase 0–4 audit, Phase 5 readiness)

Audit time: 11:03–11:35 IST, 11 Dec 2026. Read-only. No application code, package files, environment files or database rows were changed by this audit.

## Baseline

| Item | Actual value |
|---|---|
| Audited branch | `devA` |
| HEAD commit | `49608f1` "Phase-4 Frontend Integration" (10:58 IST), pushed (`origin/devA` = HEAD) |
| Working tree status | Clean. No staged or unstaged changes, no untracked files, no conflict markers |
| Latest known stable checkpoint | `49608f1`. **No git tags exist.** |
| Dev A changes included | Yes, Phase 0–4 |
| Dev B changes included | Yes. `origin/devB` (220cfec) and `origin/main` (a323116) are ancestors of HEAD (0 commits behind either) |
| Unmerged work | `origin/main` is **3 commits behind** devA: Dev A Phase 3 conflict resolution and Phase 4 are not on `main`. Local `main` is 25 behind `origin/main` (stale, unused). Remote refs were last fetched at 10:08 IST, so newer Dev B pushes may exist. |
| Audit reproducibility | High. Clean tree at a pushed commit; offline checks re-run at this commit. |

## Status in one view
- **Core requirements:** 5 of 6 verified live end-to-end. The sixth (conversational demo) is verified live with typed questions and real Groq, and with recorded audio in Dev B's voice suite. Its weak spot is the **real-microphone voice path, which is not verified** (needs a human).
- **Trophy goals:** 2 of 2 verified live (learning from a URL; post-demo analytics). "Confusion points" appear as unanswered questions and escalation topics, not as a dedicated metric.
- **Phase 5 (deployment):** **not started**. There is no deployment configuration in the repo.
- **Automated checks at 49608f1:**
  - Typecheck: PASS.
  - Build: PASS (one chunk-size warning).
  - Backend unit tests: 136/136 PASS.
  - Frontend lint: 0 errors, 18 warnings.
  - The backend and shared packages have no lint script.
  - There are **no frontend tests**.

## Top 5 blockers
1. **CRITICAL (before any public exposure).** Unauthenticated routes:
   - `/api/demo-sessions/:id/runtime/*`: anyone with a session id can inject prospect turns, end demos, or read the Hyperbrowser live-view URL in fallback mode.
   - `POST /api/products/:id/learn` spends quota.
   - The products API and `POST /api/products/:id/knowledge` allow knowledge poisoning and product URL or credential edits.
2. **CRITICAL (deployment).** `OPERATOR_API_KEY` is unset locally. If the backend is exposed (tunnel or Render) with `NODE_ENV=development`, team admin, invitations, the session list and analytics are open to anyone.
3. **HIGH (deployment).** There is no `vercel.json` SPA rewrite. Deep links (`/join/:id#invite=…`, `/demo/:id`, `/analytics/...`) would 404 on Vercel, which breaks expert invitations.
4. **HIGH (deployment).** Kokoro on Render is unverified and likely unsuitable:
   - The model cache lives in `node_modules`, so it is re-downloaded on deploy (92 MB, 126 s cold).
   - RSS is about 370 MB for Kokoro alone, before LiveKit rtc-node, screen encoding and Express.
   - Render's plan limits are unverified.
5. **HIGH (demo).** Hyperbrowser free plan has one browser slot and there is **no cross-session lock**. Learning, a second demo, or a live test from the other developer during the judged demo will fail to start a browser.

## Top 5 recommended actions
1. Decide the hosting model now. Recommended: **frontend on Vercel, backend on the demo laptop behind a tunnel**, which is the documented design in INTEGRATIONS.md. Put Render on hold until Kokoro memory is proven there.
2. Before any exposure, protect the runtime, learn, products and knowledge-write routes with the operator key or a join key, and set `OPERATOR_API_KEY` and `NODE_ENV`. About 30–45 min across Dev B and Dev A.
3. Add `frontend/vercel.json` with an SPA rewrite and set `VITE_API_BASE_URL`, `VITE_LIVEKIT_URL` and `FRONTEND_URL` for the hosted origin. About 10 min.
4. Merge devA into `main`, tag `phase4-verified`, then branch `ui-revamp` and `deploy`.
5. Run the real-microphone rehearsal (checklist tests 8–10) before the UI revamp lands, then a feature freeze by 16:30.

## Go / no-go
- **Deployment (public backend):** **NO-GO** until blockers 1–2 are fixed, and for Render also blocker 4.
- **Frontend-only deployment (Vercel) with a tunnelled local backend:** **GO** once blockers 1–3 are fixed.
- **Live demonstration on the local machine:** **GO (conditional).** It passed a 19/19-step automated UI journey with real providers. The conditions:
  - one successful real-microphone rehearsal;
  - one expert with a real inbox for the calendar invite;
  - nobody else using the Hyperbrowser slot during the demo.

## Phase 4 completion
Phase 4 can legitimately be marked **complete for local use**: learning, analytics, session list, transcript and analytics UI were all verified live on 49608f1-equivalent code. It is **not** deployment-ready. Two documentation trackers (`TASK_OWNERSHIP.md` status table, `DEVELOPMENT_PLAN.md` timeline) are outdated and still show phases 1, 2 and 4 as "Not started".

## Readiness by judging criterion (internal estimate, 0–5)
| Criterion (weight) | Score | Evidence | Biggest weakness | Highest-value improvement | Do not claim |
|---|---:|---|---|---|---|
| Functionality (30%) | 4 | 19/19 live UI journey: real login, native screen share, navigation, escalation, expert join, handback, analytics | Real-mic voice unverified; 9–16 s turns | Two clean real-mic rehearsals | Real-time voice; works on any product |
| Business value (25%) | 4 | Human-in-the-loop in the same call; calendar-routed experts; post-demo report | Narrative and deck not done | BA demo script tied to sales outcomes | Conversion or sentiment metrics |
| Innovation (20%) | 4 | Agent drives a real cloud browser as a LiveKit video track; URL-only learning; live expert hand-off and handback | Learning from expert answers absent | E1 help-needed panel (honest "confusion points") | Learning from expert conversations; semantic retrieval |
| Technical feasibility (15%) | 3 | Typed contracts, signed join keys, encrypted credentials, 136 unit tests | Unauthenticated runtime routes; no hosted run; in-memory state | Fix S1–S4; tunnelled hosted run | Production-ready or scalable |
| UX & presentation (10%) | 2 | Analytics built to the design; functional meeting UI | Revamp pending; meeting is dark-only | Designer revamp of DemoRoom and DemoRequest | Final polish |

**Indicative weighted readiness: 0.30·4 + 0.25·4 + 0.20·4 + 0.15·3 + 0.10·2 = 3.65 / 5** (internal estimate, not a jury score).

| Dimension | Status |
|---|---|
| Core journey | 5/6 verified live end-to-end; #6 (conversation) live with typed and recorded audio, real mic pending |
| Trophy goals | 2/2 verified live (confusion points as a proxy only) |
| Deployment readiness | Not started; NO-GO for a public backend |
| UI readiness | Functional; revamp pending (about 3 h of work available until freeze) |
| Test readiness | Offline green; no frontend tests; manual checklist ready (08) |
| Presentation readiness | Not started (deck, script, backup video) |

## Reports
`docs/audit/00_EXECUTIVE_SUMMARY.md` through `08_MANUAL_E2E_TEST_CHECKLIST.md`.
