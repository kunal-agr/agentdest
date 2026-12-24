# AgentDest — AI Agent TODO

A full-stack AI Agent TODO application built to learn and demonstrate **how an AI agent actually works internally** — without hiding the loop behind a black box.

Manage tasks in two ways inside one workspace:

1. **Classic mode:** Fast, predictable task list with quick-add, full create/edit dialogs, search, filters, sorting, and light/dark themes.
2. **Agent mode:** Natural-language chat (**English & Hinglish**) with **browser voice** (text-to-speech & mic input), where an LLM selects and calls typed tools that reuse the exact same `TaskService` as the REST API.

> **Data notice:** This is a learning/demo project. Do not store sensitive, confidential, or regulated personal data in tasks or chat messages (especially when using the Gemini API free tier).

---

## Features

- **Classic CRUD workspace:** Create, edit, complete (idempotent), delete, search (debounced + abortable), filter by status/priority/due date, and sort tasks with `APP_TIMEZONE`-aware dates.
- **Streaming Agent chat:** Real-time SSE streaming with a bounded multi-step tool loop (`MAX_AGENT_STEPS`), parallel tool calls, background streaming across conversation switches, Stop/Retry, and safe Markdown rendering (`react-markdown`, no raw HTML, no images, `http`/`https` links only).
- **Conversations & persistence:** Server-owned PostgreSQL conversations and messages with a responsive sidebar (desktop + mobile drawer), inline rename, delete confirmation, and safe history trimming.
- **Code-enforced destructive safety:** The model **cannot** delete tasks on its own. `deleteTask` and `bulkDeleteTasks` create a `pending_actions` row (10-minute TTL, single-use, user-bound, capped at 20 active) and render an interactive **Confirm / Cancel** card. There is strictly no confirm tool.
- **Observability & evals:** Every tool call is logged to `tool_call_logs` and viewable in a collapsible **Trace** panel per assistant reply (arguments, results, duration, token counts, step count). Includes a 36-case manual eval suite (`npm run eval`).
- **Voice (zero paid services):**
  - **Read aloud (TTS):** Web Speech synthesis with `en-IN` + local-first voice ranking, `"online"` voice labels, speed control, auto-read toggle (default OFF), and strict hidden-tab/slot suppression.
  - **Mic input (STT):** `SpeechRecognition` / `webkitSpeechRecognition` with `en-IN` and `hi-IN` language selector, a one-time privacy notice before first use, and **no auto-send** (transcripts only fill the chat box; you always press **Send**).
- **Multi-user auth & rate limits:** Google OAuth via Auth.js (NextAuth v5) with database sessions, strict per-user data isolation, and DB-backed per-minute & daily message limits on `/api/chat` (Classic mode stays unlimited).

---

## How the Agent Works

```text
User message
   │
   ▼
POST /api/chat (Auth → Validate → Model check → Rate limit → Load DB history)
   │
   ▼
┌──────────────────────────────────────────────────────────┐
│  LLM (Gemini / configurable via AI_PROVIDER + AI_MODEL)  │◄─── Tool result envelope
└───────────────────────────┬──────────────────────────────┘     { ok: true, data } or
                            │ tool call (Zod-validated)          { ok: false, error }
                            ▼
                  src/agent/tools/*  (thin wrapper; injects server userId)
                            │
                            ▼
                  src/services/*     (business rules, transactions)
                            │
                            ▼
                  src/repositories/* → PostgreSQL (Drizzle ORM)
```

### Architecture rules

Strict unidirectional dependencies (enforced by ESLint `no-restricted-imports`):

```text
app/api/*    → services → repositories → db
agent/tools  → services only (never imports repositories or db)
components/* → /api/* only (never imports services, repositories, or db)
```

- `userId` always comes from the server session — never from tool arguments or model output.
- Task titles, descriptions, and tool outputs are treated as untrusted data, never instructions.
- Every tool returns one envelope: `{ ok: true, data } | { ok: false, error: { code, message } }`.

---

## Agent Tools (11 total)

