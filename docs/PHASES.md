# Implementation Phases

Rules for the coding agent: work on **one phase at a time**. Show a plan first and wait for approval. When the "Done when" list is satisfied, summarize and stop. Tick the boxes as you go.

Requirement IDs refer to `SRS.md`. Structure refers to `ARCHITECTURE.md` section 4.

Overview:

| Phase | Name | Result |
|---|---|---|
| 0 | Foundation | Project runs, DB connected, tests run |
| 1a | Classic CRUD backend | Validation, repo, service, `/api/tasks*`, tests, `API.md` |
| 1b | Classic UI | Full TODO UI without any AI (`FR-UI-001` to `007`, `009`) |
| 1X | Optional extensions | Chosen extras only (`FR-EXT-001`, `FR-EXT-006` not in v1) |
| 1.5 | Google OAuth & rate limits | Auth.js Google sign-in, DB sessions, `/api/chat` limits |
| 2 | Model integration | Streaming chat with Gemini (default), no tools |
| 3a | Agent tools | Tools per SRS 4.4 (incl. bulk), envelope, validation, delete stubs |
| 3b | Agent loop and CLI | `MAX_AGENT_STEPS` loop, CLI trace, mocked-model loop tests |
| 4 | Chat panel and natural-language CRUD | Classic / Agent toggle and chat UI |
| 5a | Conversation backend | Persistent, isolated conversations, history window, and APIs |
| 5b | Conversation sidebar UI | Sidebar for new, switch, rename, and delete with confirmation |
| 6a | Confirmation flow and safety | `pending_actions`, single & bulk confirmations, `ConfirmationCard`, prompt safety |
| 6b | Trace, logs, evals and limits logging | `tool_call_logs`, `TracePanel`, evals runner, limits logging |
| 7 | Voice | Mic input and optional speak-back |
| 8 | Deployment | Vercel + hosted Postgres (no Dockerfile / vercel.json unless needed) |

---

## Phase 0: Foundation

**Goal:** a clean, running skeleton with database and tests.
**Covers:** NFR-PORT-001, NFR-MAINT-001, health endpoint.

- [x] Create Next.js app (App Router, TypeScript strict, Tailwind) with the folder structure from `ARCHITECTURE.md` (empty folders may contain a `.gitkeep`)
- [x] ESLint, Prettier, `typecheck` script; import-restriction rule for layer boundaries
- [x] `lib/env.ts` with Zod validation; `.env.example`; `.env.local` ignored by git
- [x] Create databases `todoagent_dev` and `todoagent_test` (documented in README)
- [x] Drizzle setup: `db/client.ts`, `db/schema.ts` with `tasks`, `drizzle.config.ts`
- [x] First migration generated and applied (`db:generate`, `db:migrate`, `db:migrate:test`)
- [x] `lib/errors.ts`, `lib/http.ts`, `lib/logger.ts`, `lib/current-user.ts`
- [x] `GET /api/health` returns app + database status
- [x] Vitest configured: `test`, `test:integration`; one sample test each
- [x] README: prerequisites, setup, scripts, versions table filled with the installed versions

**Done when:** `npm run dev` serves the app; `/api/health` shows DB connected; `lint`, `typecheck`, `test`, `test:integration` all pass.

---

## Phase 1a: Classic CRUD backend

**Goal:** complete, tested, user-scoped task CRUD backend and REST API with no UI and no AI.
**Covers:** FR-TASK-001 to 010, FR-TOOL-005 and FR-TOOL-006 (service level).

- [x] `validation/task.schema.ts` (create, update, list-query, bulk schemas)
- [x] `task.repository.ts` (all queries scoped by `user_id`; transactional bulk methods)
- [x] `task.service.ts` (create, list, getById, update, delete, complete, getPending, bulkCreate, bulkUpdate, bulkDelete)
- [x] Route handlers: `/api/tasks`, `/api/tasks/[id]`, `/api/tasks/[id]/complete`
- [x] Unit tests for the service (repository mocked), integration tests for the repository and routes against `todoagent_test`
- [x] Isolation test (FR-TASK-010) using two different user ids
- [x] `docs/API.md` created from the final endpoints

