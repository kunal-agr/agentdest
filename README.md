# AI Agent TODO

A TODO app with two ways to manage tasks:

1. **Classic mode:** normal list, forms and filters.
2. **Agent mode:** chat (and later voice). An LLM chooses tools, the tools call the same `TaskService`, and results go back to the model for the final answer.

The TODO domain is a vehicle for learning how an AI agent works internally.

## Status

Track progress in [`docs/PHASES.md`](docs/PHASES.md). Current phase: **3b (complete)**.

## Documentation

| File | What it is |
|---|---|
| [`AGENTS.md`](AGENTS.md) | Rules for AI coding agents and session protocol |
| [`docs/SRS.md`](docs/SRS.md) | Requirements (what to build) |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Layers, folder structure, data model, flows |
| [`docs/DEPLOY.md`](docs/DEPLOY.md) | Vercel + Supabase deployment runbook, migrations, env vars, rollback |
| [`docs/PHASES.md`](docs/PHASES.md) | Build order with checklists |
| [`docs/SECURITY.md`](docs/SECURITY.md) | Threats and controls |
| [`docs/DESIGN.md`](docs/DESIGN.md) | UI design system and tokens (read before UI phases) |
| [`docs/CONTEXT.md`](docs/CONTEXT.md) | Session memory: what happened, current focus, next step |
| [`docs/PROGRESS.md`](docs/PROGRESS.md) | Session memory: phase and checklist status |
| [`docs/REPO.md`](docs/REPO.md) | Session memory: folder structure and file guide |
| [`docs/TECHNICAL_DEPTH.md`](docs/TECHNICAL_DEPTH.md) | Session memory: technical decisions, learnings, future ideas |

## Prerequisites

- Node.js (LTS) and npm
- PostgreSQL 13 or newer, installed natively (no Docker needed)
- A Google OAuth client ID & secret (needed from Phase 1.5)
- A Gemini API key by default (or Anthropic / OpenAI; needed from Phase 2)

## Setup

1. Create the databases:
   ```bash
   psql -U postgres -c "CREATE DATABASE todoagent_dev;"
   psql -U postgres -c "CREATE DATABASE todoagent_test;"
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create your env file and fill in the values:
   ```bash
   cp .env.example .env.local
   ```
4. Apply migrations (dev and test databases):
   ```bash
   npm run db:migrate
   npm run db:migrate:test
   ```
5. Start the app:
   ```bash
   npm run dev
   ```
   Open http://localhost:3000 and check http://localhost:3000/api/health.

## Scripts

| Script | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` | Production build |
| `npm run lint` / `npm run typecheck` | Static checks |
| `npm run test` | Unit, mocked-agent tests (no network) |
| `npm run test:integration` | Tests against `todoagent_test` (refuses to run against `todoagent_dev`) |
| `npm run test:live` | Real model calls (manual, costs money) |
| `npm run eval` | Manual eval suite against `todoagent_test` (36 cases, `--limit N`, `--case <id>`; see `docs/EVALS.md`). Last run: **35/36 (97.2%)** (failing case: `<failing-case-id — fill in>`). |
| `npm run agent:cli` | Run the agent in the terminal and print every step (requires `--user <users.id>`) |
| `npm run db:generate` / `db:migrate` / `db:migrate:test` / `db:studio` | Database migrations (dev & test) and viewer |

## Running the Agent CLI

`npm run agent:cli` runs one prompt against `todoagent_dev` (it refuses to run against any other database) and prints every step, tool call, argument, result, final answer, step count, and token usage.

1. Sign in once in the browser (`npm run dev` → sign in with Google).
2. Open Drizzle Studio:
   ```bash
   npm run db:studio
   ```
3. Copy your `id` from the `users` table.
4. Run a prompt (remember `--` before CLI flags in npm):
   ```bash
   npm run agent:cli -- --user <your-user-id> "add task buy milk tomorrow 5pm"
   ```

## Manual Agent Mode Prompts (English & Hinglish)

Switch to **Agent** mode in the top header and test these prompts manually:

- `"kal 5 baje milk lana add kar"` — should either ask AM/PM if unclear or create the task in `APP_TIMEZONE` with a `Create task` tool card.
- `"aaj 7pm ko gym jaana add kar"` — unambiguous Hinglish create.
- `"mera pending high priority tasks dikhao"` — should call `getAllTasks` / `getPendingTasks` and reply in Hinglish.
- `"Add task submit quarterly report tomorrow at 3pm"` — English create; switching back to **Classic** mode should show it without manual refresh.
- `"complete the milk task"` — should search first (`getAllTasks`), then call `completeTask`.
- `"delete the milk task"` — should show a neutral **"Waiting for confirmation"** card stating the task has **NOT** been deleted yet (full Confirm/Cancel flow arrives in Phase 6).

