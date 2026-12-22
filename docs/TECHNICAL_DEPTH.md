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
| TypeScript pin | `typescript` pinned to `6.0.3` | `eslint-config-next@16.5.3` declares `peerOptional typescript@">=4.8.4 <6.1.0"`, whereas `typescript@latest` resolved to `7.1.2` |

## Learnings

- **Lazy DB pool init:** Keeping `resolveDatabaseUrl()` and `assertNotDevDatabase()` in a side-effect-free `src/db/url.ts` and initializing the `pg` Pool lazily inside `getDb()` prevents hoisted ES imports (such as in `scripts/migrate-test.ts`) from failing before `dotenv.config({ path: ".env.local" })` runs, and avoids requiring DB env vars during Next.js static builds.
- **ESLint health route exception:** `src/app/api/health/route.ts` is explicitly exempted in `eslint.config.mjs` from the `no-restricted-imports` rule blocking `@/db/*`, so every other route handler stays strictly layered behind services.
- **Vitest 5 config warning:** Vitest `5.1.2` warns about ESM syntax in `vitest.config.ts` / `vitest.integration.config.ts` when `package.json` lacks `"type": "module"`. Non-blocking for Phase 0.
- **Windows Next.js 16 Turbopack:** `next build` creates a junction point inside `.next/node_modules` for `pg`, which requires running outside restricted sandboxes on Windows.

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