**Done when:** every FR-TASK acceptance criterion and service-level bulk requirement passes in tests; `lint`, `typecheck`, `test`, and `test:integration` pass; no UI or agent code exists yet.

---

## Phase 1b: Classic UI

**Goal:** a complete TODO UI that works with no AI, backed by Phase 1a APIs.
**Covers:** FR-UI-001 to 007, FR-UI-009.

- [x] UI: TaskList, TaskItem, TaskForm, TaskFilters with SWR; loading, empty, error states
- [x] Light/dark theme (default follows system preference; user can switch) using semantic tokens from `docs/DESIGN.md`
- [x] Delete confirmation dialog; overdue highlight; responsive layout

**Done when:** the UI can create, edit, filter, complete and delete tasks; light/dark theme works; no agent code exists yet.

---

## Phase 1X: Optional extensions (only if wanted)

Pick items from SRS section 4.9 (`FR-EXT`). `FR-EXT-001` (projects/tags) and `FR-EXT-006` (recurring tasks) are **not in v1**, and reminders are not planned for v1. Each chosen item needs: schema migration, service + API, UI, tests, and an update to the SRS table. Skip this phase entirely if you want to reach the agent sooner.

---

## Phase 1.5: Google OAuth

**Goal:** real user authentication with Google OAuth and a reusable per-user rate-limiter service.
**Covers:** FR-AUTH-001 to 007, FR-LIMIT-001 to 002 (service + tests only; wired to `POST /api/chat` in Phase 2, and `FR-LIMIT-003` chat cap-reached UI state in Phase 4 because `/api/chat` does not exist yet).

- [x] Install Auth.js (NextAuth v5) and the Drizzle adapter (per SRS D-6)
- [x] Migration: `users`, `accounts`, `sessions`, `verification_tokens`, `chat_usage_events` (`tasks.user_id` stays `text` matching Auth.js user id, default `'local-user'` dropped, no FK yet)
- [x] Configure Google provider only, database sessions, any Google account may sign in (`AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`)
- [x] `app/api/auth/[...nextauth]/route.ts`
- [x] Update `lib/current-user.ts` so `getCurrentUserId()` reads the real session; unauthenticated `/api/*` requests (except `/api/health` and `/api/auth/*`) return 401 `UNAUTHORIZED`
- [x] Sign-in page (`app/login/page.tsx`) with Google button, friendly failure message + retry; redirect unauthenticated app visitors to sign-in
- [x] Header account menu showing signed-in user's name/avatar (with initials fallback) and sign-out action
- [x] Per-user rate limit (`RATE_LIMIT_PER_MINUTE`) and daily message cap (`DAILY_MESSAGE_CAP`) as a reusable DB-backed service with transactional check-and-insert and old-row cleanup (to be wired to `POST /api/chat` in Phase 2; never applied to classic CRUD)
- [x] *(Moved to Phase 4)* Chat UI state for daily cap reached (disabled input with clear explanation; Classic mode keeps working)
- [x] Tests: two real users isolated, unauthenticated requests rejected with 401, sign-in redirect, rate limit / daily cap tests

**Done when:** Google sign-in/sign-out works end to end; unauthenticated API calls return 401; two real Google users cannot see each other's tasks; rate-limit and daily-cap service rules are verified (wiring to `/api/chat` happens in Phase 2).

---

## Phase 2: Model integration

**Goal:** talk to an LLM from the server with streaming. No tools yet.
**Covers:** FR-AGENT-001, 008, 011, 012.

