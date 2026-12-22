# Context

Session memory: what happened, current focus, and the next step.
Update this file at the end of every session (`bye boss`).

## Current state

- **Current phase:** 1b (complete)
- **Next step:** Begin Phase 1.5 (Google OAuth & rate limits) — start a new session with `hello boss`, show the Phase 1.5 implementation plan (including rate-limit / daily-cap storage choice: DB table vs in-memory), and wait for approval before writing code. (Optional Phase 1X extensions can be skipped to reach the agent sooner.)

## What happened

- Completed **Phase 1b (Classic UI)** end to end with zero backend changes (`services`, `repositories`, and `app/api/*` untouched):
  - Installed approved packages after checking `npm view` and peer ranges: `swr@2.5.1`, `lucide-react@1.95.0`, `@testing-library/react@16.3.3`, `@testing-library/jest-dom@8.0.0`, `@testing-library/user-event@14.6.15`, `jsdom@31.3.0`, `@vitest/coverage-v8@5.1.2`.
  - Added `src/lib/dates.ts` with `APP_TIMEZONE`-aware helpers (`getTodayRangeIso`, `getUpcomingStartIso`, `getOverdueBeforeIso`, `isTaskOverdue`, `isoToDateTimeLocal`, `dateTimeLocalToIso`, `formatDueDate`) and passed non-secret `APP_TIMEZONE` from Server Component `src/app/page.tsx` to `TaskWorkspace`.
  - Added `src/lib/tasks-api.ts` (client `fetch` wrappers, `ApiError` envelope parsing, filter query URL builder; no server imports).
  - Added `src/lib/theme.ts` with constant `THEME_BOOTSTRAP_SCRIPT` (`localStorage` wrapped in `try/catch`), injected via documented `dangerouslySetInnerHTML` exception in `src/app/layout.tsx` with `suppressHydrationWarning` on `<html>`.
  - Updated `src/app/globals.css` with `--danger-ink` (contrast-safe in both themes), `:focus-visible` outline (`--focus`), native `dialog::backdrop`, and `prefers-reduced-motion` rules.
  - Built `src/components/ui/`: `Button`, `PriorityBadge`, native `<dialog>`-based `Dialog`, `ThemeToggle` (`useSyncExternalStore`, system default + light/dark switching), and `AppHeader` (with reserved Phase 4 toggle slot).
  - Built `src/components/tasks/`: `QuickAddForm`, `TaskFilters`, `TaskItem` (priority dot + text, danger icon + `Overdue` label, not a red row), `TaskList` (skeletons, empty, empty-filter + `Clear filters`, error + `Retry`), `TaskFormDialog`, `DeleteConfirmDialog` (`Cancel` first, initial focus on `Cancel`), and SWR-backed `TaskWorkspace`.
  - Added `test:coverage` script in `package.json`, v8 coverage config with **80% lines threshold** for `src/services/**` in `vitest.config.ts`, and ignored `coverage/**` in `eslint.config.mjs`.
  - Added `tests/unit/setup.ts`, `tests/unit/dates.test.ts` (8 tests), and `tests/unit/task-components.test.tsx` (7 tests).
  - Verified `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, `npm run test:coverage` (27/27 passed; `src/services/task.service.ts` at 100% statements, 91.66% branches, 100% functions, 100% lines), and `npm run test:integration` (12/12 passed against `todoagent_test`).
  - Automated browser check at 360/768/1024/1440 px could not connect because Chrome remote debugging (`DevToolsActivePort`) was not active; user can check manually via `npm run dev`.
  - No `git commit` was run (user will commit manually).
- Previously completed **Phase 0 (Foundation)** and **Phase 1a (Classic CRUD backend)**.

## Open items for upcoming phases

- **Manual UI check (optional before Phase 1.5):** Run `npm run dev` and spot-check 360, 768, 1024, and 1440 px in both light and dark themes (or enable Chrome remote debugging via `chrome://inspect/#remote-debugging`).
- **Phase 1.5:** Decide rate-limit / daily-cap storage (DB table vs in-memory) in the Phase 1.5 plan.
- **Phase 2:** Verify the current Gemini model that supports tool calling and free-tier limits; set `AI_MODEL` in `.env.local`.
