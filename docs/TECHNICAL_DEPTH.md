# Technical Depth

Technical decisions, learnings, and future ideas. Update at the end of every session (`bye boss`).

## Decisions recorded so far

| Ref | Decision | Why |
|---|---|---|
| SRS D-1 | Drizzle ORM over Prisma | Close to SQL, lightweight, explicit migrations |
| SRS D-2 | Own `pending_actions` table for destructive confirmations | Enforced in code, SDK-independent; revisit in Phase 6 |
| SRS D-3 | SWR for client data fetching | Confirmed in Phase 1b (`swr@2.5.1`): simple caching, revalidation, loading/error states |
| SRS D-4 | Default LLM provider is `google` (Gemini via `@ai-sdk/google`), `AI_MODEL` in env | Free-tier-friendly default; provider switching stays env-driven. Verify current Gemini tool-calling model & free-tier limits in Phase 2 |
| SRS D-6 | Auth.js (NextAuth v5) + Drizzle adapter, Google provider only, database sessions | Real multi-user auth in v1 (Phase 1.5), simple revocation, no passwords |
| Bulk tools | `bulkCreateTasks`, `bulkUpdateTasks`, `bulkDeleteTasks` (max 50, single DB transaction) | Atomic operations (`NFR-REL-002`); `bulkDeleteTasks` creates ONE `BULK_DELETE_TASKS` pending action (`{ items: [{ id, title }] }`) |
| Confirmations | UI posts a short follow-up user message after Confirm or Cancel | Single clean flow so the agent reports the outcome to the user |
| Rate limits | `RATE_LIMIT_PER_MINUTE` + `DAILY_MESSAGE_CAP` on `/api/chat` only | Protects shared Gemini API key while Classic CRUD stays unaffected (`FR-LIMIT-001`..`003`) |
| UI mode | Single-page Classic / Agent toggle (one mode visible at a time) | Simpler responsive layout; revalidates Classic task list on switch back |
| Design tokens | Semantic CSS custom properties (`docs/DESIGN.md`) | Light/dark theme (`FR-UI-009`) wired to installed Tailwind version in Phase 0 |
| TypeScript pin | `typescript` pinned to `6.0.3` | `eslint-config-next@16.5.3` declares `peerOptional typescript@">=4.8.4 <6.1.0"`, whereas `typescript@latest` resolved to `7.1.2` |
| Phase 1 split | Phase 1 split into `1a` (backend) and `1b` (UI); optional extensions renamed `1B` → `1X` | Keeps sessions focused and avoids naming clashes |
| Bulk delete safety | `TaskService.bulkDelete` has no REST route or direct agent tool | Only Phase 6 `ConfirmationService` may call it after explicit user confirmation (`FR-TOOL-007`) |
| Invalid ID vs missing | Invalid UUID returns `400 VALIDATION_ERROR`; valid UUID missing or foreign returns `404 NOT_FOUND` | Distinguishes bad client syntax from missing/unauthorized resources without leaking existence |
| Timezone propagation | Server Component `page.tsx` (`force-dynamic`) passes `getEnv().APP_TIMEZONE` to `TaskWorkspace` | Keeps client date filtering (`Today`/`Upcoming`/`Overdue`) and `datetime-local` conversion accurate without exposing other env vars |
| Native `<dialog>` | `Dialog` and `DeleteConfirmDialog` use native `<dialog>` with `.showModal()` / `.close()` | Built-in focus trapping, Escape (`onCancel`), and `::backdrop` styling with minimal code |
| Theme bootstrap | Constant `THEME_BOOTSTRAP_SCRIPT` with `try/catch` around `localStorage` | Prevents flash of wrong theme (`FR-UI-009`) via documented `dangerouslySetInnerHTML` exception (no dynamic input) |
| Coverage threshold | `@vitest/coverage-v8@5.1.2` with 80% lines threshold on `src/services/**` | Enforces `NFR-MAINT-002` automatically via `npm run test:coverage` |
| Auth.js v5 pin | `next-auth@5.0.0-beta.32` + `@auth/drizzle-adapter@1.11.3` (exact versions) | Approved exception to stable-only (ADR #10); no stable v5 release yet; matches App Router & `AUTH_*` env vars |
| Rate-limit store | PostgreSQL `chat_usage_events` behind `RateLimitStore` interface | Durable across restarts/serverless; uses `pg_advisory_xact_lock(hashtext(userId))` in one transaction to avoid races |
| No `tasks.user_id` FK | Dropped `.default("local-user")`, kept no FK to `users.id` | Avoids breaking existing `'local-user'` rows in `todoagent_dev` and repository tests using arbitrary user ids |
| Omit `userId` in `TaskDto` | Removed `userId` from API task responses | UI doesn't need it; ownership is always enforced server-side |
| AI SDK v7 & providers | Installed exact `ai@7.1.18`, `@ai-sdk/google@4.0.148`, `@ai-sdk/react@4.0.214`; skipped Anthropic/OpenAI until needed | Uninstalled providers return friendly `503 MODEL_UNAVAILABLE`; adding one means one package + one case in `src/agent/model.ts` |
| D-4 follow-up (`AI_MODEL`) | Verified `gemini-2.5-flash` deprecated & auto-routed to `gemini-3.5-flash-lite`; documented `gemini-3.5-flash-lite` as recommended default | Free-tier-friendly model with native tool calling; live RPM/TPM/RPD quotas are per-project in AI Studio |
| Untrusted chat schema | Discriminated union on `role`: strict text-only `user` messages (4000 chars); `assistant` messages strip non-text parts, allow empty `id`, truncate at 16000 chars, drop empty turns | Real AI SDK v7 `UIMessage` histories contain `step-start`, `reasoning`, and empty `id` when no `generateMessageId` is passed |
| Config before quota | `POST /api/chat` checks `getLanguageModel()` before `RateLimiter.checkAndConsume()` | Prevents charging users' daily message cap when the server is misconfigured |
| Phase 3 split | Split Phase 3 into `3a` (tools only) and `3b` (agent loop and CLI) | Keeps each session focused and tests every tool contract before wiring the loop |
| Tool truncation without repo change | `getAllTasks` / `getPendingTasks` fetch `limit + 1` for `limit < 100` (default 50, max 100) | Computes exact `truncated` and `total` (when `!truncated`) with zero changes to `TaskRepository` / `TaskService`; conservative `truncated: true` at `limit === 100` |
| Tool delete stubs | `deleteTask` / `bulkDeleteTasks` call `service.getById` only and return `confirmation_required` with explicit "NOT been deleted" summary | Guarantees neither tool can delete before Phase 6 `pending_actions`; `bulkDeleteTasks` deduplicates ids and reports all missing/foreign ids with no partial result |
| `/api/chat` Option A (Phase 3b) | Enabled `buildTaskTools` in `POST /api/chat` immediately with server session `userId` (no UI changes) | Avoids prompt-vs-capability mismatch on preview `/chat` and keeps Phase 4 focused purely on UI |
| CLI DB guard (`todoagent_dev`) | `scripts/agent-cli.ts` requires `--user <users.id>`, verifies row in `users`, and calls `assertDevDatabase()` | Prevents running manual agent prompts against `todoagent_test` or unknown DBs and never lets the model choose the user |
| Temporary delete prompt wording (until Phase 6) | `src/agent/prompts.ts` instructs the agent NOT to ask yes/no in chat when `deleteTask`/`bulkDeleteTasks` returns `confirmation_required`; states task was NOT deleted, confirm button is not available in chat yet, and directs user to Classic mode | Confirmation buttons (`ConfirmationCard` + `pending_actions`) do not exist until Phase 6, so typing "yes" in chat cannot delete anything |
| Safe markdown rendering (`react-markdown@10.1.0`) | Exact pin, no plugins, `img` disallowed, `http:`/`https:` links only with `target="_blank" rel="noopener noreferrer"`, no `dangerouslySetInnerHTML` | Prevents remote tracking images, `javascript:` links, and raw HTML/XSS in model output |
| Rate-limit 429 `details` shape | `RateLimitedError` carries only `{ reason, retryAfterSeconds, resetAt }` (no user id or internal counts) | Lets `ChatPanel` distinguish `DAILY_CAP` vs `MINUTE_LIMIT` and show accurate reset time without leaking internals |
| Bounded Agent scroll container | `WorkspaceShell` uses `h-dvh overflow-hidden` in Agent mode (`min-h-screen` in Classic) with `min-h-0` on flex children and pure `isNearBottom`/`shouldAutoScrollToBottom` helpers | Ensures `div[role="log"]` actually overflows so `onScroll` fires and auto-scroll works during streaming without yanking scroll when the user reads upward |
| Serial integration tests | `fileParallelism: false` in `vitest.integration.config.ts` | Prevents cross-file races on shared `todoagent_test` (e.g., `task.repository.test.ts`'s unscoped `delete(tasks)` wiping another file's rows) |
| Rate limit before conversation create | `POST /api/chat` runs `auth → validate → model config → rate limit → ensureConversation` | Prevents rate-limited requests from creating empty orphan conversation rows |
| Early-stream-end persistence | On Stop/abort or mid-stream provider error, `AssistantPartsCollector` persists partial text + completed tool parts plus a short note via once-only `onFinish` | Guarantees history never ends with two consecutive `user` turns that confuse the model |
| Safe history window | `sanitizeMessagePartsForModel` keeps text + completed tool parts (`output-available`/`output-error`) only; `trimMessagesSafely` drops leading assistant turns | Prevents splitting a tool call from its result or starting the model window mid-exchange |
| Strict single-message `/api/chat` contract | `chatRequestSchema` uses `z.strictObject({ conversationId?, message })` | Client history and assistant messages are never accepted or trusted; server loads history from PostgreSQL |
| Empty new chat on page load | `ChatPanel` starts with an empty new chat while sidebar loads `/api/conversations` | Avoids extra `GET /api/conversations/[id]` waterfall on load and prevents accidentally appending unrelated commands to old threads |
| Keyed `ConversationChat` instance | Inner chat component keyed by `chatSlot.key` instead of `setMessages` | Cleanly unmounts/disposes old `useChat` and transport on switch so late stream chunks/headers can never leak into a newly selected conversation; `dailyCap` lives in outer `ChatPanel` so New chat never clears it |
| Keep `pending_actions` over SDK tool approval (ADR 0001) | Dedicated `pending_actions` table + `GET/POST /api/confirmations/[id]` (10-min TTL, lazy expiry, cap 20 active `PENDING`/user, single atomic tx with `taskService.delete`/`bulkDelete`) | Enforces expiry, single-use concurrency safety, user binding, and reload status independent of AI SDK version or chat stream state |
| Nullable `messages.metadata` jsonb for run summary | Store `{ inputTokens, outputTokens, totalTokens, stepCount, stoppedByStepLimit, historyMessagesSent, durationMs }` on `messages` instead of a `data-trace` message part | Read directly by `GET /api/messages/[id]/trace`, works even with 0 tool calls, and can never leak into model messages |
| `tool_call_logs` retention & best-effort writes | FK `ON DELETE CASCADE` to `conversations` & `messages` + `cleanupOldLogs(90)` helper; `recordRun` wrapped in `try/catch` in `POST /api/chat` | Deleting a conversation cleans up logs automatically; logging failures never break chat requests (`FR-TOOL-004`) |
| Eval target pass rate (Phase 6b) | **90%** across 36 cases in `tests/evals/cases.json` (manual `npm run eval`, `todoagent_test` only) | Balances real-model non-determinism with strong tool-selection, workflow, injection, and honesty guarantees |

## Learnings

- **Lazy DB pool init:** Keeping `resolveDatabaseUrl()` and `assertNotDevDatabase()` in a side-effect-free `src/db/url.ts` and initializing the `pg` Pool lazily inside `getDb()` prevents hoisted ES imports (such as in `scripts/migrate-test.ts`) from failing before `dotenv.config({ path: ".env.local" })` runs, and avoids requiring DB env vars during Next.js static builds.
- **ESLint health route exception:** `src/app/api/health/route.ts` is explicitly exempted in `eslint.config.mjs` from the `no-restricted-imports` rule blocking `@/db/*`, so every other route handler stays strictly layered behind services.
- **Vitest 5 config warning:** Vitest `5.1.2` warns about ESM syntax in `vitest.config.ts` / `vitest.integration.config.ts` when `package.json` lacks `"type": "module"`. Non-blocking.
- **Windows Next.js 16 Turbopack:** `next build` creates a junction point inside `.next/node_modules` for `pg`, which requires running outside restricted sandboxes on Windows.
- **Postgres access in sandbox:** `npm run test:integration` hits `connect ETIMEDOUT 127.0.0.1:5432` inside the standard sandbox; run it with sandbox bypass when needed for localhost PostgreSQL.
- **Explicit SQL ordering & escaping:** Using `sql` `CASE` for priority (`LOW < MEDIUM < HIGH`), `NULLS LAST` for `dueDate`, and `ESCAPE '\'` after escaping `\`, `%`, and `_` in `q` search makes filter/sort behavior deterministic regardless of Postgres defaults.
- **Zod v4 service input typing:** Typing `TaskService` method inputs with `z.input<typeof schema>` lets internal callers omit fields with defaults (like `priority`) while still running `.parse()` at runtime.
- **React 19 `react-hooks/set-state-in-effect`:** Reading `localStorage` in `ThemeToggle` via `useSyncExternalStore` (with `"system"` server snapshot) avoids synchronous `setState` inside `useEffect` and prevents hydration mismatches.
- **Dark-mode danger button contrast:** Adding `--danger-ink` (`#ffffff` light / `#151b0c` dark) ensures `bg-danger` buttons stay readable against `#ff7777` in dark mode without hard-coding hex values in components.
- **`coverage/**` in ESLint:** Running `eslint` after `test:coverage` scans generated HTML report JS files unless `coverage/**` is added to `globalIgnores` in `eslint.config.mjs`.
- **`jsdom@31.3.0` engine warning:** Warns about Node `v24.11.0` vs requested `^22.22.2 || ^24.15.0 || >=26.0.0`; non-blocking and all jsdom tests pass.
- **AI SDK v7 API & error logging:** `streamText` uses `instructions` (not `system`), `result.stream` (not deprecated `fullStream`), async `convertToModelMessages`, and top-level `toUIMessageStream` + `createUIMessageStreamResponse`. Pass `onError: () => {}` to `streamText` to suppress its default `console.error` dump so raw provider errors never reach logs.
- **Testing real `UIMessage` shapes:** Reconstructing assistant messages via `parseJsonEventStream` + `readUIMessageStream` catches real wire-format issues (`step-start`, `reasoning`, empty `id: ""`) that hand-built text-only fixtures miss.
- **AI SDK v7 `isStepCount` & `stepCountIs`:** Both exports in `ai@7.1.18` are identical (`stepCountIs` is an alias for `isStepCount`). We use `isStepCount(maxSteps)` for `stopWhen`.
- **AI SDK v7 pre-`execute` invalid tool input (Phase 3b finding):** When the model emits tool call arguments that fail the tool's Zod `inputSchema`, the SDK rejects the call *before* our tool `execute()` runs (so `TaskService` is never invoked). In `step.content`, it produces a `tool-error` part (mapped in `extractStepTrace()` to `{ ok: false, error: { code: "TOOL_ERROR", message } }`), and feeds an `error-text` tool result back to the model containing the validation error message. The agent loop does **not** crash and cleanly recovers on the next step.
- **Parallel integration test flake (resolved in Phase 5a):** Fixed by setting `fileParallelism: false` in `vitest.integration.config.ts` so integration files run serially on `todoagent_test`.
- **React Compiler `react-hooks/refs` / `preserve-manual-memoization`:** Closing over a `useRef` inside `useMemo` in `ChatPanel` failed ESLint; moving transport construction to an outside factory `createChatTransport()` initialized once via `useState(createChatTransport)` kept it clean.
- **6-message conversation token baseline:** Measured 3 turns with `createTask`, `updateTask`, and a 1-task `getAllTasks` output via `convertToModelMessages`: ~`1,081` input tokens (`564` system + `517` history at 4 chars/token, excluding tool-schema overhead).
- **StrictMode double-mount disposed the transport; dispose only on real unmount:** `ConversationChat` created `managedTransport` in `useState` and called `managedTransport.dispose()` in `useEffect` cleanup. React StrictMode simulated an unmount/remount, leaving `disposed = true` permanently so `transport.fetch` threw `AbortError` before calling `fetch()` (and `useChat` swallowed `AbortError` silently). Fixed by calling `managedTransport.activate()` at effect start, throwing a normal `Error` (not `AbortError`) when disposed on send, surfacing client-side send failures with a Retry alert, and wrapping all component tests in `<React.StrictMode>` via `tests/unit/render.tsx`.
- **Confirmation follow-up message is untrusted chat text:** After Confirm or Cancel succeeds, `ChatPanel` posts a short fixed-template follow-up user message containing only status and counts (never task titles). Because it is sent as a normal user message, a user can forge that text in chat; the real source of truth is always the `pending_actions` row in PostgreSQL and the `ConfirmationCard` state hydrated from `GET /api/confirmations/[id]`. If that follow-up hits `429` (rate limit or daily cap), the UI stays calm because the card already reflects the final outcome.
- **Model hallucinated cancellation on "no do not delete" (Phase 6a bug fix):** When the user replied `"no do not delete"` after `confirmation_required`, the model claimed `"Deletion has been cancelled. Your task is still saved."` even though it had no cancel tool, leaving `pending_actions` as `PENDING` (so a later click on Confirm deleted the task). Fixed by adding the harm-reducing `cancelPendingAction({ confirmationId })` tool (`FR-TOOL-008`, with strictly no confirm tool), instructing the model to call it on "no" and never claim cancelled without `ok: true`, and refreshing `ConfirmationCard` when `cancelPendingAction` succeeds or the tab regains focus.

## Future ideas (not in v1)

- **Compact old tool outputs:** persisted tool outputs (e.g., `getAllTasks` lists) are currently replayed verbatim to the model on every turn; compacting or summarizing older tool outputs would cut input token usage and cost significantly in longer conversations.
- Projects/categories and tags (`FR-EXT-001`)
- Recurring tasks (`FR-EXT-006`)
- Reminders
- Full audit log / cost dashboards
- History summarization for long conversations (SRS D-5)
- MCP server exposing task tools
- Scheduled daily digest
- Semantic search with pgvector
- Multi-agent setups
- Check for a stable `next-auth` (Auth.js v5) release to replace pinned `next-auth@5.0.0-beta.32`
- Add foreign key `tasks.user_id -> users.id` once legacy `'local-user'` rows are cleaned up and repository tests seed real `users` rows
