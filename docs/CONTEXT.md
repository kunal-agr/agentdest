# Context

Session memory: what happened, current focus, and the next step.
Update this file at the end of every session (`bye boss`).

## Current state

- **Current phase:** 2 (complete)
- **Next step:** Begin Phase 3 (Agent and tools) — start a new session with `hello boss`, show the Phase 3 implementation plan (tool envelope `agent/result.ts`, `agent/context.ts`, tools from `SRS.md` §4.4 including bulk, `deleteTask`/`bulkDeleteTasks` returning `confirmation_required` stub, `MAX_AGENT_STEPS`, `scripts/agent-cli.ts`, mocked-model tests), and wait for approval before writing code.

## What happened

- Completed **Phase 2 (Model integration — streaming, no tools, no persistence)** end to end:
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
  - `npm run test:live` was **not** run (manual only when requested by the user).
  - No `git commit` was run.
- Previously completed **Phase 0**, **Phase 1a**, **Phase 1b**, and **Phase 1.5**.

## Open items for upcoming phases

- **Manual check (optional before Phase 3):** Confirm `AI_MODEL` in `.env.local` against AI Studio live quota, test multi-turn `/chat` in browser, and run `npm run test:live` when ready.
- **Phase 3:** Build `agent/result.ts`, `agent/context.ts`, tools per `SRS.md` §4.4 (incl. bulk), `confirmation_required` stub for `deleteTask`/`bulkDeleteTasks`, `MAX_AGENT_STEPS`, `scripts/agent-cli.ts`, and mocked-model tool-loop tests.
- **Phase 4:** Replace `/chat` temporary page with the Classic/Agent toggle, real chat UI, tool cards, and `FR-LIMIT-003` daily-cap-reached chat UI state.
