# Repository Guide

Folder structure and what each file does. Keep this updated as files are added or moved.

## Current structure

```
todo-agent/
├── .env.example                      Environment variable names and safe defaults (no secrets)
├── .gitignore                        Ignores node_modules, .next, .env* (except .env.example), build output
├── .prettierignore                   Paths skipped by Prettier
├── .prettierrc                       Prettier formatting settings
├── AGENTS.md                         Rules for AI coding agents, session protocol, strict secrets access rules
├── README.md                         Setup instructions, scripts, exact installed versions, status
├── drizzle.config.ts                 Drizzle Kit config (explicitly loads .env.local via dotenv)
├── eslint.config.mjs                 ESLint flat config + layer-boundary no-restricted-imports rules
├── next.config.ts                    Next.js configuration
├── package.json                      Dependencies and Windows-safe npm scripts
├── postcss.config.mjs                PostCSS config with @tailwindcss/postcss (Tailwind v4)
├── tsconfig.json                     Strict TypeScript config with @/* -> ./src/*
├── vitest.config.ts                  Unit and agent tests config
├── vitest.integration.config.ts      Integration tests config (runs setup.ts against DATABASE_URL_TEST)
├── drizzle/
│   └── 0000_skinny_hellcat.sql       Initial migration: tasks table, task_priority enum, 2 indexes
├── scripts/
│   └── migrate-test.ts               Loads .env.local, guards against todoagent_dev, migrates DATABASE_URL_TEST
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── health/route.ts       GET /api/health (returns app + database connectivity status)
│   │   │   └── tasks/
│   │   │       ├── route.ts          GET /api/tasks (list/filter/sort), POST /api/tasks (create)
│   │   │       └── [id]/
│   │   │           ├── route.ts      GET/PATCH/DELETE /api/tasks/:id
│   │   │           └── complete/route.ts  POST /api/tasks/:id/complete (idempotent)
│   │   ├── globals.css               Tailwind v4 @import + DESIGN.md CSS variables wired via @theme inline
│   │   ├── layout.tsx                Root layout loading Inter, Manrope, and JetBrains Mono fonts
│   │   └── page.tsx                  Minimal Phase 0 placeholder page
│   ├── db/
│   │   ├── client.ts                 Lazy Drizzle + pg Pool client, health check, pool close helper
│   │   ├── schema.ts                 Drizzle schema (tasks table, task_priority enum, indexes)
│   │   └── url.ts                    resolveDatabaseUrl() and assertNotDevDatabase() guard
│   ├── lib/
│   │   ├── current-user.ts           getCurrentUserId() stub returning 'local-user' (Auth.js in Phase 1.5)
│   │   ├── env.ts                    Zod-validated environment parser with cached getEnv()
│   │   ├── errors.ts                 AppError and HTTP-mapped subclasses
│   │   ├── http.ts                   handleRoute(), mapErrorToResponse(), parseJsonBody()
│   │   └── logger.ts                 Structured JSON logger respecting LOG_LEVEL
│   ├── agent/tools/.gitkeep          Placeholder (Phase 3)
│   ├── components/{chat,tasks,ui}/.gitkeep  Placeholders (Phases 1b, 4, 6, 7)
│   ├── repositories/
│   │   └── task.repository.ts        TaskRepository interface + Drizzle implementation (user_id scoped, transactional bulk)
│   ├── services/
│   │   └── task.service.ts           TaskService (CRUD, getPending, bulkCreate, bulkUpdate, bulkDelete)
│   └── validation/
│       └── task.schema.ts            Shared Zod v4 schemas (create, update, list query, id, bulk max 50)
├── tests/
│   ├── agent/.gitkeep                Placeholder (Phase 3)
│   ├── live/.gitkeep                 Placeholder (Phase 2)
│   ├── integration/
│   │   ├── health.test.ts            Integration test verifying /api/health + tasks query on todoagent_test
│   │   ├── setup.ts                  Loads .env.local, enforces assertNotDevDatabase(), sets DATABASE_URL
│   │   ├── task.repository.test.ts   Repo tests: isolation, LIKE escaping, sorting, bulk rollback
│   │   └── tasks.api.test.ts         Route tests: CRUD, updatedAt, idempotent complete, 400 vs 404
│   └── unit/
│       ├── foundation.test.ts        Unit tests for env parsing, todoagent_dev guard, error mapping
│       └── task.service.test.ts      TaskService unit tests with mocked TaskRepository (incl. bulk limits)
└── docs/
    ├── API.md                        REST API reference generated from Phase 1a endpoints
    ├── ARCHITECTURE.md               Layers, normative folder structure, data model, flows, ADRs
    ├── CONTEXT.md                    Session memory: what happened, current focus, next step
    ├── DESIGN.md                     UI design system, semantic color tokens, component specs
    ├── PHASES.md                     Build order and phase checklists (Phases 0 & 1a complete)
    ├── PROGRESS.md                   Session memory: phase and checklist status
    ├── REPO.md                       Session memory: folder structure and file guide (this file)
    ├── SECURITY.md                   Threats, controls (T6 references AGENTS.md secrets rules), checklists
    ├── SRS.md                        Software Requirements Specification
    └── TECHNICAL_DEPTH.md            Session memory: technical decisions, learnings, future ideas
```

Note: `docs/DESIGN.md` is a UI reference document (read before Phases 1, 1.5, 4, and 7). It is **not** one of the four session-start memory docs.
