# Task ownership

Who owns which files, and the phase-by-phase tasks, are in **[DEVELOPMENT_PLAN.md](DEVELOPMENT_PLAN.md)**. That file is the single source of truth. Only the owner edits a file; kickoff-only files change only in the phase kickoff commit.

- **Dev A:** app, meeting and data (all of `frontend/`, plus the product, session, team-member, LiveKit and WebSocket backend).
- **Dev B:** AI and browser intelligence (Hyperbrowser, Playwright, AI agent, escalation, learning, analytics).

## Status

| Phase | Dev A | Dev B | Merged + tested |
|-------|-------|-------|-----------------|
| 0. Foundation (monorepo, health check, PostgreSQL + Drizzle schema) | Done | (none) | Yes |
| 0b. Backend foundation, shared contracts, product APIs + product management UI (prompt phases 1.3–1.7) | Done, tested locally (2026-12-11) | (none) | Not yet: uncommitted on `devA` |
| 1. Demo room + live product browser | Not started | Not started | (none) |
| 2. Conversational AI | Not started | Not started | (none) |
| 3. Human escalation | Done (2026-12-11): WebSocket, escalation UI, expert join, handback, unavailable/timeout recovery, team availability. Live-tested (see API_CONTRACTS.md, Escalation API) | Merged engine reused; small integration changes by Dev A (guards, CAS transitions, `escalation:unavailable`, spoken hand-back resolves) | Not yet: uncommitted on `devA` |
| 4. Trophy features | Not started | Not started | (none) |
| 5. Deploy + rehearse | Not started | Not started | (none) |
