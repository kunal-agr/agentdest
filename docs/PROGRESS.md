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
| 3 | Agent and tools | Not started |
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
- **FR-LIMIT-001 to 003 split:** Reusable DB-backed limiter service + tests completed in Phase 1.5; wired to `POST /api/chat` in Phase 2; chat cap-reached UI state (`FR-LIMIT-003`) in Phase 4.
- Verified passing (after Phase 2 second-turn validation fix): `npm run lint` (0 errors, 0 warnings), `npm run typecheck`, `npm run test` (7 files, 58/58), and `npm run test:integration` (4 files, 15/15 against `todoagent_test`). Earlier in Phase 2, `npm run test:coverage` passed with `src/services/task.service.ts` at 100% lines / 91.66% branches.
- `npm run test:live` was not run (manual only).
- No `git commit` was run during Phases 0, 1a, 1b, 1.5, or 2.
