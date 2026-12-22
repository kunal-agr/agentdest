# Repository Guide

Folder structure and what each file does. Keep this updated as files are added or moved.
No application code exists yet (Phase 0 not started).

## Current structure

```
todo-agent/
├── .env.example              Environment variable names and safe defaults (no secrets)
├── .gitignore                Ignores node_modules, .next, .env* (except .env.example), build output, OS files
├── AGENTS.md                 Rules for AI coding agents and the session protocol
├── README.md                 Setup instructions, documentation index, scripts, status
└── docs/
    ├── ARCHITECTURE.md       Layers, normative folder structure, data model, flows, error model, ADRs
    ├── CONTEXT.md            Session memory: what happened, current focus, next step
    ├── DESIGN.md             UI design system, semantic color tokens, component specs (read before UI phases)
    ├── PHASES.md             Build order and phase checklists
    ├── PROGRESS.md           Session memory: phase and checklist status
    ├── REPO.md               Session memory: folder structure and file guide (this file)
    ├── SECURITY.md           Threats, controls, tool authorization rules, auth/deploy checklists
    ├── SRS.md                Software Requirements Specification (single source of truth for requirements & tools)
    └── TECHNICAL_DEPTH.md    Session memory: technical decisions, learnings, future ideas
```

Note: `docs/DESIGN.md` is a UI reference document (read before Phases 1, 1.5, 4, and 7). It is **not** one of the four session-start memory docs.
