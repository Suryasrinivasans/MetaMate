# Task ownership

## Developer A: application and meeting experience
- `frontend/` (all pages, services, hooks)
- `backend/src/routes/demoSessionRoutes.ts`, `productRoutes.ts`, `teamMemberRoutes.ts`
- `backend/src/services/demoSessionService.ts`, `productService.ts`
- `backend/src/integrations/livekitClient.ts` (rooms and tokens)
- `backend/src/websocket/sessionWebSocket.ts` and frontend WebSocket client
- Stores for Dev A's tables: `storage/productStore.ts`, `prospectStore.ts`, `demoSessionStore.ts`, `teamMemberStore.ts`
- Human participant join experience

## Developer B: AI and browser intelligence
- `backend/src/integrations/hyperbrowserClient.ts`, `aiProviderClient.ts`, `calendarClient.ts`, `notificationClient.ts`
- `backend/src/services/browserAutomationService.ts`, `screenShareService.ts`, `conversationService.ts`, `demoOrchestratorService.ts`, `productLearningService.ts`, `escalationService.ts`, `teamAvailabilityService.ts`, `analyticsService.ts`
- `backend/src/prompts/*`
- `backend/src/routes/escalationRoutes.ts`, `analyticsRoutes.ts`
- Stores for Dev B's tables: `storage/productKnowledgeStore.ts`, `conversationStore.ts`, `escalationStore.ts`, `sessionEventStore.ts`, `analyticsStore.ts`

## Shared (coordinate before editing)
Root `package.json` and `package-lock.json`, `shared/src/**`, `backend/src/app.ts`, `backend/src/server.ts`, `frontend/src/App.tsx`, `.env.example` files, `backend/src/storage/schema.ts` and `backend/migrations/` (announce before generating a migration; see DATABASE.md).

## Current work
| Task | Owner | Status |
|------|-------|--------|
| Monorepo foundation and health check | Dev A | Done |
| PostgreSQL + Drizzle setup, 9-table schema, initial migration, seed | Dev A | Done |
