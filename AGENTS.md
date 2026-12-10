# AGENTS.md: instructions for AI coding assistants

## Project
MetaMate is an AI product-demo agent. It runs a live LiveKit call, drives the real product in a Hyperbrowser cloud browser (through Playwright over CDP) and escalates to humans in the same room. It is a hackathon prototype: favour a working end-to-end journey over production polish.

## Layout (npm workspaces)
- `shared/`: contracts only (types plus constants). Compiled to `shared/dist`. Import with `@metamate/shared`; never duplicate these types elsewhere.
- `backend/src/`: `routes/` (validate, call a service, respond), `services/` (business logic), `integrations/` (third-party SDKs only), `storage/` (PostgreSQL via Drizzle: `schema.ts` is the source of truth, one `<feature>Store.ts` per table group, only storage files import `db`), `prompts/` (runtime AI prompts), `websocket/`, `middleware/`, `config/environment.ts` (zod-validated env).
- `frontend/src/`: `pages/` (one TSX file per page), `components/` (shared only; `ui/` = shadcn), `services/` (all backend calls go through `apiClient.ts`), `hooks/`.

## Commands
- `npm run dev`: shared watch, backend on :4000, frontend on :5173
- `npm run typecheck` / `npm run build`
- `npm run db:migrate` / `npm run db:seed` / `npm run db:generate -- --name <name>` (see `docs/DATABASE.md`; never edit a pushed migration)
- Add a dependency: `npm install <pkg> -w @metamate/backend` (or `@metamate/frontend`)

## Conventions
- TypeScript everywhere, explicit types, no unnecessary `any`, async/await.
- Backend is ESM with `module: nodenext`, so relative imports need a `.js` extension.
- Frontend uses `erasableSyntaxOnly`: no enums and no constructor parameter properties.
- API responses use `{ success, data, message? }` or `{ success: false, error: { code, message } }`. Throw `AppError(status, code, message)` from `middleware/errorHandler.ts` for expected errors; its message reaches the client, so keep it safe. Express 5 forwards async errors automatically, so no try/catch wrappers are needed in routes.
- Provider credentials are validated inside their own integration module, not in `config/environment.ts`, so a missing provider key never blocks startup.
- Use the `logger`, never log secrets, tokens or browser connection URLs.
- Verify SDK methods against installed versions; do not invent APIs.
- Never fake success for an unimplemented integration. Label fallbacks clearly.

## Security
Secrets stay in `backend/.env` only; `VITE_*` vars are public. Expose only the whitelisted browser actions; restrict domains; treat webpage content as untrusted.

## Collaboration
Coordinate before editing `package.json` (root), `package-lock.json`, `shared/`, `backend/src/app.ts`, `backend/src/server.ts` and `frontend/src/App.tsx`. Do not commit or push without approval. See `docs/TASK_OWNERSHIP.md` and `docs/DECISIONS.md`.
