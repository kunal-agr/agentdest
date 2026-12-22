# Technical Depth

Technical decisions, learnings, and future ideas. Update at the end of every session (`bye boss`).

## Decisions recorded so far

| Ref | Decision | Why |
|---|---|---|
| SRS D-1 | Drizzle ORM over Prisma | Close to SQL, lightweight, explicit migrations |
| SRS D-2 | Own `pending_actions` table for destructive confirmations | Enforced in code, SDK-independent; revisit in Phase 6 |
| SRS D-3 | SWR for client data fetching | Simple revalidation; confirm in Phase 1 |
| SRS D-4 | Default LLM provider is `google` (Gemini via `@ai-sdk/google`), `AI_MODEL` in env | Free-tier-friendly default; provider switching stays env-driven. Verify current Gemini tool-calling model & free-tier limits in Phase 2 |
| SRS D-6 | Auth.js (NextAuth v5) + Drizzle adapter, Google provider only, database sessions | Real multi-user auth in v1 (Phase 1.5), simple revocation, no passwords |
| Bulk tools | `bulkCreateTasks`, `bulkUpdateTasks`, `bulkDeleteTasks` (max 50, single DB transaction) | Atomic operations (`NFR-REL-002`); `bulkDeleteTasks` creates ONE `BULK_DELETE_TASKS` pending action (`{ items: [{ id, title }] }`) |
| Confirmations | UI posts a short follow-up user message after Confirm or Cancel | Single clean flow so the agent reports the outcome to the user |
| Rate limits | `RATE_LIMIT_PER_MINUTE` + `DAILY_MESSAGE_CAP` on `/api/chat` only | Protects shared Gemini API key while Classic CRUD stays unaffected (`FR-LIMIT-001`..`003`) |
| UI mode | Single-page Classic / Agent toggle (one mode visible at a time) | Simpler responsive layout; revalidates Classic task list on switch back |
| Design tokens | Semantic CSS custom properties (`docs/DESIGN.md`) | Light/dark theme (`FR-UI-009`) wired to installed Tailwind version in Phase 0 |

## Learnings

- (To be populated starting in Phase 0 as implementation reveals lessons and gotchas.)

## Future ideas (not in v1)

- Projects/categories and tags (`FR-EXT-001`)
- Recurring tasks (`FR-EXT-006`)
- Reminders
- Full audit log / cost dashboards
- History summarization for long conversations (SRS D-5)
- MCP server exposing task tools
- Scheduled daily digest
- Semantic search with pgvector
- Multi-agent setups
