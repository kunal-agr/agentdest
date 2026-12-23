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
| 3b | Agent loop and CLI | Not started |
| 4 | Chat panel and natural-language CRUD | Not started |
| 5 | Conversation memory | Not started |
| 6 | Multi-step, safety, hardening | Not started |
| 7 | Voice | Not started |
| 8 | Deployment | Not started |

## Notes

- **Phase 0 complete:** All checklist items in `docs/PHASES.md` are ticked (`[x]`).
- **Phase 1a complete:** All Phase 1a checklist items in `docs/PHASES.md` are ticked (`[x]`).
- **Phase 1b complete:** All Phase 1b checklist items in `docs/PHASES.md` are ticked (`[x]`).
- **Phase 1.5 complete:** All Phase 1.5 checklist items in `docs/PHASES.md` are ticked (`[x]`) except the chat cap-reached UI item explicitly moved to Phase 4.
- **Phase 2 complete:** All Phase 2 checklist items in `docs/PHASES.md` are ticked (`[x]`). Streaming `POST /api/chat`, `agent/model.ts`, `agent/prompts.ts`, `agent/run-agent.ts`, `chat.schema.ts`, temporary `/chat` page, rate-limit wiring, mocked tests, and manual `tests/live/chat.smoke.test.ts` are all in place.
- **Phase 3a complete:** All Phase 3a checklist items in `docs/PHASES.md` are ticked (`[x]`). All 10 SRS §4.4 tools, `agent/context.ts`, `agent/result.ts`, shared tool validation schemas, delete confirmation stubs, and unit/integration tests are in place.
- **FR-LIMIT-001 to 003 split:** Reusable DB-backed limiter service + tests completed in Phase 1.5; wired to `POST /api/chat` in Phase 2; chat cap-reached UI state (`FR-LIMIT-003`) in Phase 4.
- Verified passing (Phase 3a): `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, `npm run test` (8 files, 79/79), `npm run test:coverage` (8 files, 79/79; `src/services/task.service.ts` 100% lines / 91.66% branches), and `npm run test:integration` (5 files, 17/17 against `todoagent_test`).
- `npm run test:live` was run once by the user and passed (1 live smoke test streamed a real reply).
- Phases `0`–`2` are committed and pushed to `origin/main` (`b3f2049` `feat: phase 0 foundation`, `bfcd27c` `feat: phase 1a classic crud backend`, `053a09e` `feat: phase 1b classic UI`, `dce02d5` `feat: phase 1.5 google oauth and rate limiter`, `de90799` `feat: phase 2 streaming chat`). Phase 3a changes are uncommitted.
