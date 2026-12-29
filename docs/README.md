# Project documentation

Source of truth for **ServeMind** — a multi-tenant, multi-branch Restaurant Operating System
(working name: _Restaurant OS_).

## Reading order

```
1. PRD.md                              what we are building and why
   SYSTEM_ARCHITECTURE.md              how the system is structured
   DATABASE_SCHEMA.md                  how data is modelled and protected
   DEVELOPMENT_MASTER_PLAN.md          how it gets built, in which order
2. engineering/AUDIT.md                where the repository stands, what blocks what
3. engineering/TECH_STACK.md + adr/    what it is built with, and the alternatives rejected
4. engineering/DEVELOPMENT_ENVIRONMENT  how to run it
5. engineering/CODING_STANDARDS         how to write it
6. engineering/API_CONVENTIONS          how surfaces talk
7. engineering/LOGGING_AND_ERRORS       how failures behave
8. DATABASE_SCHEMA.md                  every table, column, index, policy and ledger
9. engineering/DESIGN_SYSTEM            how it looks and feels
10. design/SCREEN_INVENTORY             every screen, by role
11. planning/IMPLEMENTATION_TRACKER     milestones, workstreams, next tasks
```

## Specifications

| File                                                     | Status                                                                    | Origin                                   |
| -------------------------------------------------------- | ------------------------------------------------------------------------- | ---------------------------------------- |
| [PRD.md](PRD.md)                                         | ✅ Authoritative, v1.0                                                    | Imported from Drive `Resturent`          |
| [SYSTEM_ARCHITECTURE.md](SYSTEM_ARCHITECTURE.md)         | ✅ Authored, v1.0 — modules, boundaries, flows, API, security, AI, events | Derived from PRD + brief                 |
| [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md)                 | ✅ Authored, v1.5 — 114-table target (54 live), RLS, ledgers, retention   | Derived from PRD + architecture          |
| [DEVELOPMENT_MASTER_PLAN.md](DEVELOPMENT_MASTER_PLAN.md) | ✅ Authored, v1.0 — milestones M0–M7 with acceptance criteria             | Derived from PRD + architecture + schema |

All four specifications are now present and consistent with each other and with the foundation that was
built from the PRD plus the briefs. Every decision taken before they existed is recorded in an ADR and
has been reviewed against them ([`adr/README.md`](adr/README.md)). The `.brief.md` files remain as the
original commissions and are historical. Product work is unblocked: M1 starts with
[`DEVELOPMENT_MASTER_PLAN.md` §5](DEVELOPMENT_MASTER_PLAN.md).

## Engineering

| File                                                                             | Covers                                                                     |
| -------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| [engineering/AUDIT.md](engineering/AUDIT.md)                                     | Repository audit, gaps closed, blockers, verification log                  |
| [engineering/ACCESS_CONTROL.md](engineering/ACCESS_CONTROL.md)                   | Sessions, permissions, roles, invitations, isolation layers, audit trail   |
| [engineering/TECH_STACK.md](engineering/TECH_STACK.md)                           | Every technology choice, why, and what was rejected                        |
| [engineering/REPOSITORY_STRUCTURE.md](engineering/REPOSITORY_STRUCTURE.md)       | Directory map, boundaries, where new code goes                             |
| [engineering/DEVELOPMENT_ENVIRONMENT.md](engineering/DEVELOPMENT_ENVIRONMENT.md) | Prerequisites, first run, env vars, database workflows, troubleshooting    |
| [engineering/CODING_STANDARDS.md](engineering/CODING_STANDARDS.md)               | Naming, types, module boundaries, DTOs, commits                            |
| [engineering/API_CONVENTIONS.md](engineering/API_CONVENTIONS.md)                 | Versioning, verbs, pagination, idempotency, error codes, realtime channels |
| [engineering/LOGGING_AND_ERRORS.md](engineering/LOGGING_AND_ERRORS.md)           | Log shape and levels, redaction, error taxonomy, client behaviour          |
| [engineering/DATABASE_CONVENTIONS.md](engineering/DATABASE_CONVENTIONS.md)       | Tenancy, types, indexing, migration rules (elaborates DATABASE_SCHEMA.md)  |
| [engineering/DESIGN_SYSTEM.md](engineering/DESIGN_SYSTEM.md)                     | Tokens, components, states, accessibility, density                         |
| [engineering/TESTING_STRATEGY.md](engineering/TESTING_STRATEGY.md)               | Layers, what must be tested, milestone gates                               |
| [engineering/PAYMENTS.md](engineering/PAYMENTS.md)                               | Provider seam, money model, ledger, webhooks, refunds, shift close         |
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

## Agent documents (2026-12-29)

The working documents of this session's engineering agent. They are not specifications — they are
the standing brief, the ambiguity register and an independent audit of this repository, kept
separate from the specs above so the specs stay the product source of truth.

| File                                                               | Status                                                 | Notes                                                                                                                     |
| ------------------------------------------------------------------ | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| [`../AGENT_BRIEF.md`](../AGENT_BRIEF.md)                           | Pinned 2026-12-29                                      | Standing brief for all agents; verbatim + project binding                                                                 |
| [`DECISIONS.md`](DECISIONS.md)                                     | Live — D-001 … D-019 + team-lead D1–D13 (pending text) | Ambiguity register (assumption · impact · reversible default)                                                             |
| [`PRODUCT_THESIS.md`](PRODUCT_THESIS.md)                           | ⚠️ **Placeholder**                                     | Named source document not supplied — no §N citation valid (D-001)                                                         |
| [`TECHNICAL_SPECIFICATION.md`](TECHNICAL_SPECIFICATION.md)         | ⚠️ **Placeholder**                                     | Named source document not supplied — no §N citation valid (D-001)                                                         |
| [`audit/PROJECT_AUDIT.md`](audit/PROJECT_AUDIT.md)                 | Audit, 2026-12-29                                      | What exists on every surface, what works with evidence, mock-data map, defects BUG-01…BUG-07 (fixed), dependency versions |
| [`audit/SYSTEM_ARCHITECTURE.md`](audit/SYSTEM_ARCHITECTURE.md)     | Audit, 2026-12-29                                      | Current architecture vs a four-layer target (Mermaid)                                                                     |
| [`audit/GAP_ANALYSIS.md`](audit/GAP_ANALYSIS.md)                   | Audit, 2026-12-29                                      | Spec section → Exists / Partial / Missing / Conflicts, with evidence                                                      |
| [`audit/DATABASE_SCHEMA.md`](audit/DATABASE_SCHEMA.md)             | Audit, 2026-12-29                                      | 54 built tables vs the 114-table target → final list, additions, redundancy, ERD                                          |
| [`audit/SECURITY_PLAN.md`](audit/SECURITY_PLAN.md)                 | Audit, 2026-12-29                                      | RLS model, auth helpers, QR token model, secrets per environment, Supabase migration path                                 |
| [`audit/FEATURE_STATUS_MATRIX.md`](audit/FEATURE_STATUS_MATRIX.md) | Audit, 2026-12-29                                      | One row per feature: status + blocking dependency                                                                         |
| [`audit/DEVELOPMENT_ROADMAP.md`](audit/DEVELOPMENT_ROADMAP.md)     | Audit, 2026-12-29                                      | Phase 0 → M7 sequence, gates, risks                                                                                       |

## Conventions for these documents

- Documents are reviewed like code; a decision change is a pull request.
- `PRD.md` and the three `*.brief.md` files are imported verbatim and are not reformatted — treat them
  as external specifications.
- Every engineering document states the _reason_ for a rule, not only the rule.
