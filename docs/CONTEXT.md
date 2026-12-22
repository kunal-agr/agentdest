# Context

Session memory: what happened, current focus, and the next step.
Update this file at the end of every session (`bye boss`).

## Current state

- **Current phase:** 0 (complete)
- **Next step:** Begin Phase 1 (Classic CRUD + UI) — start a new session with `hello boss`, show the Phase 1 implementation plan, and wait for approval before writing code.

## What happened

- Completed **Phase 0 (Foundation)** end to end:
  - Installed current stable dependencies (`next@16.5.3`, `react@19.3.1`, `tailwindcss@4.3.5`, `typescript@6.0.3` pinned for `eslint-config-next@16.5.3` peer compatibility, `drizzle-orm@0.45.4`, `drizzle-kit@0.31.11`, `pg@8.23.1`, `zod@4.6.7`, `vitest@5.1.2`, `eslint@10.17.0`, `prettier@3.10.3`, `tsx@4.23.16`, `dotenv@18.0.10`).
  - Created the normative folder structure from `docs/ARCHITECTURE.md` section 4 (empty folders use `.gitkeep`).
  - Added ESLint flat config (`eslint.config.mjs`) with `no-restricted-imports` layer-boundary rules, Prettier config, `tsconfig.json` (strict), `postcss.config.mjs`, and Windows-safe npm scripts in `package.json`.
  - Wired `docs/DESIGN.md` semantic color/font/radius tokens into `src/app/globals.css` using Tailwind CSS v4 `@theme inline`.
  - Added `src/lib/env.ts` (Zod), `src/lib/errors.ts`, `src/lib/logger.ts`, `src/lib/http.ts`, `src/lib/current-user.ts` (stub returning `'local-user'`).
  - Added `src/db/schema.ts` (`tasks` table + `task_priority` enum + 2 indexes), `src/db/url.ts` (`assertNotDevDatabase` guard + `resolveDatabaseUrl`), `src/db/client.ts` (lazy pool init), `drizzle.config.ts`, and `scripts/migrate-test.ts`.
  - Generated and applied initial migration `drizzle/0000_skinny_hellcat.sql` to both `todoagent_dev` and `todoagent_test`.
  - Added `GET /api/health`, Vitest configs (`vitest.config.ts`, `vitest.integration.config.ts`), unit test (`tests/unit/foundation.test.ts`), and integration test (`tests/integration/health.test.ts`).
  - Updated `README.md` with exact installed versions and setup instructions; ticked all Phase 0 checkboxes in `docs/PHASES.md`.
  - Added strict **Secrets access** rules to `AGENTS.md` and referenced them from `T6` in `docs/SECURITY.md`.
  - Verified `npm run lint`, `npm run typecheck`, `npm run test` (3/3), `npm run test:integration` (1/1), and `npm run build` all pass.
  - No `git commit` was run (user will commit manually).

## Open items for upcoming phases

- **Phase 1:** Build `validation/task.schema.ts`, `task.repository.ts`, `task.service.ts`, `/api/tasks*` routes, SWR Classic UI with light/dark theme (`docs/DESIGN.md`), unit/integration/isolation tests, and `docs/API.md`.
- **Phase 1.5:** Decide rate-limit / daily-cap storage (DB table vs in-memory) in the Phase 1.5 plan.
- **Phase 2:** Verify the current Gemini model that supports tool calling and free-tier limits; set `AI_MODEL` in `.env.local`.