### Voice input (Phase 7b — manual Hinglish test notes)

Browser speech-to-text (`SpeechRecognition` / `webkitSpeechRecognition`) works best in Chrome or Edge. Transcripts **only fill the chat box** — nothing is sent until you press **Send**. Open **Voice settings** to switch between `en-IN` (default) and `hi-IN`.

Try these phrases manually and verify the transcript before sending:

- **`en-IN`:** `"add task buy milk tomorrow at 5 pm"`, `"show my pending high priority tasks"`, `"complete the milk task"`
- **`hi-IN` (or Hinglish):** `"kal subah 9 baje dentist appointment add kar"`, `"aaj ke pending tasks dikhao"`, `"milk wala task complete kar do"`

Note: browsers may send microphone audio to their built-in speech service. A one-time privacy notice appears before first mic use.

## Environment variables

See `.env.example`. Real keys go only in `.env.local`, which is never committed.

> **Data notice:** This is a demo app. Please do not store sensitive, confidential, or regulated personal data in tasks or chat messages (especially when running on the Gemini API free tier). See [`docs/DEPLOY.md`](docs/DEPLOY.md) for production deployment notes.

## Tech versions

Fill this in at the end of Phase 0 with the installed versions.

| Tool | Version |
|---|---|
| Node.js | 24.11.0 |
| npm | 11.6.1 |
| Next.js | 16.5.3 |
| React | 19.3.1 |
| Tailwind CSS | 4.3.5 |
| TypeScript | 6.0.3 |
| Drizzle ORM | 0.45.4 |
| drizzle-kit | 0.31.11 |
| pg | 8.23.1 |
| Zod | 4.6.7 |
| Vitest | 5.1.2 |
| ESLint | 10.17.0 |
| Prettier | 3.10.3 |
| AI SDK (`ai`) | 7.1.18 |
| `@ai-sdk/google` | 4.0.148 |
| `@ai-sdk/react` | 4.0.214 |
| `react-markdown` | 10.1.0 (pinned exact; no plugins, no `img`, http/https links only) |
| `next-auth` | 5.0.0-beta.32 (pinned exact; see ADR #10) |
| `@auth/drizzle-adapter` | 1.11.3 |
| PostgreSQL | 19 (local install) |

### Model provider note (SRS D-4)

- Default provider is `google` (`AI_PROVIDER=google`). Only `@ai-sdk/google` is installed right now.
- Verified against the official Gemini API docs (`ai.google.dev`): `gemini-2.5-flash` is deprecated and auto-routes to **`gemini-3.5-flash-lite`**. Recommended `AI_MODEL` value for free-tier prototyping is `gemini-3.5-flash-lite` (supports native tool calling). Exact free-tier RPM/TPM/RPD quotas are project-specific at Google AI Studio (`aistudio.google.com/rate-limit`).
- **Adding another provider (`anthropic` or `openai`):** install its `@ai-sdk/<provider>` package and add one case in `src/agent/model.ts`. Uninstalled providers return `503 MODEL_UNAVAILABLE`.

## Troubleshooting

- **`/api/health` says database down:** check that PostgreSQL is running and `DATABASE_URL` is correct.
- **Chat says the model is unavailable:** check `AI_PROVIDER`, `AI_MODEL` and the matching API key.
- **Voice button missing:** use Chrome or Edge; other browsers may not support speech recognition.

## Using this repo with an AI coding agent

One phase = one session, following `docs/PHASES.md`.

- Start a session with **`hello boss`**: the agent reads `AGENTS.md` and the four memory docs (`CONTEXT.md`, `PROGRESS.md`, `REPO.md`, `TECHNICAL_DEPTH.md`) and reports where we are.
- Every agent reply starts with: `Hello boss | Phase <n> | Next: <next step> | Docs read: yes/no`. If it is missing or wrong, end the session.
- End a session with **`bye boss`**: the agent updates the four memory docs and tick boxes in `docs/PHASES.md`, summarizes, and stops.

Then kick off the phase with:

> Read AGENTS.md and docs/SRS.md. Implement only Phase N from docs/PHASES.md. Show your implementation plan first and wait for my approval before writing code.