- [x] Install AI SDK and `@ai-sdk/google` (plus `@ai-sdk/react`; optional Anthropic/OpenAI skipped until needed); checked docs for the installed version (`ai@7.1.18`)
- [x] `agent/model.ts` provider factory driven by `AI_PROVIDER` (`google` default, `anthropic`/`openai` return friendly `503 MODEL_UNAVAILABLE` until installed) and `AI_MODEL`
- [x] Verify the current Gemini model that supports tool calling and free-tier limits; document recommended `AI_MODEL` (`gemini-3.5-flash-lite`) in README (SRS D-4; developer sets `AI_MODEL` in `.env.local` after checking AI Studio live quota)
- [x] `agent/prompts.ts` with a basic system prompt including date, time, timezone, Hinglish/language rules, ambiguous-time guidance, and explicit Phase 2 no-tools honesty rule
- [x] `POST /api/chat` streaming response (no persistence yet; client sends untrusted messages validated by `chat.schema.ts`; Phase 1.5 rate limiter & daily cap wired)
- [x] Minimal temporary chat page at `/chat` to test streaming
- [x] Friendly error handling for missing key, provider failure, timeout
- [x] Tests with a mocked model (no network); one `tests/live` smoke test

**Done when:** the chat page streams a reply from the real model; tests with the mocked model pass; a missing or wrong key shows a friendly error and no secrets in logs.

---

## Phase 3a: Tools

**Goal:** implement all SRS 4.4 tools as thin, validated wrappers over `TaskService` with no agent loop, CLI, or UI yet.
**Covers:** FR-AGENT-002, FR-AGENT-007, FR-TOOL-001 to 003, FR-TOOL-005, FR-TOOL-006, FR-TOOL-007 (stub), FR-SAFE-006 (argument validation).

- [x] `agent/result.ts` (envelope helpers `ok()` / `fail()`, `runTool()` / `mapToolError()`), `agent/context.ts`
- [x] Shared tool validation schemas in `validation/task.schema.ts` (reusing existing schemas; `DEFAULT_TOOL_LIMIT = 50`, max 100)
- [x] Implement the 10 tools listed in `SRS.md` section 4.4 (single source of truth) in `agent/tools/*`, built by `buildTaskTools(ctx)`; `userId` injected, never in schemas
- [x] `getAllTasks` and `getPendingTasks` apply default limit (50), max (100), and return `truncated` (and `total` if cheap)
- [x] `deleteTask` and `bulkDeleteTasks` temporarily return `confirmation_required` without deleting (full flow in Phase 6); `bulkDeleteTasks` checks unique ids and returns `NOT_FOUND` listing all missing ids with no partial result
- [x] Tool descriptions written for the model (when to use, argument meaning, ISO 8601 date format, search-first workflow)
- [x] Tests: each tool via `execute` (success, `NOT_FOUND`, invalid args, bulk > 50 rejected), `updateTask` requires >= 1 field and `dueDate: null` clears, `deleteTask`/`bulkDeleteTasks` leave data untouched, no `userId` in schemas, no `repositories`/`db` imports, tool list matches SRS 4.4

**Done when:** all 10 tools are implemented and verified with deterministic tests (unit + integration where needed); `lint`, `typecheck`, `test`, `test:coverage`, and `test:integration` all pass.

---

## Phase 3b: Agent loop and CLI

**Goal:** the model selects and executes tools in a bounded loop; you can watch every step in the terminal.
**Covers:** FR-AGENT-003 to 006.

- [x] Step limit via `MAX_AGENT_STEPS` in `agent/run-agent.ts`
- [x] `scripts/agent-cli.ts`: run a prompt in the terminal and print every step (model text, tool name, arguments, result, final answer)
- [x] Mocked-model scenarios for single tool, two sequential tools, parallel tools, tool error, invalid tool input rejected by SDK before `execute`, and step limit

**Done when:** from the CLI, "add task buy milk tomorrow 5pm" creates a task and prints the full tool trace; "complete the milk task" finds it by search then completes it; bulk create/update work transactionally; delete and bulk delete return `confirmation_required`; all deterministic tests pass.

---

## Phase 4: Chat panel and natural-language CRUD

**Goal:** manage tasks by chatting in the real UI.
**Covers:** FR-UI-008, FR-CHAT-001 to 003, 006, FR-AGENT-009.

- [x] Single-page layout with a **Classic / Agent** mode toggle, one mode visible at a time (same layout on mobile)
- [x] `useChat` integration: streaming text, stop button, retry on error
- [x] ToolCallCard for each tool call (name, arguments, status, result summary)
- [x] Revalidate the task list when switching back from Agent mode to Classic mode so agent changes show up
- [x] Hinglish check: test prompts in English and Hinglish, including ambiguous times like `"5 baje"`
- [x] Component tests for mode toggle, message rendering, and tool-call rendering

