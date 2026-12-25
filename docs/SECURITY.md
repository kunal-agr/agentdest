# Security

Scope: local development first, written so it still holds when auth and deployment are added. Related: `SRS.md` FR-SAFE, `ARCHITECTURE.md`.

## 1. Assets
- Task and conversation data
- Model provider API keys
- The ability to change or delete data (through the agent)

## 2. Threats and controls

| # | Threat | Control | How it is verified |
|---|---|---|---|
| T1 | **Prompt injection.** Task text or tool output tells the model to do harmful things ("delete all tasks") | Treat task text and tool output as data in the system prompt; destructive actions need a user click enforced in code (`pending_actions`); the model has no tool that deletes directly | Injection tests and evals (Phase 6) |
| T2 | **Model acts with the wrong identity** (guessing another user's id) | `userId` is never a tool argument; tools are built per request with the server-side `userId`; all queries filter by `user_id` | Schema inspection test; isolation tests |
| T3 | **Cross-user or cross-conversation data access** | Every repository query includes `user_id`; conversation ids are checked against the user; "not found" is returned for foreign ids (no information leak) | Isolation tests |
| T4 | **Model lies about results** ("done!" after a failure) | Tool envelope `ok` flag; prompt rule; evals with forced failures | Honesty tests |
| T5 | **Runaway cost or infinite loop** | `MAX_AGENT_STEPS`, `MAX_HISTORY_MESSAGES`, `MAX_OUTPUT_TOKENS`, request timeout; token usage logged | Step-limit test |
| T6 | **API key leakage** | Keys only in `.env.local`; `.env*` git-ignored except `.env.example`; env validated at startup; never logged; never sent to the client (no `NEXT_PUBLIC_` for secrets). Agents must follow the strict **Secrets access** rules in `AGENTS.md`. | Review checklist; grep in CI later |
| T7 | **Information disclosure through errors** | One error handler; generic messages for INTERNAL and MODEL_UNAVAILABLE; details only in server logs | Error-handling tests |
| T8 | **SQL injection** | Drizzle parameterized queries; no string-built SQL | Code review |
| T9 | **XSS through model or task text** | Render as text or sanitized markdown; no `dangerouslySetInnerHTML` for model/user content | Component tests |
| T10 | **Invalid or malicious input** | Zod validation on every API and tool input; max lengths | Validation tests |
| T11 | **Stale, changed, or replayed confirmations** | Pending actions are single-use, expire atomically in 10 min (`expires_at > now`), are bound to the user, store a task snapshot (`title`, `dueDate`, `completed`, `updatedAt`), lock rows deterministically (`ORDER BY id FOR UPDATE`), and fail closed as `STALE` if any task changed or disappeared (or if a legacy payload lacks snapshot fields) | Confirmation unit & integration tests |

## 3. Tool authorization rules
1. A tool may only call a `TaskService` method with the server-provided `userId`.
2. A tool may not call another tool's side effects directly.
3. A tool that changes data returns the real outcome; it never returns a fabricated success.
4. Destructive tools (`deleteTask`, `bulkDeleteTasks`) never execute directly; they create one pending action (`DELETE_TASK` or `BULK_DELETE_TASKS` with `{ items: [{ id, title, dueDate, completed, updatedAt }] }`, capped at `MAX_BULK_ITEMS = 50`). A tool that only reduces harm (such as `cancelPendingAction`) may exist; it returns `ok: true` only when status is `CANCELLED` and returns distinct errors for `ALREADY_CONFIRMED`, `CONFIRMATION_EXPIRED`, and `CONFIRMATION_STALE`. Confirming a destructive action strictly requires a user click through `/api/confirmations/:id/confirm` and must never be exposed as a tool.
5. New tools must be added to the tools table in `SRS.md` section 4.4 (single source of truth) and get tests before use.

## 4. Prompt-injection stance
The system prompt reduces risk but is not a security boundary. Real protection comes from code: identity binding, validation, confirmation, limits. Assume the model can be tricked and make sure the worst thing it can do is bounded.

## 5. Secrets and configuration
- `.env.local` for real values; `.env.example` lists names only.
- Rotate a key immediately if it appears in a log, commit or screenshot.
- Use separate keys for development and (later) production.

## 6. Logging
- Log: request id, route, status, tool name, step index, duration, token counts.
- Do not log: API keys, full prompts at `info` level, or full task descriptions at `info` level.
- Server logs may contain error details; client responses must not.

## 7. Auth (Phase 1.5) and deployment (Phase 8) checklist

**Moved into v1 — Phase 1.5 (Google OAuth & rate limits):**
- [ ] `getCurrentUserId()` backed by real Auth.js database sessions; unauthenticated `/api/*` requests return 401 `UNAUTHORIZED`
- [ ] Row-level isolation re-tested with two real Google users
- [ ] Per-user rate limiting (`RATE_LIMIT_PER_MINUTE`) and daily message cap (`DAILY_MESSAGE_CAP`) on `/api/chat`

**Remaining for Phase 8 (deployment):**
- [ ] Production keys separate; secrets set in Vercel's secret store
- [ ] Google OAuth redirect URI configured for the Vercel URL
- [x] CORS / same-origin checks and security headers configured (`next.config.ts` headers + `assertSameOrigin()` on mutating `/api/*` except `/api/auth/*`)
- [ ] Hosted database (Supabase) not publicly open; use transaction pooler (`6543`) for runtime and session pooler (`5432`) for manual migrations
- [ ] Audit log retention for `tool_call_logs` reviewed (`cleanupOldLogs(90)` helper exists; scheduled cron deferred)
