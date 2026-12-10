# MetaMate

**Your demo's best teammate.** An AI-powered, human-in-the-loop product demonstration agent built for MetaThon 1.0.

MetaMate runs a live product demo over a video call. It navigates the real product in a cloud browser, answers the prospect's questions and brings in a human team member when a question needs business judgement.

## Repository layout

| Folder      | What it is                                                       |
| ----------- | ---------------------------------------------------------------- |
| `frontend/` | React + Vite + TypeScript + Tailwind + shadcn/ui (deployed to Vercel) |
| `backend/`  | Node.js + Express + TypeScript API (deployed to Render)          |
| `shared/`   | TypeScript types and constants used by both apps                 |
| `designs/`  | HTML designs from the UI/UX designer (reference only)            |
| `docs/`     | Setup, decisions, ownership and integration docs                 |

## Quick start

Prerequisites: Node.js 20+, and PostgreSQL running locally with an empty `metamate` database.

```bash
npm install                       # installs all workspaces and builds shared/
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
# edit backend/.env -> set DATABASE_URL to your local Postgres
npm run db:migrate                # create tables
npm run db:seed                   # synthetic team members
npm run dev                       # shared (watch) + backend :4000 + frontend :5173
```

Open http://localhost:5173. The page should report **Connected** and **Database up**.

See [docs/DEVELOPMENT_SETUP.md](docs/DEVELOPMENT_SETUP.md) and [docs/DATABASE.md](docs/DATABASE.md) for details.
