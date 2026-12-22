# Context

Session memory: what happened, current focus, and the next step.
Update this file at the end of every session (`bye boss`).

## Current state

- **Current phase:** 1a (complete)
- **Next step:** Begin Phase 1b (Classic UI) — start a new session with `hello boss`, read `docs/DESIGN.md`, show the Phase 1b implementation plan, and wait for approval before writing code.

## What happened

- Completed **Phase 1a (Classic CRUD backend)** end to end (no UI, no AI, no new dependencies, no DB migration needed):
  - Split Phase 1 into **Phase 1a: Classic CRUD backend** and **Phase 1b: Classic UI** in `docs/PHASES.md` and `docs/PROGRESS.md`; renamed optional extensions phase `1B` → `1X` across `docs/PHASES.md`, `docs/PROGRESS.md`, and `docs/SRS.md`.
  - Added `src/validation/task.schema.ts` with Zod v4 schemas for create, update (rejecting empty body), list query, UUID id, and bulk create/update/delete (max 50, `FR-TOOL-005`).
  - Added `src/repositories/task.repository.ts` with `TaskRepository` interface + `DrizzleTaskRepository`: every query scoped by `user_id` (`FR-TASK-010`), explicit `updatedAt` on every update, escaped `%`/`_`/`\` in `q` search (`ESCAPE '\'`), explicit `LOW < MEDIUM < HIGH` priority sort, `dueDate` sort with `NULLS LAST`, and transactional `bulkCreate`/`bulkUpdate`/`bulkDelete` (`FR-TOOL-006`). `bulkUpdate` throws `NotFoundError` to roll back the whole transaction if any id is missing or foreign.
  - Added `src/services/task.service.ts` with `create`, `list`, `getById`, `update`, `delete`, `complete` (idempotent), `getPending`, and bulk methods (`bulkDelete` documented for Phase 6 `ConfirmationService` only, `FR-TOOL-007`).
  - Added `parseJsonBody()` helper in `src/lib/http.ts` and thin route handlers `/api/tasks`, `/api/tasks/[id]`, and `/api/tasks/[id]/complete` wrapped in `handleRoute()`.
  - Added unit tests (`tests/unit/task.service.test.ts`, 9 tests) and integration tests (`tests/integration/task.repository.test.ts`, 6 tests; `tests/integration/tasks.api.test.ts`, 5 tests), with `assertNotDevDatabase` guards before cleaning `tasks` in `todoagent_test`.
  - Created `docs/API.md` documenting all endpoints, query parameters, error envelope, invalid UUID (`400 VALIDATION_ERROR`) vs missing/foreign id (`404 NOT_FOUND`), and service-only bulk methods (`FR-TOOL-007`).
  - Verified `npm run lint`, `npm run typecheck`, `npm run test` (12/12), and `npm run test:integration` (12/12) all pass.
  - No `git commit` was run (user will commit manually).
- Previously completed **Phase 0 (Foundation)** end to end.

## Open items for upcoming phases

- **Phase 1b:** Read `docs/DESIGN.md` first. Build SWR Classic UI (`TaskList`, `TaskItem`, `TaskForm`, `TaskFilters`), loading/empty/error states, delete confirmation dialog, overdue highlight, responsive layout, and light/dark theme using semantic tokens.
- **Phase 1.5:** Decide rate-limit / daily-cap storage (DB table vs in-memory) in the Phase 1.5 plan.
- **Phase 2:** Verify the current Gemini model that supports tool calling and free-tier limits; set `AI_MODEL` in `.env.local`.
