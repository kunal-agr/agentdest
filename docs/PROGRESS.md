# Progress

Mirrors the phase and checklist status in `docs/PHASES.md`.
Update this file at the end of every session (`bye boss`).

## Overview

| Phase | Name | Status |
|---|---|---|
| 0 | Foundation | Complete |
| 1a | Classic CRUD backend | Complete |
| 1b | Classic UI | Complete |
| 1X | Optional extensions | Not started (optional) |
| 1.5 | Google OAuth & rate limits | Complete |
| 2 | Model integration | Complete |
| 3a | Agent tools | Complete |
| 3b | Agent loop and CLI | Complete |
| 4 | Chat panel and natural-language CRUD | Complete |
| 5a | Conversation backend | Complete |
| 5b | Conversation sidebar UI | Complete |
| 6a | Confirmation flow and safety | Complete |
| 6b | Trace, logs, evals and limits logging | Complete |
| 7 | Voice | Not started |
| 8 | Deployment | Not started |

## Notes

- **Phase 0 complete:** All checklist items in `docs/PHASES.md` are ticked (`[x]`).
- **Phase 1a complete:** All Phase 1a checklist items in `docs/PHASES.md` are ticked (`[x]`).
- **Phase 1b complete:** All Phase 1b checklist items in `docs/PHASES.md` are ticked (`[x]`).
- **Phase 1.5 complete:** All Phase 1.5 checklist items in `docs/PHASES.md` are ticked (`[x]`), including the `FR-LIMIT-003` chat cap-reached UI item completed in Phase 4.
- **Phase 2 complete:** All Phase 2 checklist items in `docs/PHASES.md` are ticked (`[x]`). Streaming `POST /api/chat`, `agent/model.ts`, `agent/prompts.ts`, `agent/run-agent.ts`, `chat.schema.ts`, temporary `/chat` page, rate-limit wiring, mocked tests, and manual `tests/live/chat.smoke.test.ts` are all in place.
- **Phase 3a complete:** All Phase 3a checklist items in `docs/PHASES.md` are ticked (`[x]`). All 10 SRS §4.4 tools, `agent/context.ts`, `agent/result.ts`, shared tool validation schemas, delete confirmation stubs, and unit/integration tests are in place.
- **Phase 3b complete:** All Phase 3b checklist items in `docs/PHASES.md` are ticked (`[x]`). Bounded `MAX_AGENT_STEPS` loop (`isStepCount`), parallel tool calls, step-limit notice, updated system prompt, Option A `/api/chat` tool wiring, `scripts/agent-cli.ts` (`npm run agent:cli`), `assertDevDatabase` guard, and mocked-model tests are all in place.
- **Phase 4 complete:** All Phase 4 checklist items in `docs/PHASES.md` are ticked (`[x]`). Single-page `Classic` / `Agent` toggle (`WorkspaceShell`, `ModeToggle` persisted in `localStorage`), `ChatPanel` (`useChat`, safe `MarkdownMessage` via `react-markdown@10.1.0`, `ToolCallCard`, bounded `h-dvh` auto-scroll container + pure `scroll.ts` helpers, status-only `aria-live`, `429 DAILY_CAP` UI state), temporary Phase 4 delete prompt wording, `/chat` redirect to `/`, manual Hinglish prompts in `README.md`, and 10 real-`UIMessage` component tests are all in place.
- **Phase 5 split:** Split Phase 5 into **Phase 5a (Conversation backend)** and **Phase 5b (Conversation sidebar UI)** to keep backend persistence and UI sidebar sessions focused.
- **Phase 5a complete:** All Phase 5a checklist items in `docs/PHASES.md` are ticked (`[x]`). Serial integration tests (`fileParallelism: false`), `conversations` & `messages` migration (`0002_cute_terrax.sql`), `conversation.repository.ts`, `conversation.service.ts`, `/api/conversations*` (default limit 50, newest activity first), `/api/chat` strict `{ conversationId?, message }` contract (rate limit before create, early-stop/error assistant note persistence, `x-conversation-id`), safe history window (`trimMessagesSafely`), minimal `ChatPanel` transport update, and unit/integration/agent tests are all in place.
- **Phase 5b complete:** All Phase 5b checklist items in `docs/PHASES.md` are ticked (`[x]`). `formatRelativeDate` (`APP_TIMEZONE`), `conversations-api.ts`, `ConversationSidebar` (desktop 260px + mobile drawer, overflow menu keyboard nav, inline rename), `DeleteConversationDialog` (Cancel first), keyed `ConversationChat` isolation, per-user `dailyCap` persistence across New chat, StrictMode transport lifecycle fix (`activate()` / `dispose()`, normal `Error`, visible client-side send error + Retry), shared `<StrictMode>` test render helper (`tests/unit/render.tsx`), and 10 sidebar/regression tests are all in place.
- **Phase 6 split:** Split Phase 6 into **Phase 6a (Confirmation flow and safety)** and **Phase 6b (Trace, logs, evals and limits logging)**.
- **Phase 6a complete:** All Phase 6a checklist items in `docs/PHASES.md` are ticked (`[x]`). `pending_actions` migration (`0003_tiresome_betty_ross.sql`), `confirmation.repository.ts`, `confirmation.service.ts` (10-min TTL, lazy expiry, per-user cap 20, single-use atomic tx with `taskService.delete`/`bulkDelete`), `GET/confirm/cancel /api/confirmations/[id]` (non-rate-limited), `cancelPendingAction` harm-reducing tool (`FR-TOOL-008`, 11 tools total, no confirm tool), `ConfirmationCard` UI (hydrates on reload, refreshes on `cancelPendingAction` / window focus, bulk list + `and N more`, Cancel first on mobile, fixed status/count follow-up with soft 429 handling), Phase 6a prompt + `FR-AGENT-010` clarifying-question rules, ADR `0001`, and unit/integration/component/regression tests are all in place.
- **Phase 6b complete:** All Phase 6b checklist items in `docs/PHASES.md` are ticked (`[x]`). `tool_call_logs` + nullable `messages.metadata` migration (`0004_lush_umar.sql`), `tool-call-log.repository.ts`, `tool-call-log.service.ts` (`ON DELETE CASCADE`, 90-day retention helper), `ToolCallRecorder` (`src/agent/recorder.ts`), structured token/limit logging in `run-agent.ts`, best-effort recording in `POST /api/chat`, `GET /api/messages/[id]/trace`, `TracePanel` UI (plain text + truncation/Show more), multi-step workflow + recorder tests, `docs/EVALS.md` & `tests/evals/` (36 cases, manual `npm run eval`, 90% target, throttling + backoff), and trace unit/integration/component tests are all in place.
- **QA pass (2026-12-24):** Report-only browser QA logged in `docs/QA_REPORT.md`.
- **QA Batch A complete:** `QA-01`, `QA-04`, `QA-05`, `QA-07`, `QA-08` marked `Fixed` in `docs/QA_REPORT.md`. Added shared `useSubmitGuard`, server-side concurrent `/api/chat` guard (`appendUserMessageIfIdle`), strict idempotent `cancelPendingAction` (`ALREADY_CONFIRMED` / `CONFIRMATION_EXPIRED`), prompt rules for resolved follow-ups & `"remember X"`, `ToolCallCard` header status sync (`Checking…` → server status), unit/component/integration tests, and 2 new eval cases. Verified passing: `npm run lint` (0 errors, 0 warnings), `npm run typecheck` (0 errors), `npm run test` (19 files, 168/168), `npm run test:integration` (10 files, 40/40 on `todoagent_test`).
- **QA Batches B & C complete:** `QA-02`, `QA-03`, `QA-06`, `QA-09`, `QA-13 (UI)`, `QA-10`, `QA-11`, `QA-12` marked `Fixed` in `docs/QA_REPORT.md`. Compact mobile header (`ThemeToggle` cycling button `<sm`), scrollable `TaskFormDialog` with sticky footer (`360×400`), `44px` mobile touch targets, hidden filter scrollbar + right-edge fade (`.no-scrollbar`), `ToolCallCard` wrap + `ChatPanel` gutter + stale `aria-live` clear, `src/app/icon.svg`, `300ms` search debounce + `AbortController`, and `Overdue → Any date` status restore. Verified in browser across `360×800`, `390×844`, `360×400`, `800×360` (Light & Dark); `npm run lint`, `npm run typecheck`, `npm run test` (`174/174`), `npm run build` (`○ /icon.svg`), and `npm run test:integration` (`39/40`; 1 pre-existing timing flake in `chat-concurrency.test.ts`).
- **FR-LIMIT-001 to 003 split:** Reusable DB-backed limiter service + tests completed in Phase 1.5; wired to `POST /api/chat` in Phase 2; safe `details: { reason, retryAfterSeconds, resetAt }` and chat cap-reached UI state (`FR-LIMIT-003`) completed in Phase 4.
- Verified passing (Phase 6a): `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, `npm run test:coverage` (14 files, 137/137; `confirmation.service.ts` 96.51% lines, `conversation.service.ts` 82.1% lines, `task.service.ts` 100% lines / 91.66% branches, all services 90.99% lines), and `npm run test:integration` (8 files, 34/34 serially against `todoagent_test`).
- `npm run test:live` was run once by the user and passed (1 live smoke test streamed a real reply).
