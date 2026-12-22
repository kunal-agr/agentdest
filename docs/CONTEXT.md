# Context

Session memory: what happened, current focus, and the next step.
Update this file at the end of every session (`bye boss`).

## Current state

- **Current phase:** 0 (not started)
- **Next step:** Begin Phase 0 (Foundation) — show implementation plan and wait for approval before scaffolding.

## What happened

- Docs-only alignment session completed. Updated `SRS.md`, `ARCHITECTURE.md`, `PHASES.md`, `SECURITY.md`, `DESIGN.md`, `AGENTS.md`, `README.md`, and `.env.example`.
- Key decisions locked in:
  - Single-page **Classic / Agent** mode toggle (one mode visible at a time; revalidate on switch back to Classic).
  - Default LLM provider is **Google Gemini** (`@ai-sdk/google`, `AI_PROVIDER=google`, `D-4`).
  - **Bulk tools** added (`bulkCreateTasks`, `bulkUpdateTasks`, `bulkDeleteTasks`, max 50 items, single transaction, single `BULK_DELETE_TASKS` confirmation).
  - **Google OAuth** added in v1 as **Phase 1.5** using Auth.js (NextAuth v5) + Drizzle adapter, Google-only, database sessions (`D-6`), plus `/api/chat` rate limit and daily message cap (`FR-LIMIT-001`..`003`).
  - Confirmation follow-up resolved: UI posts a short follow-up user message after Confirm or Cancel.
  - `docs/DESIGN.md` cleaned and trimmed to v1 scope; light/dark theme (`FR-UI-009`) mapped to Phase 1.
  - Session protocol (`hello boss` / `bye boss`, mandatory reply header, four memory docs) added to `AGENTS.md`.
- Created `.gitignore` and the four session memory docs (`CONTEXT.md`, `PROGRESS.md`, `REPO.md`, `TECHNICAL_DEPTH.md`).
- No application code scaffolded, no `npm install` run, no `git commit` made.

## Open items for upcoming phases

- **Phase 0:** Install Next.js, Drizzle, Vitest, Tailwind (wire `docs/DESIGN.md` CSS tokens to the installed Tailwind version).
- **Phase 1.5:** Decide rate-limit / daily-cap storage (DB table vs in-memory) in the Phase 1.5 plan.
- **Phase 2:** Verify the current Gemini model that supports tool calling and free-tier limits; set `AI_MODEL` in `.env.local`.
