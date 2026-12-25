# Repository Guide

Folder structure and what each file does. Keep this updated as files are added or moved.

## Current structure

```
todo-agent/
├── .env.example                      Environment variable names and safe defaults (no secrets)
├── .gitignore                        Ignores node_modules, .next, coverage, .env* (except .env.example), build output
├── .prettierignore                   Paths skipped by Prettier
├── .prettierrc                       Prettier formatting settings
├── AGENTS.md                         Rules for AI coding agents, session protocol, stable-only exception, strict secrets rules
├── README.md                         Setup instructions, scripts, exact installed versions, status
├── drizzle.config.ts                 Drizzle Kit config (explicitly loads .env.local via dotenv)
├── eslint.config.mjs                 ESLint flat config + layer-boundary no-restricted-imports rules (ignores coverage/**)
├── next.config.ts                    Next.js configuration
├── package.json                      Dependencies (incl. pinned next-auth@5.0.0-beta.32) and Windows-safe npm scripts
├── postcss.config.mjs                PostCSS config with @tailwindcss/postcss (Tailwind v4)
├── tsconfig.json                     Strict TypeScript config with @/* -> ./src/*
├── vitest.config.ts                  Unit/component/agent tests + v8 coverage (80% lines threshold on src/services/**)
├── vitest.integration.config.ts      Integration tests config (fileParallelism: false, setup.ts against DATABASE_URL_TEST)
├── vitest.live.config.ts             Manual live model smoke tests config (tests/live/**)
├── drizzle/
│   ├── 0000_skinny_hellcat.sql       Initial migration: tasks table, task_priority enum, 2 indexes
│   ├── 0001_unknown_wither.sql       Phase 1.5: Auth.js tables, chat_usage_events, DROP DEFAULT on tasks.user_id
│   ├── 0002_cute_terrax.sql          Phase 5a: message_role enum, conversations, messages (JSONB parts, ON DELETE CASCADE)
│   ├── 0003_tiresome_betty_ross.sql  Phase 6a: pending_action_status enum, pending_actions (user_id, conversation_id, payload)
│   ├── 0004_lush_umar.sql            Phase 6b: tool_call_status enum, tool_call_logs (FK cascade), nullable messages.metadata jsonb
│   └── 0005_smart_the_hand.sql       Phase 8 security hardening: additive ALTER TYPE pending_action_status ADD VALUE 'STALE'
├── scripts/
│   ├── agent-cli.ts                  CLI runner against todoagent_dev (--user <users.id>, full step trace & tokens)
│   └── migrate-test.ts               Loads .env.local, guards against todoagent_dev, migrates DATABASE_URL_TEST
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/[...nextauth]/route.ts  Auth.js Google OAuth handlers (GET/POST, lazy init)
│   │   │   ├── chat/route.ts         POST /api/chat (auth, validate, model config, rate limit, DB history/persistence, SSE stream)
│   │   │   ├── confirmations/[id]/
│   │   │   │   ├── route.ts          GET /api/confirmations/:id (user-bound status lookup, lazy expiry, non-rate-limited)
│   │   │   │   ├── confirm/route.ts  POST /api/confirmations/:id/confirm (atomic confirm + delete)
│   │   │   │   └── cancel/route.ts   POST /api/confirmations/:id/cancel (atomic cancel)
│   │   │   ├── conversations/
│   │   │   │   ├── route.ts          GET /api/conversations (newest first, limit 50), POST /api/conversations
│   │   │   │   └── [id]/route.ts     GET/PATCH/DELETE /api/conversations/:id
│   │   │   ├── health/route.ts       GET /api/health (returns app + database connectivity status)
│   │   │   ├── messages/[id]/trace/route.ts  GET /api/messages/:id/trace (user-bound trace + run metadata, 404 foreign/missing)
│   │   │   └── tasks/
│   │   │       ├── route.ts          GET /api/tasks (list/filter/sort), POST /api/tasks (create)
│   │   │       └── [id]/
│   │   │           ├── route.ts      GET/PATCH/DELETE /api/tasks/:id
│   │   │           └── complete/route.ts  POST /api/tasks/:id/complete (idempotent)
│   │   ├── chat/page.tsx             Redirects legacy /chat route to / (unified workspace)
│   │   ├── login/page.tsx            Google sign-in page (redirects signed-in users to /, maps auth errors)
│   │   ├── globals.css               Tailwind v4 @import + DESIGN.md CSS variables (incl. --danger-ink, --google-*, .no-scrollbar)
│   │   ├── icon.svg                  Night Shift lime-on-near-black SVG favicon (QA-10)
│   │   ├── layout.tsx                Root layout loading fonts + static THEME_BOOTSTRAP_SCRIPT
│   │   └── page.tsx                  Dynamic Server Component: auth guard (/login redirect) + APP_TIMEZONE -> WorkspaceShell
│   ├── db/
│   │   ├── client.ts                 Lazy Drizzle + pg Pool client, health check, pool close helper
│   │   ├── schema.ts                 Drizzle schema (tasks, users, accounts, sessions, verification_tokens, chat_usage_events, conversations, messages)
│   │   └── url.ts                    resolveDatabaseUrl(), assertNotDevDatabase(), assertDevDatabase() guards
│   ├── lib/
│   │   ├── auth.ts                   Lazy Auth.js v5 config (DrizzleAdapter, Google provider, DB sessions)
│   │   ├── current-user.ts           getCurrentUser() and getCurrentUserId() (throws 401 UNAUTHORIZED when signed out)
│   │   ├── confirmations-api.ts      Client helpers for /api/confirmations* + fixed status/count follow-up template
│   │   ├── conversations-api.ts      Client fetch helpers for /api/conversations* (reuses ApiError, getFriendlyErrorMessage)
│   │   ├── dates.ts                  APP_TIMEZONE-aware date range, overdue, datetime-local, due-date, and relative-date helpers
│   │   ├── env.ts                    Zod-validated environment parser with cached getEnv()
│   │   ├── errors.ts                 AppError and HTTP-mapped subclasses
│   │   ├── http.ts                   handleRoute(), mapErrorToResponse(), parseJsonBody()
│   │   ├── logger.ts                 Structured JSON logger respecting LOG_LEVEL
│   │   ├── rate-limit.ts             DB-backed RateLimiter & DrizzleRateLimitStore (advisory lock, cleanup)
│   │   ├── speech-text.ts            Pure markdownToSpeechText stripper and chunkSpeechText (<=180 chars) for TTS (Phase 7a)
│   │   ├── tasks-api.ts              Client fetch helpers for /api/tasks* and ApiError parsing (TaskDto without userId)
│   │   ├── theme.ts                  Constant THEME_BOOTSTRAP_SCRIPT and safe localStorage theme helpers
│   │   ├── trace-api.ts              Client fetch helper for GET /api/messages/:id/trace
│   │   ├── use-submit-guard.ts       Shared synchronous ref-based submit guard hook (QA-01, QA-04, QA-07)
│   │   └── voice-settings.ts         Cached localStorage voice settings (no autoSend) + en-IN/local-first voice ranking (Phase 7a)
│   ├── agent/
│   │   ├── context.ts                AgentContext { userId, conversationId?, now, timezone }
│   │   ├── model.ts                  Provider factory (AI_PROVIDER, AI_MODEL); @ai-sdk/google only, 503 otherwise
│   │   ├── prompts.ts                System prompt (date/time/timezone, tool/search/confirmation/injection/Hinglish rules)
│   │   ├── recorder.ts               ToolCallRecorder (wraps execute for durationMs, merges tool-error/invalid args)
│   │   ├── result.ts                 ToolResult envelope helpers ok(), fail(), formatZodError(), mapToolError(), runTool()
│   │   ├── run-agent.ts              Bounded agent loop (runAgentStream + runAgentText, isStepCount, step-limit notice, sanitized errors)
│   │   └── tools/
│   │       ├── index.ts              TASK_TOOL_NAMES and buildTaskTools(ctx, service)
│   │       ├── create-task.ts        createTask tool -> taskService.create
│   │       ├── get-all-tasks.ts      getAllTasks tool (default 50, max 100, truncated/total)
│   │       ├── get-task-by-id.ts     getTaskById tool -> taskService.getById
│   │       ├── update-task.ts        updateTask tool (>=1 field, dueDate null clears)
│   │       ├── delete-task.ts        deleteTask stub (confirmation_required, never deletes)
│   │       ├── complete-task.ts      completeTask tool -> taskService.complete
│   │       ├── get-pending-tasks.ts  getPendingTasks tool (default 50, max 100, truncated/total)
│   │       ├── bulk-create-tasks.ts  bulkCreateTasks tool (max 50, atomic)
│   │       ├── bulk-update-tasks.ts  bulkUpdateTasks tool (max 50, atomic)
│   │       └── bulk-delete-tasks.ts  bulkDeleteTasks stub (unique ids, all-or-nothing NOT_FOUND, never deletes)
│   │       └── cancel-pending-action.ts cancelPendingAction tool (harm-reducing cancel only; no confirm tool)
│   ├── components/
│   │   ├── WorkspaceShell.tsx        Single-page Classic/Agent shell (useSyncExternalStore mode, keeps both mounted, SWR revalidation)
│   │   ├── auth/
│   │   │   └── LoginCard.tsx         Minimal Google sign-in card w/ official G mark, loading, error + retry
│   │   ├── chat/
│   │   │   ├── ChatPanel.tsx         Keyed ConversationChat + sidebar host (StrictMode-safe transport, soft 429 on confirm follow-ups)
│   │   │   ├── ConfirmationCard.tsx  Interactive Confirm/Cancel card (hydrates status, bulk preview, Cancel-first mobile)
│   │   │   ├── ConversationSidebar.tsx Desktop 260px sidebar + mobile slide-over drawer (overflow menu keyboard nav, inline rename)
│   │   │   ├── DeleteConversationDialog.tsx Cancel-first delete confirmation dialog (reuses Dialog.tsx)
│   │   │   ├── MarkdownMessage.tsx   Safe react-markdown renderer (no plugins, no img, http/https links only, no dangerouslySetInnerHTML)
│   │   │   ├── MicPrivacyDialog.tsx  One-time privacy notice dialog before first mic use (Cancel-first, persists micNoticeAccepted) (Phase 7b)
│   │   │   ├── ToolCallCard.tsx      Expandable tool card (running/completed/failed, renders ConfirmationCard for delete confirmations)
│   │   │   ├── TracePanel.tsx        Collapsible per-message trace panel (plain-text JSON, 240-char truncate + Show more)
│   │   │   ├── VoiceButton.tsx       Mic toggle button (44px mobile target, pulsing stop, disabled tooltip when unsupported) (Phase 7b)
│   │   │   ├── VoiceSettingsPopover.tsx TTS & mic settings popover (voice w/ online label, speed, auto-read OFF, en-IN/hi-IN mic lang) (Phase 7a/7b)
│   │   │   ├── scroll.ts             Pure auto-scroll helpers (isNearBottom, shouldAutoScrollToBottom)
│   │   │   ├── useSpeechRecognition.ts Web Speech STT hook (strict types, runId guard, StrictMode-safe, plain-English errors) (Phase 7b)
│   │   │   └── useSpeechSynthesis.ts Web Speech TTS hook (async voices, runId guard, StrictMode-safe, stop lifecycle) (Phase 7a)
│   │   ├── tasks/
│   │   │   ├── DeleteConfirmDialog.tsx  Cancel-first delete dialog (initial focus on Cancel)
│   │   │   ├── QuickAddForm.tsx      Inline quick-add form preserving input on error
│   │   │   ├── TaskFilters.tsx       Search w/ clear, sort select, scrollable status/priority/due chips
│   │   │   ├── TaskFormDialog.tsx    Create/edit dialog with APP_TIMEZONE datetime-local conversion
│   │   │   ├── TaskItem.tsx          Task row: checkbox, priority dot+label, due date, Overdue indicator
│   │   │   ├── TaskList.tsx          Skeletons, empty, empty-filter + Clear filters, error + Retry
│   │   │   └── TaskWorkspace.tsx     SWR-backed Classic UI orchestrator and action error banner
│   │   └── ui/
│   │       ├── AccountMenu.tsx       Circular avatar w/ initials fallback, keyboard menu, Sign out
│   │       ├── AppHeader.tsx         64px header w/ logo, ModeToggle slot, ThemeToggle, AccountMenu
│   │       ├── Badge.tsx             PriorityBadge (dot + text label)
│   │       ├── Button.tsx            Token-based button variants (primary, secondary, danger, ghost)
│   │       ├── Dialog.tsx            Native <dialog> wrapper (centered desktop / bottom-sheet mobile)
│   │       ├── ModeToggle.tsx        Classic/Agent segmented toggle (aria-pressed, arrow keys, localStorage helpers)
│   │       └── ThemeToggle.tsx       System/Light/Dark toggle via useSyncExternalStore
│   ├── repositories/
│   │   ├── confirmation.repository.ts ConfirmationRepository interface + Drizzle impl (lazy expiry, atomic claim, tx runner)
│   │   ├── conversation.repository.ts ConversationRepository interface + Drizzle impl (user_id scoped, atomic append + updated_at)
│   │   ├── task.repository.ts        TaskRepository interface + Drizzle implementation (user_id scoped, optional tx on delete/bulkDelete)
│   │   └── tool-call-log.repository.ts ToolCallLogRepository interface + Drizzle impl (insertMany, findByMessageId, deleteOlderThan)
│   ├── services/
│   │   ├── confirmation.service.ts   ConfirmationService (10-min TTL, cap 20, atomic confirm+delete, lazy expiry)
│   │   ├── conversation.service.ts   ConversationService, deriveTitleFromMessage, sanitizeMessagePartsForModel, trimMessagesSafely
│   │   ├── task.service.ts           TaskService (CRUD, getPending, bulkCreate, bulkUpdate, bulkDelete; TaskDto omits userId)
│   │   └── tool-call-log.service.ts  ToolCallLogService (recordRun, getTraceForMessage, cleanupOldLogs 90d default)
│   └── validation/
│       ├── chat.schema.ts            Strict { conversationId?, message } schema (rejects client history/userId)
│       ├── confirmation.schema.ts    UUID, action type, status, and payload schemas
│       ├── conversation.schema.ts    UUID, create, rename, and list pagination (default limit 50, max 100) schemas
│       ├── task.schema.ts            Shared Zod v4 schemas (CRUD, query, bulk max 50, tool limits/wrappers)
│       └── trace.schema.ts           UUID param schema for GET /api/messages/:id/trace
├── tests/
│   ├── agent/
│   │   ├── chat.route.test.ts        Mocked-model streaming route tests (auth, 400/429/503, session userId tools, UIMessage round-trip, leak checks)
│   │   ├── model-and-prompts.test.ts Model factory, system prompt rules, chatRequestSchema unit tests
│   │   ├── run-agent.test.ts         12 mocked-model agent loop tests (single/seq/parallel, errors, step limit, SDK validation, injection, CLI guards)
│   │   └── tools.test.ts             21 deterministic tests for all 10 tools, schemas, imports, limits, delete stubs
│   ├── evals/
│   │   ├── cases.json                36 eval cases (English/Hinglish dates, bulk workflows, ambiguous, confirmations, injection, honesty)
│   │   └── runner.ts                 Manual eval runner (`npm run eval`, todoagent_test guard, throttle + backoff, --limit/--case)
│   ├── live/
│   │   └── chat.smoke.test.ts        Manual real-model smoke test (`npm run test:live`)
│   ├── integration/
│   │   ├── chat-concurrency.test.ts  Concurrent POST /api/chat (409), abort tail recovery, and stale-tail self-heal tests
│   │   ├── confirmations.test.ts     End-to-end confirmation tests (FR-SAFE-001/002, expiry, reuse, 404, concurrency, cap, bulk)
│   │   ├── conversation.repository.test.ts  Repo tests: isolation, updated_at ordering, JSONB tool round trip, cascade delete
│   │   ├── conversations.api.test.ts Route tests: 401, CRUD, cascade delete, two-user 404 isolation, invalid UUID 400
│   │   ├── health.test.ts            Integration test verifying /api/health + tasks query on todoagent_test
│   │   ├── rate-limit.test.ts        DB rate limiter concurrency (advisory lock) and cleanup tests
│   │   ├── setup.ts                  Loads .env.local, enforces assertNotDevDatabase(), sets DATABASE_URL
│   │   ├── task.repository.test.ts   Repo tests: isolation, LIKE escaping, sorting, bulk rollback
│   │   ├── tasks.api.test.ts         Route tests: 401 unauthenticated, two-user isolation, CRUD, no userId in DTO
│   │   ├── tool-call-logs.test.ts    Repo + GET /api/messages/[id]/trace tests (ordering, 404/400/401, cascade, retention)
│   │   └── tools.integration.test.ts Tool integration tests: bulkUpdate rollback, delete stubs leave DB untouched
│   └── unit/
│       ├── auth-and-rate-limit.test.tsx  Auth helpers, HomePage redirect, LoginCard, AccountMenu, RateLimiter unit tests (incl. details shape)
│       ├── chat-components.test.tsx  ChatPanel, ToolCallCard, MarkdownMessage, ModeToggle, WorkspaceShell, scroll helpers (real UIMessage shapes)
│       ├── confirmation-card.test.tsx ConfirmationCard (single/bulk, Cancel-first, reload hydration, soft 429 follow-up)
│       ├── confirmation.service.test.ts Unit tests for ConfirmationService (TTL, cap, already-gone, conflict mapping)
│       ├── conversation-sidebar.test.tsx Sidebar, drawer keyboard nav, rename/delete, late stream isolation, StrictMode & Retry tests
│       ├── conversation.service.test.ts Unit tests: title truncation, safe history window, incomplete tool stripping, NotFoundError
│       ├── dates.test.ts             Unit tests for APP_TIMEZONE date helpers (incl. DST)
│       ├── foundation.test.ts        Unit tests for env parsing, todoagent_dev guard, error mapping
│       ├── qa17-background-streams.test.tsx  QA-17 LRU eviction, background streams, inert hidden slots, Classic/Agent toggle tests
│       ├── render.tsx                Shared component-test render helper wrapped in <React.StrictMode>
│       ├── setup.ts                  jest-dom matchers + jsdom matchMedia and <dialog> polyfills
│       ├── speech-text.test.ts       Unit tests for markdownToSpeechText and chunkSpeechText (Phase 7a)
│       ├── task-components.test.tsx  Component tests for TaskItem, DeleteConfirmDialog, TaskFilters, TaskWorkspace, ThemeToggle
│       ├── task.service.test.ts      TaskService unit tests with mocked TaskRepository (incl. bulk limits, no userId)
│       ├── tool-call-log.service.test.ts  Unit tests for ToolCallLogService (recordRun, grouping, NotFoundError, retention)
│       ├── trace-panel.test.tsx      TracePanel tests (non-UUID hidden, lazy load, plain-text XSS safety, Show more, Retry)
│       ├── use-speech-recognition.test.tsx  StrictMode STT hook & ChatPanel privacy/no-auto-send/language tests (Phase 7b)
│       ├── use-speech-synthesis.test.tsx  StrictMode TTS hook & ChatPanel hidden-slot/unsupported tests (Phase 7a)
│       ├── use-submit-guard.test.tsx Shared guard, rapid double-click (QuickAdd/Delete/ChatPanel), and 409 CONFLICT tests
│       └── voice-settings.test.ts    Unit tests for voice-settings storage fallback, no autoSend, and en-IN/local ranking (Phase 7a)
└── docs/
    ├── API.md                        REST API reference (TaskDto without userId, 401 UNAUTHORIZED)
    ├── ARCHITECTURE.md               Layers, normative folder structure, data model, flows, ADRs (#1-#10)
    ├── CONTEXT.md                    Session memory: what happened, current focus, next step
    ├── DEPLOY.md                     Vercel + Supabase production deployment runbook, env vars, migrations, rollback
    ├── DESIGN.md                     UI design system, semantic color tokens, component specs
    ├── EVALS.md                      Manual eval guide, flags, case format, and 90% target pass rate
    ├── PHASES.md                     Build order and phase checklists (Phases 0–7b complete; Phase 8 next)
    ├── PROGRESS.md                   Session memory: phase and checklist status
    ├── QA_REPORT.md                  Manual QA findings (2026-12-24), status table, batches, and not-tested list
    ├── REPO.md                       Session memory: folder structure and file guide (this file)
    ├── SECURITY.md                   Threats, controls (T6 references AGENTS.md secrets rules), checklists
    ├── SRS.md                        Software Requirements Specification
    ├── TECHNICAL_DEPTH.md            Session memory: technical decisions, learnings, future ideas
    └── adr/
        └── 0001-pending-actions-over-sdk-tool-approval.md  ADR confirming pending_actions over AI SDK tool approval
```

Note: `docs/DESIGN.md` is a UI reference document (read before Phases 1, 1.5, 4, and 7). It is **not** one of the four session-start memory docs.
