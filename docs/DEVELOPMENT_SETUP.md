# Development setup

## Prerequisites
- Node.js 20 or later (the repo is tested on Node 26 locally; Render will run Node 20+)
- npm 10 or later (npm workspaces)
- PostgreSQL 14 or later, running locally

## First run
```bash
git clone <repo-url> metamate && cd metamate
npm install
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```
Create the `metamate` database and set `DATABASE_URL` in `backend/.env` (step-by-step in [DATABASE.md](DATABASE.md)), then:
```bash
npm run db:migrate
npm run db:seed
npm run dev
```

`npm install` also builds `shared/` (root `postinstall`). Apart from `DATABASE_URL`, the defaults work for local development without any provider keys. The backend refuses to start without `DATABASE_URL`.

| Service  | URL                              |
| -------- | -------------------------------- |
| Frontend | http://localhost:5173            |
| Backend liveness  | http://localhost:4000/api/health (always 200 while running; shows DB up/down) |
| Backend readiness | http://localhost:4000/api/ready (200 when the DB answers, 503 otherwise) |

## Staff sign-in (UI revamp)
Add these to `backend/.env` (see `.env.example`), then run `npm run db:migrate` for migration `0001_support_member` (it adds `demo_sessions.support_team_member_id`):

| Key | Purpose |
|---|---|
| `ADMIN_EMAILS` | Comma-separated emails that may sign in as Admin |
| `ADMIN_ACCESS_CODE` | Admin access code (long random string) |
| `STAFF_ACCESS_CODE` | Shared code for Support; their email must exist in `team_members` (seeded: `priya.sales@example.com`, …) |

Sign in at http://localhost:5173/login. Missing keys only disable sign-in (503); the backend still starts. Staff tokens and join links are signed with `SESSION_JOIN_SECRET`. If it is unset, a temporary secret is used and every sign-in and link stops working when the backend restarts, so set it.

## Scripts (run from the repo root)
| Command                  | Purpose                                             |
| ------------------------ | --------------------------------------------------- |
| `npm run dev`            | Build shared, then run shared (watch), backend and frontend together |
| `npm run dev:backend`    | Backend only (needs `shared/dist` to exist)         |
| `npm run dev:frontend`   | Frontend only                                       |
| `npm run typecheck`      | Typecheck all packages                              |
| `npm run build`          | Production build of all packages                    |
| `npm run db:migrate`     | Apply database migrations                           |
| `npm run db:seed`        | Insert synthetic dev data                           |
| `npm run db:generate -- --name <name>` | Create a migration after editing the schema |
| `npm run db:studio`      | Browse the database in Drizzle Studio               |

## How the shared package works
`shared/` compiles to `shared/dist`, and both apps import `@metamate/shared` from that build. In `npm run dev` it rebuilds on save. If you see "cannot find module @metamate/shared", run `npm run build -w @metamate/shared`.

## Adding dependencies
Install into the right workspace so the single root lockfile stays consistent:
```bash
npm install <pkg> -w @metamate/backend
npm install <pkg> -w @metamate/frontend
```
Tell the other developer when `package-lock.json` changes.

## Adding shadcn/ui components
```bash
cd frontend && npx shadcn@latest add <component>
```
Components land in `frontend/src/components/ui/`. If a generated file imports `cn` from `"cn"`, change it to `@/lib/utils` (see DECISIONS.md).

## npm install-scripts warning
npm 11 asks you to approve esbuild's postinstall script. You can ignore the warning: esbuild's native binary installs as an optional dependency and works without it.