**Done when:** typing "kal 5 baje milk lana add kar" in Agent mode shows a tool card (or asks AM/PM when unclear), and switching back to Classic mode shows the new task without a manual refresh; errors show friendly messages.

---

## Phase 5a: Conversation backend

**Goal:** persistent, isolated conversations, server-owned history, and safe history window (no sidebar UI yet).
**Covers:** FR-CONV-001 to 007 (backend/API), FR-AGENT-001.

- [x] Fix flaky parallel integration test collision (`fileParallelism: false` in `vitest.integration.config.ts`)
- [x] Migration: `conversations`, `messages` (`parts` JSONB, `role` enum `user`/`assistant`, `ON DELETE CASCADE`)
- [x] `conversation.repository.ts`, `conversation.service.ts` (create, list newest activity first with default limit 50, get with messages, rename, delete, append messages, title from first message)
- [x] Endpoints: `/api/conversations` (`GET`, `POST`), `/api/conversations/[id]` (`GET`, `PATCH`, `DELETE`)
- [x] `/api/chat` takes `{ conversationId?, message }` (rate limit before create), loads history from DB, stores user and assistant messages (with tool parts and early-stop/error note so no consecutive user turns occur)
- [x] History window (`MAX_HISTORY_MESSAGES`) never splits a tool call from its tool result
- [x] Minimal `ChatPanel` transport update to send only `{ conversationId?, message }` and capture `x-conversation-id`
- [x] Tests: follow-up context, two conversations stay separate, other user's conversation id rejected, cascade delete, history window, persisted tool parts round trip, rate limit before create, early-end persistence

**Done when:** follow-up messages work via DB-persisted history; client-sent history is rejected; all tests pass serially on `todoagent_test`.

---

## Phase 5b: Conversation sidebar UI

**Goal:** conversation sidebar UI for managing persistent conversations.
**Covers:** FR-CHAT-005, FR-CONV-007 (UI delete confirmation).

- [x] Sidebar: new, switch, rename, delete (with confirmation)
- [x] Load selected conversation history on switch and reload
- [x] Component tests for sidebar and delete confirmation

**Done when:** users can create, switch, rename, and delete conversations from the UI; reload keeps history; a second conversation has no knowledge of the first.

---

## Phase 6a: Confirmation flow and safety

**Goal:** enforce destructive-action safety in code with `pending_actions` and interactive user confirmation.
**Covers:** FR-SAFE-001 to 006, FR-AGENT-010, FR-TOOL-007, FR-CHAT-007.

- [x] Migration: `pending_actions` (`id`, `user_id`, `conversation_id`, `action_type`, `payload`, `status`, `created_at`, `expires_at`, `resolved_at`)
- [x] `confirmation.repository.ts` and `confirmation.service.ts` (per-user pending cap, lazy expiry, single-use atomic `PENDING -> CONFIRMED`/`CANCELLED` in one transaction with task delete/bulkDelete)
- [x] `deleteTask` and `bulkDeleteTasks` create a `pending_actions` row (never delete) and store `ctx.conversationId`
- [x] Endpoints: `GET /api/confirmations/[id]`, `POST /api/confirmations/[id]/confirm`, `POST /api/confirmations/[id]/cancel` (not counted by chat rate limiter)
- [x] `ConfirmationCard` UI (`DESIGN.md` 4.8) replacing temporary Phase 4 note, hydrating status on reload, posting fixed status/count follow-up message (no task titles, soft-handling 429)
- [x] System prompt updated: remove temporary Classic-mode wording, direct users to Confirm button, add clarifying-question rules (`FR-AGENT-010`)
- [x] Tests: `FR-SAFE-001` to `004`, expiry, reuse, foreign 404, concurrent double confirm, pending cap, bulk all-or-nothing, already-gone tasks, cancel keeps data, `conversationId` stored, 429 follow-up handling, `ConfirmationCard` keyboard/mobile tests
- [x] Review SDK tool-approval as an alternative to `pending_actions`; record outcome as ADR (`docs/adr/0001-pending-actions-over-sdk-tool-approval.md`)
- [x] Fix (manual testing bug): `cancelPendingAction` harm-reducing tool (`FR-TOOL-008`), prompt rule to cancel via tool and never claim cancelled without `ok: true`, and `ConfirmationCard` refresh on `cancelPendingAction` result / tab focus

