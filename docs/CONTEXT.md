# Context

Session memory: what happened, current focus, and the next step.
Update this file at the end of every session (`bye boss`).

## Current state

- **Current phase:** 3a (complete)
- **Next step:** Begin Phase 3b (Agent loop and CLI) — start a new session with `hello boss`, show the Phase 3b implementation plan (`MAX_AGENT_STEPS` loop in `src/agent/run-agent.ts`, `scripts/agent-cli.ts`, mocked-model tests for single/sequential/parallel tool calls, tool errors, SDK pre-`execute` input validation rejection, and step limit), and wait for approval before writing code.

## What happened

- Completed **Phase 3a (Tools only)** end to end:
  - Split Phase 3 in `docs/PHASES.md` and `docs/PROGRESS.md` into **Phase 3a: Agent tools** (complete) and **Phase 3b: Agent loop and CLI** (next).
  - Verified installed `ai@7.1.18` `tool({ description, inputSchema, execute })` signature (`ToolExecutionOptions` requires `context`, and `execute` may return `ToolResult | PromiseLike | AsyncIterable`).
  - Created `src/agent/context.ts` (`AgentContext { userId, conversationId?, now, timezone }`) and `src/agent/result.ts` (`ok()`, `fail()`, `formatZodError()`, `mapToolError()`, `runTool()`).
  - Extended `src/validation/task.schema.ts` with shared tool schemas (`DEFAULT_TOOL_LIMIT = 50`, `MAX_TOOL_LIMIT = 100`, `taskLimitSchema`, `taskIdInputSchema`, `getAllTasksInputSchema`, `getPendingTasksInputSchema`, `updateTaskToolSchema`).
  - Implemented all 10 SRS §4.4 tools under `src/agent/tools/*` assembled by `buildTaskTools(ctx, service = taskService)` in `src/agent/tools/index.ts` (`userId` captured in closures, never in schemas; descriptions explain ISO 8601 dates and search-first workflow).
  - `getAllTasks` and `getPendingTasks` default to limit `50` (max `100`), fetch `limit + 1` for `limit < 100`, return `truncated`, and include exact `total` when `!truncated` (conservative `truncated: true` at `limit === 100`).
  - `deleteTask` and `bulkDeleteTasks` are safe stubs that never call `service.delete` / `service.bulkDelete`, return `confirmation_required` with summaries explicitly stating tasks have **NOT** been deleted yet; `bulkDeleteTasks` deduplicates ids and returns `NOT_FOUND` listing all missing/foreign ids with no partial result.
  - Added `tests/agent/tools.test.ts` (21 deterministic tests) and `tests/integration/tools.integration.test.ts` (2 tests against `todoagent_test`).
  - Verified passing: `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, `npm run test` (8 files, 79/79), `npm run test:coverage` (8 files, 79/79; `task.service.ts` 100% lines / 91.66% branches), and `npm run test:integration` (5 files, 17/17 against `todoagent_test`).
  - No `git commit` was run for Phase 3a (prior phases `0`–`2` are committed and pushed on `origin/main`).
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
  - All phases so far are committed and pushed to `origin/main`:
    - `b3f2049` `feat: phase 0 foundation`
    - `bfcd27c` `feat: phase 1a classic crud backend`
    - `053a09e` `feat: phase 1b classic UI`
    - `dce02d5` `feat: phase 1.5 google oauth and rate limiter`
    - `de90799` `feat: phase 2 streaming chat`
  - The working tree was clean prior to this docs update.
- Previously completed **Phase 0**, **Phase 1a**, **Phase 1b**, and **Phase 1.5**.

## Open items for upcoming phases

- **Manual check (optional before Phase 3):** Confirm `AI_MODEL` in `.env.local` against AI Studio live quota and test multi-turn `/chat` in browser.
- **Phase 3b:** Wire `buildTaskTools` into `run-agent.ts` with `MAX_AGENT_STEPS`, build `scripts/agent-cli.ts`, and add mocked-model tool-loop tests (including SDK pre-`execute` invalid input rejection).
- **Phase 4:** Replace `/chat` temporary page with the Classic/Agent toggle, real chat UI, tool cards, and `FR-LIMIT-003` daily-cap-reached chat UI state.
