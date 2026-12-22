# Context

Session memory: what happened, current focus, and the next step.
Update this file at the end of every session (`bye boss`).

## Current state

- **Current phase:** 1.5 (complete)
- **Next step:** Begin Phase 2 (Model integration) — start a new session with `hello boss`, verify the current Gemini model that supports tool calling and free-tier limits, show the Phase 2 implementation plan (including wiring `RateLimiter` from `src/lib/rate-limit.ts` to `POST /api/chat`), and wait for approval before writing code.

## What happened

- Completed **Phase 1.5 (Google OAuth & rate limits)** end to end:
  - Installed exact pinned packages: `next-auth@5.0.0-beta.32` (documented exception to stable-only in `AGENTS.md` and ADR #10 in `docs/ARCHITECTURE.md`) and `@auth/drizzle-adapter@1.11.3`.
  - Updated docs: kept `"Section 8 items | Later"` in `docs/SRS.md` §9.2 and documented the `FR-LIMIT-001` to `003` split (service + tests in Phase 1.5, wired to `POST /api/chat` in Phase 2, chat cap-reached UI in Phase 4) across `docs/SRS.md`, `docs/PHASES.md`, and `docs/PROGRESS.md`.
  - Updated `src/db/schema.ts` with `users`, `accounts`, `sessions`, `verification_tokens`, and `chat_usage_events`. Dropped `.default("local-user")` from `tasks.user_id` with **no FK** to `users.id` yet (existing rows in `todoagent_dev` untouched; FK noted as future work in `docs/TECHNICAL_DEPTH.md`).
  - Generated `drizzle/0001_unknown_wither.sql` and applied it to both `todoagent_dev` and `todoagent_test`.
  - Added lazy Auth.js config (`src/lib/auth.ts`) with Drizzle adapter, Google provider only, database sessions, and `src/app/api/auth/[...nextauth]/route.ts`.
  - Replaced stub in `src/lib/current-user.ts` with `getCurrentUser()` and `getCurrentUserId()` (throws `UnauthorizedError` → `401 UNAUTHORIZED` when unauthenticated).
  - Removed `userId` from `TaskDto` in `src/services/task.service.ts`, `src/lib/tasks-api.ts`, and `docs/API.md`.
  - Added reusable DB-backed rate limiter service in `src/lib/rate-limit.ts` (`RateLimitStore`, `DrizzleRateLimitStore` using `pg_advisory_xact_lock(hashtext(userId))` inside a single transaction + previous-day pruning + `cleanupOlderThan()`, and `RateLimiter` with `APP_TIMEZONE` day boundaries).
  - Added minimal Google sign-in page (`src/app/login/page.tsx`, `src/components/auth/LoginCard.tsx` with official Google brand mark SVG and semantic `--google-*` tokens in `src/app/globals.css`), auth redirect in `src/app/page.tsx`, and header `AccountMenu` (`src/components/ui/AccountMenu.tsx`, initials fallback, keyboard nav, Sign out) inside `src/components/ui/AppHeader.tsx`.
  - Added `tests/unit/auth-and-rate-limit.test.tsx` and `tests/integration/rate-limit.test.ts`; updated `tests/unit/task.service.test.ts`, `tests/unit/task-components.test.tsx`, and `tests/integration/tasks.api.test.ts` (mocked `auth()`, 401 checks, two real `users` rows isolation).
  - Verified `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, `npm run test` (32/32), `npm run test:coverage` (32/32; `task.service.ts` 100% lines / 91.66% branches), and `npm run test:integration` (15/15 against `todoagent_test`).
  - No `git commit` was run (user will commit manually).
- Previously completed **Phase 0 (Foundation)**, **Phase 1a (Classic CRUD backend)**, and **Phase 1b (Classic UI)**.

## Open items for upcoming phases

- **Manual checks (optional before Phase 2):** Run `npm run dev` to test real Google OAuth sign-in/sign-out end-to-end and spot-check responsive layouts at 360/768/1024/1440 px in light and dark themes.
- **Phase 2:** Verify the current Gemini model that supports tool calling and free-tier limits; set `AI_MODEL` in `.env.local`; wire `getDefaultRateLimiter().checkAndConsume(userId)` into `POST /api/chat`.
- **Phase 4:** Build `FR-LIMIT-003` daily-cap-reached chat UI state (disabled input with explanation; Classic mode stays usable).
- **Future:** Revisit `next-auth@5.0.0-beta.32` when stable Auth.js v5 ships; consider adding `tasks.user_id -> users.id` FK after legacy `'local-user'` rows are cleaned up.