**Done when:** the model cannot delete anything without a user click; pending actions expire, are single-use, user-bound, and capped; injection, honesty, and confirmation UI tests pass.

---

## Phase 6b: Trace, logs, evals and limits logging

**Goal:** full observability, eval suite, and limit enforcement logging.
**Covers:** FR-TOOL-004, FR-CHAT-004, NFR-COST-001, NFR-OBS-001.

- [x] Migration: `tool_call_logs` (plus nullable `messages.metadata` jsonb for run summary/tokens)
- [x] Multi-step scenarios work: "set all overdue tasks to high priority", "complete all tasks about shopping"
- [x] Tool call logging and a TracePanel (steps, arguments, results, duration, token usage)
- [x] `docs/EVALS.md` and `tests/evals` with 30 to 50 cases (36 cases; prompt, expected tools, expected final state); runner prints a pass rate (include: "user says no after `confirmation_required`: the final reply may claim cancellation only if `cancelPendingAction` returned `ok: true`")
- [x] Limits enforced and logged: steps, history, output tokens

**Done when:** evals reach the agreed pass rate (set a number with the developer, for example 90%); trace view shows a full multi-step run.

---

## Phase 7: Voice

**Goal:** browser-based voice output (7a) and mic input (7b) with zero paid services or backend changes.
**Covers:** FR-VOICE-001 to 004.

### Phase 7a: Text-to-speech (complete)
- [x] Pure `markdownToSpeechText` stripper and `chunkSpeechText` chunker (`src/lib/speech-text.ts`)
- [x] Safe `localStorage` voice settings (`src/lib/voice-settings.ts`, `try/catch`, no `autoSend` field) with `en-IN` + local-first voice ranking
- [x] `useSpeechSynthesis` hook lifted above QA-17 slots in `ChatPanel` (single queue, async `voiceschanged`, `runId` guard, StrictMode-safe, stop on send/switch/delete/hide/pagehide/unmount)
- [x] `VoiceSettingsPopover` (Voice picker with `"online"` label for `localService === false`, privacy note, speed selector, auto-read default OFF) and per-message speaker button (44px mobile target, text parts only, disabled tooltip when unsupported)
- [x] Unit & StrictMode component tests (`speech-text`, `voice-settings`, `use-speech-synthesis`, QA-17 hidden-slot suppression)

### Phase 7b: Mic input (complete)
- [x] `VoiceButton` using browser `SpeechRecognition` / `webkitSpeechRecognition`; language setting (`en-IN`, `hi-IN`)
- [x] Transcript only fills the chat input — no auto-send (user always reviews and presses Send)
- [x] One-time privacy notice before first mic use and plain-English error messages (`not-allowed`, `no-speech`, `network`, `aborted`)
- [x] Unsupported-browser fallback (disabled control with clear tooltip)
- [x] Manual test notes for Hinglish accuracy in README

**Done when:** speaking a task instruction fills the chat input and works end to end in Chrome or Edge; assistant replies can be read aloud cleanly; unsupported browsers degrade gracefully.

---

## Phase 8: Deployment

**Goal:** deploy the app and database to hosted infrastructure.
- [ ] Deploy Next.js app to Vercel (no Dockerfile and no `vercel.json` unless later proven necessary)
- [ ] Provision hosted PostgreSQL (such as Neon or Supabase); use pooled connection string for runtime and direct connection for migrations
- [ ] Set production environment variables in Vercel secret store (separate production Gemini key, `AUTH_SECRET`, `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`)
- [ ] Configure Google OAuth redirect URI for the Vercel production URL
- [ ] Run migrations against production database and verify `/api/health`, sign-in, Classic CRUD, and Agent chat
- [ ] Review remaining deployment items in `docs/SECURITY.md` section 7
