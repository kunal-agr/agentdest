# AI Agent TODO

A TODO app with two ways to manage tasks:

1. **Classic mode:** normal list, forms and filters.
2. **Agent mode:** chat (and later voice). An LLM chooses tools, the tools call the same `TaskService`, and results go back to the model for the final answer.

The TODO domain is a vehicle for learning how an AI agent works internally.

## Status

Track progress in [`docs/PHASES.md`](docs/PHASES.md). Current phase: **0 (not started)**.

## Documentation

| File | What it is |
|---|---|
| [`AGENTS.md`](AGENTS.md) | Rules for AI coding agents and session protocol |
| [`docs/SRS.md`](docs/SRS.md) | Requirements (what to build) |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Layers, folder structure, data model, flows |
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
4. Apply migrations:
   ```bash
   npm run db:migrate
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
| `npm run test:integration` | Tests against `todoagent_test` |
| `npm run test:live` | Real model calls (manual, costs money) |
| `npm run db:generate` / `db:migrate` / `db:studio` | Database migrations and viewer |
| `npm run agent:cli` | Run the agent in the terminal and print each step (Phase 3) |

## Environment variables

See `.env.example`. Real keys go only in `.env.local`, which is never committed.

## Tech versions

Fill this in at the end of Phase 0 with the installed versions.

| Tool | Version |
|---|---|
| Node.js | |
| Next.js | |
| TypeScript | |
| AI SDK (`ai`) | |
| Drizzle ORM | |
| PostgreSQL | |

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
