# Project documentation

Source of truth for **ServeMind** — a multi-tenant, multi-branch Restaurant Operating System
(working name: _Restaurant OS_).

## Reading order

```
1. PRD.md                              what we are building and why
2. engineering/AUDIT.md                where the repository stands, what blocks what
3. engineering/TECH_STACK.md + adr/    what it is built with, and the alternatives rejected
4. engineering/DEVELOPMENT_ENVIRONMENT  how to run it
5. engineering/CODING_STANDARDS         how to write it
6. engineering/API_CONVENTIONS          how surfaces talk
7. engineering/LOGGING_AND_ERRORS       how failures behave
8. engineering/DATABASE_CONVENTIONS     how data is shaped (provisional until the schema exists)
9. engineering/DESIGN_SYSTEM            how it looks and feels
10. design/SCREEN_INVENTORY             every screen, by role
11. planning/IMPLEMENTATION_TRACKER     milestones, workstreams, next tasks
```

## Specifications

| File                       | Status                                                                                              | Origin                          |
| -------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------- |
| [PRD.md](PRD.md)           | ✅ Authoritative, v1.0                                                                              | Imported from Drive `Resturent` |
| SYSTEM_ARCHITECTURE.md     | ❌ **Missing** — commission in [SYSTEM_ARCHITECTURE.brief.md](SYSTEM_ARCHITECTURE.brief.md)         | —                               |
| DATABASE_SCHEMA.md         | ❌ **Missing** — commission in [DATABASE_SCHEMA.brief.md](DATABASE_SCHEMA.brief.md)                 | —                               |
| DEVELOPMENT_MASTER_PLAN.md | ❌ **Missing** — commission in [DEVELOPMENT_MASTER_PLAN.brief.md](DEVELOPMENT_MASTER_PLAN.brief.md) | —                               |

The three missing documents are the reason product work is blocked. Foundation work was derived from
the PRD plus the briefs; every derived decision is recorded in an ADR so it can be ratified or
replaced once those documents exist. See [engineering/AUDIT.md §4](engineering/AUDIT.md).

## Engineering

| File                                                                             | Covers                                                                     |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [engineering/AUDIT.md](engineering/AUDIT.md)                                     | Repository audit, gaps closed, blockers, verification log                  |
| [engineering/TECH_STACK.md](engineering/TECH_STACK.md)                           | Every technology choice, why, and what was rejected                        |
| [engineering/REPOSITORY_STRUCTURE.md](engineering/REPOSITORY_STRUCTURE.md)       | Directory map, boundaries, where new code goes                             |
| [engineering/DEVELOPMENT_ENVIRONMENT.md](engineering/DEVELOPMENT_ENVIRONMENT.md) | Prerequisites, first run, env vars, database workflows, troubleshooting    |
| [engineering/CODING_STANDARDS.md](engineering/CODING_STANDARDS.md)               | Naming, types, module boundaries, DTOs, commits                            |
| [engineering/API_CONVENTIONS.md](engineering/API_CONVENTIONS.md)                 | Versioning, verbs, pagination, idempotency, error codes, realtime channels |
| [engineering/LOGGING_AND_ERRORS.md](engineering/LOGGING_AND_ERRORS.md)           | Log shape and levels, redaction, error taxonomy, client behaviour          |
| [engineering/DATABASE_CONVENTIONS.md](engineering/DATABASE_CONVENTIONS.md)       | Tenancy, types, indexing, migration rules (provisional)                    |
| [engineering/DESIGN_SYSTEM.md](engineering/DESIGN_SYSTEM.md)                     | Tokens, components, states, accessibility, density                         |
| [engineering/TESTING_STRATEGY.md](engineering/TESTING_STRATEGY.md)               | Layers, what must be tested, milestone gates                               |
| [api/openapi.json](api/openapi.json)                                             | Generated API contract (committed; diffed in review)                       |

## Design

| File                                                                 | Covers                                                             |
| -------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [design/SCREEN_INVENTORY.md](design/SCREEN_INVENTORY.md)             | ~60 screens by role, device targets, milestones, Stitch batches    |
| [design/STITCH_PROMPT_TEMPLATE.md](design/STITCH_PROMPT_TEMPLATE.md) | Reusable prompt, slot guidance, worked example                     |
| [design/STITCH_MCP.md](design/STITCH_MCP.md)                         | Stitch MCP capabilities, import workflow, review checklist         |
| [design/DESIGN.md](design/DESIGN.md)                                 | Design brief uploaded to Stitch (colours, type, components, voice) |

## Planning and decisions

- [planning/IMPLEMENTATION_TRACKER.md](planning/IMPLEMENTATION_TRACKER.md) — milestones M0–M7,
  21 workstreams, the next 30 engineering tasks, definition of done.
- [adr/](adr/) — architecture decision records 0001–0006.

## Conventions for these documents

- Documents are reviewed like code; a decision change is a pull request.
- `PRD.md` and the three `*.brief.md` files are imported verbatim and are not reformatted — treat them
  as external specifications.
- Every engineering document states the _reason_ for a rule, not only the rule.
