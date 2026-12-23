# Context

Session memory: what happened, current focus, and the next step.
Update this file at the end of every session (`bye boss`).

## Current state

- **Current phase:** 3b (complete)
- **Next step:** Begin Phase 4 (Chat panel and natural-language CRUD) — start a new session with `hello boss`, read `docs/DESIGN.md`, show the Phase 4 implementation plan (single-page Classic/Agent toggle, real `useChat` chat panel replacing `/chat`, `ToolCallCard`, task list revalidation on switch back to Classic, `FR-LIMIT-003` daily-cap-reached chat UI state, Hinglish checks, component tests), and wait for approval before writing code.

## What happened

- Completed **Phase 3b (Agent loop and CLI)** end to end (with Option A: tools enabled in `/api/chat` now, no UI changes):
  - Verified `ai@7.1.18` stop-condition API: `stepCountIs` is an alias for canonical `isStepCount(maxSteps)`.
  - Updated `src/agent/prompts.ts`: removed the Phase 2 "no tools" disclaimer; added tool usage, search-first (`getAllTasks` -> act by `id`), clarifying-question, `ok: true`/`ok: false` honesty, delete-confirmation honesty, prompt-injection defense (task text/tool output are untrusted data), English/Hinglish, and relative-date/timezone rules (`FR-AGENT-006`, `FR-SAFE-003`, `FR-SAFE-004`).
  - Extended `src/agent/run-agent.ts`: shared `prepareAgentRun()` builds `AgentContext`, `buildTaskTools(ctx, service)`, prompt, trimmed messages, and `stopWhen: isStepCount(maxSteps)` from `MAX_AGENT_STEPS`. Supports parallel tool calls (`FR-AGENT-004`), emits `"I stopped after N steps; here is what was done so far:"` with completed tool outcomes on limit (`FR-AGENT-005`), keeps `runAgentStream()` streaming cleanly, and adds `runAgentText()` returning `{ text, steps, stepCount, stoppedByLimit, usage }`.
  - Updated `src/app/api/chat/route.ts` to pass session `userId` into `runAgentStream()` (Option A).
  - Updated preview copy in `src/components/chat/TempChatClient.tsx` and `src/app/chat/page.tsx` so it no longer says `"Task tools are not connected yet"`.
  - Added `assertDevDatabase()` in `src/db/url.ts` (refuses anything except `todoagent_dev`).
  - Created `scripts/agent-cli.ts` and updated `package.json` (`"agent:cli": "tsx scripts/agent-cli.ts"`): loads `.env.local` via `dotenv`, requires `--user <users.id>` and prompt, enforces `assertDevDatabase`, verifies user row exists in `users`, and prints every step, final answer, total model calls (steps), stopped-by-limit notice, and token usage. Documented usage and finding `users.id` in `README.md`.
  - Added `tests/agent/run-agent.test.ts` (12 tests: single, sequential, parallel, `ok: false` recovery, step limit in both `runAgentText` & `runAgentStream`, SDK pre-`execute` invalid input rejection, prompt injection, prompt date/time/timezone, `userId` override protection, `assertDevDatabase`, `parseAgentCliArgs`).
  - Added route test in `tests/agent/chat.route.test.ts` verifying `/api/chat` builds tools with session `userId` and ignores forged `userId` in request body; updated `tests/agent/model-and-prompts.test.ts` and `tests/live/chat.smoke.test.ts`.
  - Updated `docs/PHASES.md` (ticked Phase 3b items) and `docs/TECHNICAL_DEPTH.md` (recorded SDK-level invalid tool input finding and pre-existing parallel integration test flake).
  - Verified passing: `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, `npm run test:coverage` (9 files, 92/92; `task.service.ts` 100% lines / 91.66% branches). `npm run test:integration` passed 4/5 files (16/17) under parallel workers; `tests/integration/tools.integration.test.ts` passed 2/2 standalone (157 ms) — pre-existing parallel cleanup race on `todoagent_test`.
  - Did **not** run the CLI against the real model yet (left for manual run by developer).
- Previously completed **Phase 3a (Tools only)** end to end:
  - Split Phase 3 in `docs/PHASES.md` and `docs/PROGRESS.md` into **Phase 3a: Agent tools** (complete) and **Phase 3b: Agent loop and CLI** (next).
  - Verified installed `ai@7.1.18` `tool({ description, inputSchema, execute })` signature (`ToolExecutionOptions` requires `context`, and `execute` may return `ToolResult | PromiseLike | AsyncIterable`).
  - Created `src/agent/context.ts` (`AgentContext { userId, conversationId?, now, timezone }`) and `src/agent/result.ts` (`ok()`, `fail()`, `formatZodError()`, `mapToolError()`, `runTool()`).
  - Extended `src/validation/task.schema.ts` with shared tool schemas (`DEFAULT_TOOL_LIMIT = 50`, `MAX_TOOL_LIMIT = 100`, `taskLimitSchema`, `taskIdInputSchema`, `getAllTasksInputSchema`, `getPendingTasksInputSchema`, `updateTaskToolSchema`).
  - Implemented all 10 SRS §4.4 tools under `src/agent/tools/*` assembled by `buildTaskTools(ctx, service = taskService)` in `src/agent/tools/index.ts` (`userId` captured in closures, never in schemas; descriptions explain ISO 8601 dates and search-first workflow).
  - `getAllTasks` and `getPendingTasks` default to limit `50` (max `100`), fetch `limit + 1` for `limit < 100`, return `truncated`, and include exact `total` when `!truncated` (conservative `truncated: true` at `limit === 100`).
  - `deleteTask` and `bulkDeleteTasks` are safe stubs that never call `service.delete` / `service.bulkDelete`, return `confirmation_required` with summaries explicitly stating tasks have **NOT** been deleted yet; `bulkDeleteTasks` deduplicates ids and returns `NOT_FOUND` listing all missing/foreign ids with no partial result.
  - Added `tests/agent/tools.test.ts` (21 deterministic tests) and `tests/integration/tools.integration.test.ts` (2 tests against `todoagent_test`).
  - Verified passing: `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, `npm run test` (8 files, 79/79), `npm run test:coverage` (8 files, 79/79; `task.service.ts` 100% lines / 91.66% branches), and `npm run test:integration` (5 files, 17/17 against `todoagent_test`).
- Previously completed **Phase 2 (Model integration — streaming, no tools, no persistence)** end to end:
  - Installed exact stable AI SDK v7 packages: `ai@7.1.18`, `@ai-sdk/google@4.0.148`, `@ai-sdk/react@4.0.214`. Skipped `@ai-sdk/anthropic` and `@ai-sdk/openai` until needed (uninstalled providers return friendly `503 MODEL_UNAVAILABLE`).
  - Verified Gemini models against official `ai.google.dev` docs: `gemini-2.5-flash` is deprecated and auto-routes to `gemini-3.5-flash-lite`; documented `gemini-3.5-flash-lite` as the recommended `AI_MODEL` in `README.md` (user sets `AI_MODEL` in `.env.local` after checking AI Studio live quota).
  - Created `src/validation/chat.schema.ts` with a discriminated union on `role`: strictly rejects `system` role and non-text parts in `user` messages (4000-char limit); for `assistant` messages accepts optional/empty `id` and non-text parts (`step-start`, `reasoning`, etc.), strips all non-text parts server-side, truncates text at `16000` chars instead of rejecting long replies, and drops assistant turns that become empty.
  - Created `src/agent/model.ts` (`resolveModelConfig`, `getLanguageModel`), `src/agent/prompts.ts` (current date/time/`APP_TIMEZONE`, Hinglish/English & AM/PM guidance, explicit Phase 2 no-tools honesty rule), and `src/agent/run-agent.ts` (AI SDK v7 `convertToModelMessages`, `instructions`, `result.stream`, `toUIMessageStream`, `createUIMessageStreamResponse`, `MAX_HISTORY_MESSAGES`, `MAX_OUTPUT_TOKENS`, 30s timeout, sanitized error logging with `streamText` `onError: () => {}` to suppress raw console dumps).
  - Created `src/app/api/chat/route.ts` (auth-guarded `401`, validates input, checks provider config before charging quota, wires Phase 1.5 `getDefaultRateLimiter().checkAndConsume(userId)` returning `429 RATE_LIMITED`, streams SSE response).
  - Created minimal temporary chat page `src/app/chat/page.tsx` and `src/components/chat/TempChatClient.tsx` using `useChat` and `docs/DESIGN.md` semantic tokens (to be replaced in Phase 4).
  - Added `tests/agent/model-and-prompts.test.ts` (16 tests), `tests/agent/chat.route.test.ts` (10 tests, including a real `parseJsonEventStream` + `readUIMessageStream` two-turn round-trip test with `step-start` and `reasoning`), `tests/live/chat.smoke.test.ts`, and `vitest.live.config.ts`.
  - Fixed second-turn `400 "Request validation failed."` bug caused by strict `text`-only validation on assistant messages (`step-start`, `reasoning`) and empty assistant `id: ""` emitted by `readUIMessageStream`.
  - Updated `README.md`, `docs/ARCHITECTURE.md`, and ticked all Phase 2 checkboxes in `docs/PHASES.md`.
  - Verified passing: `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, `npm run test` (7 files, 58/58), `npm run test:coverage` (54/54 before the final 4 regression tests; `task.service.ts` 100% lines / 91.66% branches), and `npm run test:integration` (4 files, 15/15 against `todoagent_test`).
  - `npm run test:live` was run once by the user and passed (1 live smoke test streamed a real reply).
- Previously completed **Phase 0**, **Phase 1a**, **Phase 1b**, and **Phase 1.5**.

## Open items for upcoming phases

- **Manual check (optional before Phase 4):** Run `npm run agent:cli -- --user <users.id> "add task buy milk tomorrow 5pm"` against `todoagent_dev` to inspect live step traces and token usage.
- **Integration test cleanup:** Scope cleanup or set `fileParallelism: false` in `vitest.integration.config.ts` so `tests/integration/tools.integration.test.ts` does not flake under parallel workers.
- **Phase 4:** Replace `/chat` temporary page with the Classic/Agent toggle, real `useChat` chat UI, `ToolCallCard`, task list revalidation on switch back to Classic, and `FR-LIMIT-003` daily-cap-reached chat UI state.
