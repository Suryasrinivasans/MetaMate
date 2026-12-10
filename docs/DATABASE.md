# Database

PostgreSQL with [Drizzle ORM](https://orm.drizzle.team). Tables are defined in TypeScript and turned into plain SQL migration files that live in the repo.

| What | Where |
|------|-------|
| Table definitions (source of truth) | `backend/src/storage/schema.ts` |
| Generated SQL migrations (committed) | `backend/migrations/` |
| Connection pool + Drizzle client | `backend/src/storage/database.ts` |
| Migration runner | `backend/src/storage/migrate.ts` |
| Synthetic seed data | `backend/src/storage/seed.ts` |
| drizzle-kit config | `backend/drizzle.config.ts` |

## First-time local setup

1. **Install PostgreSQL** (version 14 or later; we use 18) and make sure the service is running.
2. **Create the database** (you will be asked for the `postgres` user's password):
   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres metamate
   ```
   Or, in pgAdmin, right-click **Databases → Create → Database** and name it `metamate`.
3. **Configure the connection** in `backend/.env` (copy it from `.env.example` if you haven't):
   ```env
   DATABASE_URL=postgresql://postgres:<your-local-password>@localhost:5432/metamate
   ```
   If the password contains special characters (`@ : / # ?`), URL-encode them.
4. **Create the tables and seed data** from the repo root:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
5. Run `npm run dev` and open http://localhost:5173. It should show **Database up**.

Both commands are safe to re-run: applied migrations are skipped, and seed rows are skipped if they already exist.

## Tables

| Table | Purpose | Priority |
|-------|---------|----------|
| `products` | Configured product to demo (URL, unique normalized URL, allowed domains, test login, last learned time) | P0 |
| `product_knowledge` | Features, workflows, pages and FAQs, manual or learned (`kind`, `source`) | P0 |
| `prospects` | Prospect contact info | P0 |
| `team_members` | Human specialists for escalation (role, availability) | P0 |
| `demo_sessions` | Instant or scheduled demos, LiveKit room name, lifecycle status | P0 |
| `conversation_messages` | Per-session transcript: prospect / AI / human / system messages, ordered by `sequence` | P0 |
| `escalations` | Human hand-off requests (category, required role, assignee, status) | P0 |
| `session_events` | Browser actions and session activity (`event_type` + JSON metadata) | P1 |
| `demo_analytics` | One post-demo report per session | P1 |

Enum values (statuses, roles, categories) come from `@metamate/shared`, so the database, backend and frontend always use the same lists.

### Rules baked into the schema
- **One product per URL, knowledge reused:** always set `products.normalized_url` with `normalizeProductUrl()` from `backend/src/utils/normalizeUrl.ts`; it is unique. When an admin submits a URL, look up `normalized_url` first. If the product exists and `last_learned_at` is set, reuse its `product_knowledge` instead of learning again. Set `last_learned_at` when a learning run completes. (`https://APP.acme.com/`, `https://app.acme.com:443/#x` and `https://app.acme.com` are all the same product. The `http` and `https` versions of a URL count as different products.)
- **Transcripts:** one demo session has many `conversation_messages`. Always `ORDER BY sequence`, never by `created_at`: rows written in one transaction share the same timestamp. `sequence` is assigned by the database; never set it yourself.
- **Credentials:** `products.test_password_encrypted` must be encrypted by the backend before insert. Never return `test_username` or the password to the frontend, and never log them.
- **Deletes:** deleting a session cascades to its messages, escalations, events and analytics. A product or prospect cannot be deleted while sessions reference it. Deleting a team member sets their references to `NULL`.
- **Timestamps:** all are `timestamptz` (UTC). Drizzle returns `Date` objects; convert them with `.toISOString()` when mapping to the shared API types.

## Changing the schema

1. `git pull` first. You must have every existing migration before you generate a new one.
2. Edit `backend/src/storage/schema.ts`. If you add an enum value, add it to the constant in `shared/` too.
3. Generate a migration with a descriptive name:
   ```bash
   npm run db:generate -- --name add_product_logo
   ```
4. Review the new `.sql` file, then apply it: `npm run db:migrate`.
5. Commit `schema.ts` and everything new under `backend/migrations/` (including `meta/`) together.

**Avoid migration conflicts:** two developers generating migrations at the same time will produce clashing numbers. Tell the other dev before generating. If you pull and find a clash with a migration you haven't pushed, delete your un-pushed migration files, pull, then regenerate.

**Never edit or delete a migration that has already been pushed.** Write a new one instead.

## Using the database in code
Routes → services → `storage/<feature>Store.ts` → `db`. Only storage files import `db`.

```ts
// backend/src/storage/teamMemberStore.ts
import { and, eq } from 'drizzle-orm';
import type { TeamMemberRole } from '@metamate/shared';
import { db } from './database.js';
import { teamMembers } from './schema.js';

export function findAvailableByRole(role: TeamMemberRole) {
  return db.select().from(teamMembers)
    .where(and(eq(teamMembers.role, role), eq(teamMembers.availabilityStatus, 'AVAILABLE')));
}
```

## Handy commands
| Command | Purpose |
|---------|---------|
| `npm run db:migrate` | Apply pending migrations |
| `npm run db:seed` | Insert synthetic team members |
| `npm run db:generate -- --name <name>` | Create a migration from schema changes |
| `npm run db:studio` | Open Drizzle Studio (browser DB viewer) |

To reset your local database completely, drop and recreate it, then migrate and seed again:
```powershell
& "C:\Program Files\PostgreSQL\18\bin\dropdb.exe" -U postgres metamate
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres metamate
```

## Hosted
To be decided at deployment (Neon or Render Postgres). On Render, run `npm run db:migrate:prod -w @metamate/backend` after the build.
