# Technical decisions

| # | Decision | Rationale | Status |
|---|----------|-----------|--------|
| 1 | npm workspaces monorepo (`shared`, `backend`, `frontend`) | One repo, one lockfile, shared types without publishing | Confirmed |
| 2 | `shared` compiled to `dist/` (tsc), consumed as `@metamate/shared` | Works the same for Vite, tsx (dev) and plain Node (prod on Render); no bundler tricks | Confirmed |
| 3 | Backend: Express 5 + TypeScript ESM (`nodenext`), `tsx watch` in dev, `tsc` → `node dist` in prod | Simple and standard; tsx gives fast reload | Confirmed |
| 4 | `zod` for env and request validation | One small library covers both env checks at startup and API input validation | Confirmed |
| 5 | Frontend: Vite 8, React 19, TypeScript 7, Tailwind v4 (`@tailwindcss/vite`), shadcn/ui (radix, Nova preset), React Router | Current scaffold defaults; shadcn per spec | Confirmed |
| 6 | shadcn `cn()` helper implemented locally with `clsx` + `tailwind-merge` instead of the `cn` npm package the CLI added | Standard shadcn pattern; avoids an unvetted dependency | Confirmed |
| 7 | CORS restricted to `FRONTEND_URL` (comma-separated list) | Spec section 20: restrict allowed origins | Confirmed |
| 8 | Database: PostgreSQL + Drizzle ORM (`drizzle-orm`, `pg`, `drizzle-kit`) | Real persistence survives Render restarts; TypeScript schema gives typed queries; generated plain-SQL migrations are committed so every dev gets the same schema with `npm run db:migrate`. Replaces the in-memory plan | Confirmed |
| 9 | DB layer lives in `backend/src/storage/` (schema, client, migrator, seed); migrations in `backend/migrations/` | Uses the folder the agreed structure already reserves for persistence | Confirmed |
| 10 | DB enums built from `as const` arrays in `@metamate/shared` | One list of statuses/roles shared by the DB, backend and frontend | Confirmed |
| 11 | Product test password: AES-256-GCM in `products.test_password_encrypted`, format `v1:nonce:tag:ciphertext`, bound to the product id, key from backend-only `CREDENTIALS_ENCRYPTION_KEY` (`utils/credentialCrypto.ts`). No key = credential requests rejected (503), never plaintext | Spec: configure credentials securely; never expose them to the frontend. Dev B and Render must share the same key | Confirmed (implemented Phase 1.5) |
| 12 | `npm audit` reports moderate issues in drizzle-kit's bundled old esbuild | Dev-only tool; the advisory concerns esbuild's dev server, which drizzle-kit doesn't use. The `--force` fix would downgrade drizzle-kit | Accepted |
| 13 | `products.normalized_url` (unique) + `last_learned_at`; normalised by `utils/normalizeUrl.ts` | The same URL resolves to one product, so learned knowledge is reused instead of re-crawled | Confirmed |
| 14 | `conversation_messages.sequence` (identity column) for transcript order | `now()` is constant within a transaction, so `created_at` alone can't order messages reliably | Confirmed |
| 15 | AI provider, speech, calendar, notifications, hosted DB (Neon or Render Postgres) | Not decided yet | **Open** |
| 16 | Demo-session join keys are HMAC-SHA256-signed grants (`mmj1.payload.sig`: session, role, subject, name, expiry) signed with backend-only `SESSION_JOIN_SECRET`; no DB column | No migration; role can't be escalated because it comes only from the signed payload. Trade-off: no early revocation (ending the session blocks use) | Confirmed (implemented Phase 2 Batch 1) |
