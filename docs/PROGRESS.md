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
| 5 | Conversation memory | Not started |
| 6 | Multi-step, safety, hardening | Not started |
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
- **FR-LIMIT-001 to 003 split:** Reusable DB-backed limiter service + tests completed in Phase 1.5; wired to `POST /api/chat` in Phase 2; safe `details: { reason, retryAfterSeconds, resetAt }` and chat cap-reached UI state (`FR-LIMIT-003`) completed in Phase 4.
- Verified passing (Phase 4): `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, `npm run test` (10 files, 103/103), `npm run test:coverage` (10 files, 100/100 before the final 3 scroll/prompt tests; `src/services/task.service.ts` 100% lines / 91.66% branches), and `npm run test:integration` (5 files, 17/17 against `todoagent_test`).
- `npm run test:live` was run once by the user and passed (1 live smoke test streamed a real reply).