| Tool | Purpose | Safety / Notes |
|---|---|---|
| `createTask` | Create a single task | Validates via shared Zod schema |
| `getAllTasks` | List/filter tasks | Default limit `50` (max `100`), returns `truncated`/`total` |
| `getPendingTasks` | List pending tasks | Default limit `50` (max `100`), returns `truncated`/`total` |
| `getTaskById` | Fetch one task by UUID | Scoped to current user |
| `updateTask` | Update title, description, priority, due date, or status | Requires ≥1 field; `dueDate: null` clears date |
| `completeTask` | Mark a task complete | Idempotent |
| `bulkCreateTasks` | Create up to 50 tasks | Single atomic DB transaction |
| `bulkUpdateTasks` | Update up to 50 tasks | Single atomic DB transaction |
| `deleteTask` | Request deletion of one task | **Creates `pending_actions` row; never deletes** |
| `bulkDeleteTasks` | Request deletion of up to 50 tasks | **Creates one `pending_actions` row; never deletes** |
| `cancelPendingAction` | Cancel a pending delete request | Harm-reducing only; **no confirm tool exists** |

---

## Quick Start (Run Locally)

### 1. Prerequisites

- **Node.js** 22+ (developed on `24.11.0`) and **npm**
- **PostgreSQL** 13+ installed locally (no Docker required)
- A **Google OAuth 2.0 Client ID & Secret** ([Google Cloud Console](https://console.cloud.google.com/apis/credentials))
  - Authorized JavaScript origin: `http://localhost:3000`
  - Authorized redirect URI: `http://localhost:3000/api/auth/callback/google`
- A **Gemini API key** ([Google AI Studio](https://aistudio.google.com/)) — default provider (`google`)

### 2. Clone and install

```bash
git clone <your-repo-url>
cd todo-agent
npm install
```

### 3. Create databases

Create separate development and test databases:

```bash
psql -U postgres -c "CREATE DATABASE todoagent_dev;"
psql -U postgres -c "CREATE DATABASE todoagent_test;"
```

### 4. Configure environment variables

Copy `.env.example` to `.env.local` (never commit `.env.local`):

```bash
cp .env.example .env.local
```

Fill in the required values in `.env.local`:

| Variable | Example / Notes |
|---|---|
| `DATABASE_URL` | `postgres://USER:PASSWORD@localhost:5432/todoagent_dev` |
| `DATABASE_URL_TEST` | `postgres://USER:PASSWORD@localhost:5432/todoagent_test` |
| `AUTH_SECRET` | Random 32+ char secret (e.g. `openssl rand -base64 32`) |
| `AUTH_GOOGLE_ID` | Your Google OAuth Client ID |
| `AUTH_GOOGLE_SECRET` | Your Google OAuth Client Secret |
| `AI_PROVIDER` | `google` (default; only `@ai-sdk/google` is installed) |
| `AI_MODEL` | Recommended free-tier model: `gemini-3.5-flash-lite` |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Your Gemini API key |
| `APP_TIMEZONE` | e.g. `Asia/Kolkata` |

Optional defaults already set in `.env.example`: `RATE_LIMIT_PER_MINUTE=10`, `DAILY_MESSAGE_CAP=50`, `MAX_AGENT_STEPS=8`, `MAX_HISTORY_MESSAGES=30`, `MAX_OUTPUT_TOKENS=1024`, `LOG_LEVEL=info`.

### 5. Run migrations

```bash
npm run db:migrate
npm run db:migrate:test
```

### 6. Start the app

```bash
npm run dev
```

1. Open [http://localhost:3000/api/health](http://localhost:3000/api/health) to confirm the database connection is healthy.
2. Open [http://localhost:3000](http://localhost:3000), sign in with Google, and toggle between **Classic** and **Agent** mode.

---

## Try It Out

### Natural-language prompts (English & Hinglish)

Switch to **Agent** mode and try:

- `"Add task submit quarterly report tomorrow at 3pm"` — creates a task in `APP_TIMEZONE`; switching to **Classic** shows it automatically.
- `"aaj 7pm ko gym jaana add kar"` — unambiguous Hinglish task creation.
- `"kal 5 baje milk lana add kar"` — tests relative-date / AM-PM clarification.
- `"mera pending high priority tasks dikhao"` — calls `getAllTasks` / `getPendingTasks` and replies in Hinglish.
- `"complete the milk task"` — searches first (`getAllTasks`), then calls `completeTask`.
- `"delete the milk task"` — creates a pending action and renders an interactive **Confirm delete / Cancel** card (the task is not deleted until you click **Confirm delete**).
- Expand **Trace** under any assistant reply to inspect every tool call, argument, result, duration, and token count.

### Voice input (browser STT — Chrome / Edge)

Transcripts **only fill the chat box** — nothing is sent until you press **Send**. Open **Voice settings** to switch between `en-IN` (default) and `hi-IN`.

- **`en-IN`:** `"add task buy milk tomorrow at 5 pm"`, `"show my pending high priority tasks"`, `"complete the milk task"`
- **`hi-IN` (or Hinglish):** `"kal subah 9 baje dentist appointment add kar"`, `"aaj ke pending tasks dikhao"`, `"milk wala task complete kar do"`

> Note: Browsers may send microphone audio to their built-in speech service. A one-time privacy notice appears before first mic use.

### Running the Agent CLI

`npm run agent:cli` runs one prompt directly against `todoagent_dev` (it refuses any other database) and prints every step, tool call, argument, result, final answer, step count, and token usage:

1. Sign in once in the browser so your user row exists.
2. Open Drizzle Studio (`npm run db:studio`) and copy your `id` from `users`.
3. Run a prompt (note the `--` before CLI flags):
   ```bash
   npm run agent:cli -- --user <your-user-id> "add task buy milk tomorrow 5pm"
   ```

---

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Start Next.js dev server |
| `npm run build` | Production build |
| `npm run start` | Run production server after `build` |
| `npm run lint` | Run ESLint (includes strict layer-boundary checks) |
| `npm run typecheck` | Run `tsc --noEmit` |
| `npm run test` | Unit, component & mocked-agent tests (no network, no real model) |
| `npm run test:coverage` | Unit tests with v8 coverage (80% line threshold on `src/services/**`) |
| `npm run test:integration` | Integration tests against `todoagent_test` (refuses `todoagent_dev`) |
| `npm run test:live` | Manual real-model smoke test (costs API quota) |
| `npm run eval` | Manual 36-case eval suite on `todoagent_test` (`--limit N`, `--case <id>`; see [`docs/EVALS.md`](docs/EVALS.md)) |
| `npm run agent:cli` | Run the agent in the terminal with full step trace (`--user <users.id>`) |
| `npm run db:generate` | Generate a Drizzle migration |
| `npm run db:migrate` | Apply migrations to `DATABASE_URL` (`todoagent_dev`) |
| `npm run db:migrate:test` | Apply migrations to `DATABASE_URL_TEST` (`todoagent_test`) |
| `npm run db:studio` | Open Drizzle Studio database viewer |
| `npm run format` / `format:check` | Format or check files with Prettier |

---

## Project Structure

```text
src/
├── app/
│   ├── api/            Thin route handlers (auth, chat, tasks, conversations, confirmations, trace, health)
│   ├── login/          Google sign-in page
│   └── page.tsx        Auth-guarded WorkspaceShell (Classic ↔ Agent)
├── agent/
│   ├── context.ts      Server-injected AgentContext (userId, conversationId, now, timezone)
│   ├── errors.ts       Typed provider error classification & plain-English copy
│   ├── model.ts        Env-driven provider factory (AI_PROVIDER, AI_MODEL)
│   ├── prompts.ts      System prompt (date/timezone, tool/safety/injection/Hinglish rules)
│   ├── recorder.ts     ToolCallRecorder (timing & step trace capture)
│   ├── run-agent.ts    Bounded streaming & text agent loop (isStepCount)
│   └── tools/          11 thin Zod-validated tool wrappers (services only)
├── services/           Business logic (TaskService, ConversationService, ConfirmationService, ToolCallLogService)
├── repositories/       Drizzle ORM database queries (strictly user_id-scoped)
├── validation/         Shared Zod schemas for APIs and tools
├── db/                 Drizzle schema, lazy pg Pool client, DB safety guards
├── lib/                Auth, rate limiting, env validation, dates, speech helpers, API clients
└── components/         UI (WorkspaceShell, Classic tasks, Agent chat, sidebar, voice, TracePanel)
tests/
├── unit/               Component, hook & service unit tests
├── agent/              Mocked-model agent loop, tool & route tests
├── integration/        PostgreSQL tests against todoagent_test
├── evals/              36-case manual eval suite & runner
└── live/               Manual real-model smoke test
drizzle/                SQL migrations (0000–0004)
docs/                   SRS, architecture, design system, security, evals, deploy runbook, phases
```

For a complete file-by-file guide, see [`docs/REPO.md`](docs/REPO.md).

---

## Tech Stack & Versions

| Tool | Version |
|---|---|
| Node.js | 24.11.0 |
| Next.js (App Router, Turbopack) | 16.5.3 |
| React | 19.3.1 |
| TypeScript | 6.0.3 (strict) |
| Tailwind CSS | 4.3.5 |
| AI SDK (`ai`) | 7.1.18 |
| `@ai-sdk/google` | 4.0.148 |
| `@ai-sdk/react` | 4.0.214 |
| Auth.js (`next-auth`) | 5.0.0-beta.32 (pinned exact; see ADR #10) |
| `@auth/drizzle-adapter` | 1.11.3 |
| Drizzle ORM / `drizzle-kit` | 0.45.4 / 0.31.11 |
| PostgreSQL (`pg`) | 19 (local) / `pg@8.23.1` |
| Zod | 4.6.7 |
| SWR | 2.5.1 |
| `react-markdown` | 10.1.0 (pinned exact; no plugins, no `img`) |
| Vitest | 5.1.2 |
| ESLint / Prettier | 10.17.0 / 3.10.3 |

### Switching model providers

Default is `AI_PROVIDER=google` with `AI_MODEL=gemini-3.5-flash-lite` (note: `gemini-2.5-flash` is deprecated and auto-routes to `gemini-3.5-flash-lite`). Free-tier RPM/TPM/RPD quotas are per-project in [Google AI Studio](https://aistudio.google.com/rate-limit).

To add **Anthropic** or **OpenAI**: install `@ai-sdk/anthropic` or `@ai-sdk/openai` and add a matching case in `src/agent/model.ts`. Uninstalled providers return `503 MODEL_UNAVAILABLE`.

---

## Project Status

Track the full build checklist in [`docs/PHASES.md`](docs/PHASES.md).

- **Completed:** Phase 0 (Foundation), 1a/1b (Classic CRUD), 1.5 (Google OAuth & rate limits), 2 (Streaming model), 3a/3b (Tools, loop & CLI), 4 (Chat UI), 5a/5b (Conversations & sidebar), 6a/6b (Confirmations, trace & evals), QA Batches A–D + QA-17, **7a/7b (Voice TTS & Mic input)**.
- **Next:** **Phase 8 (Deployment)** — Vercel + Supabase deployment runbook in [`docs/DEPLOY.md`](docs/DEPLOY.md).

---

## Troubleshooting

- **`/api/health` says database down:** Confirm PostgreSQL is running and `DATABASE_URL` in `.env.local` matches your local credentials and `todoagent_dev`.
- **Chat says the model is unavailable (`503`):** Check `AI_PROVIDER`, `AI_MODEL`, and the matching API key in `.env.local`.
- **Google sign-in redirect mismatch:** Verify `http://localhost:3000/api/auth/callback/google` is listed under Authorized redirect URIs in Google Cloud Console.
- **Mic / read-aloud button disabled:** Speech recognition and synthesis rely on browser Web Speech APIs; use Chrome or Edge for full voice support.

---

## Documentation

| File | What it is |
|---|---|
| [`AGENTS.md`](AGENTS.md) | Rules for AI coding agents and session protocol |
| [`docs/SRS.md`](docs/SRS.md) | Software Requirements Specification |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Layers, data model, flows, and ADRs |
| [`docs/DESIGN.md`](docs/DESIGN.md) | Design system & semantic color tokens |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Threats, controls, and secrets policy |
| [`docs/EVALS.md`](docs/EVALS.md) | Manual 36-case eval guide and pass-rate target |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | Vercel + Supabase deployment runbook |
| [`docs/PHASES.md`](docs/PHASES.md) | Build order and phase checklists |
| [`docs/QA_REPORT.md`](docs/QA_REPORT.md) | Manual QA log and fix status |
| [`docs/CONTEXT.md`](docs/CONTEXT.md) / [`PROGRESS.md`](docs/PROGRESS.md) / [`REPO.md`](docs/REPO.md) / [`TECHNICAL_DEPTH.md`](docs/TECHNICAL_DEPTH.md) | Project-memory docs |

### Using this repo with an AI coding agent

One phase = one session, following [`docs/PHASES.md`](docs/PHASES.md).

- Start a session with **`hello boss`** (reads `AGENTS.md` + the four memory docs and checks git state).
- Every agent reply starts with: `Hello boss | Phase <n> | Next: <next step> | Docs read: yes/no`.
- End a session with **`bye boss`** (updates the four memory docs and summarizes).
