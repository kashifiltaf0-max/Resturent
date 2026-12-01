# Repository Audit and Engineering Foundation

**Task:** PROMPT 0 — project audit and engineering foundation
**Date:** 2026-12-01
**Branch:** `arena/8c28ad4c-resturent`
**Author role:** Lead Software Architect / DevOps
**Scope:** prepare the repository for reliable development. No product features.

---

## 1. What the repository contained

Before this task the repository was a shell: a `README.md` and four documents imported from the
Google Drive folder `Resturent`.

```
Resturent/
├── README.md
└── docs/
    ├── README.md                            (import index)
    ├── PRD.md                               (ServeMind PRD + system specification, v1.0)
    ├── SYSTEM_ARCHITECTURE.brief.md          (instructions *for producing* SYSTEM_ARCHITECTURE.md)
    ├── DATABASE_SCHEMA.brief.md              (instructions *for producing* DATABASE_SCHEMA.md)
    └── DEVELOPMENT_MASTER_PLAN.brief.md      (instructions *for producing* DEVELOPMENT_MASTER_PLAN.md)
```

There was no `package.json`, no source code, no build, no tests, no CI, no database configuration,
no environment template and no design system. Every item below therefore had to be created rather
than adjusted.

### 1.1 Documents the task asked me to read

| Document                | Expected                  | Found                                     | Consequence                                                                                                  |
| ----------------------- | ------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| PRD                     | Product requirements      | ✅ `docs/PRD.md` — complete, v1.0         | Authoritative. Used for all product constraints.                                                             |
| System Architecture     | Approved technical design | ❌ Only the **brief** that commissions it | Technology choices had to be derived from PRD §7 and the brief, and recorded as ADRs for later ratification. |
| Database Schema         | Approved data model       | ❌ Only the **brief**                     | No domain tables were created. Schema conventions documented, migration pipeline built, tables deferred.     |
| Development Master Plan | Approved work breakdown   | ❌ Only the **brief**                     | Milestones M0–M7 come from the brief; the tracker records them as _provisional_ until the plan is authored.  |

This is the single most important finding of the audit — see **Blocker B1**.

---

## 2. Technology stack: approved vs. adopted

The PRD (§7 "System Architecture", §12 "Product Configuration and Extensibility", §18 "Critical
Product Principles") and the architecture brief fix the following as **approved**:

- multi-tenant SaaS from day one, organization ownership, branch-level isolation;
- modular monolith initially — explicitly **no** unnecessary microservices;
- PostgreSQL as the primary database;
- REST for application communication, WebSockets for live operations;
- event-driven background processing, Redis for caching and job coordination only;
- provider-independent AI that never writes to the transactional database directly;
- strict transactional consistency, auditability, observability.

Everything else (language, framework, ORM, frontend) was unspecified. The adopted stack and the
reasoning for each choice is in [`TECH_STACK.md`](TECH_STACK.md) and the ADRs. Summary:

| Concern          | Adopted                                                | Status vs. approved architecture                         |
| ---------------- | ------------------------------------------------------ | -------------------------------------------------------- |
| Language         | TypeScript 5.9, Node 22 LTS                            | Neutral                                                  |
| Backend          | Fastify 5, modular monolith, module folders per domain | ✅ satisfies "modular monolith, clear domain boundaries" |
| Database         | PostgreSQL, Drizzle ORM, SQL migrations                | ✅ satisfies "PostgreSQL primary datastore"              |
| Local database   | PGlite (PostgreSQL 17 compiled to WASM)                | ✅ same engine and SQL; no server needed                 |
| Web              | Next.js 16 App Router + React 19                       | Neutral                                                  |
| Styling          | Tailwind CSS v4 with semantic design tokens            | Neutral                                                  |
| Validation       | TypeBox for HTTP contracts, Zod for configuration      | Neutral                                                  |
| Realtime / Redis | Not installed yet                                      | ⏸ deferred to the milestone that first needs them        |
| AI layer         | Not started                                            | ⏸ deferred to M6                                         |

**Nothing in the approved architecture was changed.** The only decisions that touch it are
deferrals, recorded in ADR-0006.

---

## 3. Gaps found and how each was closed

| #   | Gap                         | Resolution                                                                                             | Evidence                                                                         |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| 1   | No repository structure     | pnpm workspace: `apps/*`, `packages/*`, `docs/*`, `infrastructure/*`, `tests/*`                        | [`REPOSITORY_STRUCTURE.md`](REPOSITORY_STRUCTURE.md)                             |
| 2   | No backend runtime          | Fastify modular monolith with composition root, health probes, error contract                          | `apps/api`                                                                       |
| 3   | No frontend runtime         | Next.js guest + management apps sharing one design system                                              | `apps/customer-web`, `apps/management-web`                                       |
| 4   | No database connectivity    | Drizzle + dual driver (Postgres / PGlite), pooling, readiness probe                                    | `packages/database`                                                              |
| 5   | No migration tooling        | `drizzle-kit generate`, SQL migrations, CLI (`migrate`, `reset`, `seed`, `status`, `ping`)             | `packages/database/src/cli.ts`                                                   |
| 6   | No environment management   | `.env.example` per app, Zod-validated config, fail-fast startup, `pnpm setup`                          | `apps/api/src/platform/config/env.ts`                                            |
| 7   | No lint / format / types    | ESLint 9 flat config, Prettier 3, `tsc --noEmit` in strict mode                                        | `eslint.config.js`, `tsconfig.base.json`                                         |
| 8   | No tests                    | Vitest: 27 tests across config, contracts, UI, error handling, migrations, health                      | `pnpm test`                                                                      |
| 9   | No API documentation        | OpenAPI 3.0.3 generated from route schemas, Swagger UI at `/docs`, artefact at `docs/api/openapi.json` | `docs/api/openapi.json`                                                          |
| 10  | No logging/error convention | Pino with redaction, request correlation ids, single error envelope                                    | [`LOGGING_AND_ERRORS.md`](LOGGING_AND_ERRORS.md)                                 |
| 11  | No design system            | Two-layer token system + 8 primitives + living gallery at `/design`                                    | [`DESIGN_SYSTEM.md`](DESIGN_SYSTEM.md)                                           |
| 12  | No screen plan for Stitch   | Screen inventory by role, prompt template, MCP capability notes, `DESIGN.md`                           | `docs/design/`                                                                   |
| 13  | No implementation tracking  | Tracker mapped to milestones M0–M7 and 21 workstreams                                                  | [`../planning/IMPLEMENTATION_TRACKER.md`](../planning/IMPLEMENTATION_TRACKER.md) |
| 14  | No CI                       | GitHub Actions: lint, format, types, tests, build, migration replay, real-Postgres job                 | `.github/workflows/ci.yml`                                                       |
| 15  | No local infrastructure     | Docker Compose for PostgreSQL + Redis for developers who want real services                            | `infrastructure/docker/docker-compose.yml`                                       |

---

## 4. Foundational blockers (reported, not worked around)

### B1 — The three downstream specifications do not exist

`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md` and `DEVELOPMENT_MASTER_PLAN.md` do not exist in the
repository _or_ in the Drive folder — only the briefs that commission them. This is a deliberate
stop-and-report item, because:

- **Domain tables cannot be designed yet.** The brief enumerates ~100 candidate entities and asks
  for a full column-level specification. Inventing tables now would create migrations that must be
  rewritten as soon as the real schema lands, and the PRD's first principle is "one source of truth".
  → The foundation migration therefore creates only the `app` schema, a `updated_at` trigger
  function and a tenant-context function. No product tables.
- **API surface for M1 cannot be contracted yet.** Identity, organizations, branches and RBAC are
  specified by the PRD at capability level; the entity and permission model comes from the schema
  document and the plan.
- **Milestones are provisional.** M0–M7 are taken from the Master Plan brief. When the plan is
  authored they must be reconciled, and the tracker says so explicitly.

**Impact:** foundation work (this task) is complete and unblocked. Product work (M1 onward) is
blocked until these documents exist.
**Recommendation:** author the three documents in dependency order (architecture → schema → plan)
using the briefs already in `docs/`. The stack adopted here satisfies the briefs' stated
constraints, so they can be written against it without rework.

### B2 — This sandbox cannot host PostgreSQL, Docker or Redis

The environment provides Node 22, npm/pnpm, git and Python; it has no PostgreSQL server, no Docker
daemon and no Redis, and outbound network is restricted to package registries. Rather than leave the
database unverifiable, the embedded PGlite driver (real PostgreSQL 17 compiled to WASM) is used for
local development, CI tests and the demo instance. The production `postgres` driver is implemented,
selected automatically by `DATABASE_URL`, and exercised by a dedicated CI job against `postgres:16`.

**Impact:** none on correctness of the code paths; the real-server path is verified in CI rather
than locally.
**Action for the team:** run `docker compose -f infrastructure/docker/docker-compose.yml up -d`
locally (or point `DATABASE_URL` at a managed instance) to work against a server.

### B3 — Google Stitch cannot be driven from here

Stitch exposes a hosted MCP endpoint (`stitch.googleapis.com`) that requires a Google API key and
OAuth/API-key authentication, and screen generation is asynchronous (minutes per screen). This agent
has no Stitch credentials and no MCP client, so **no screens were generated**.

**Impact:** none on the foundation. Everything Stitch needs is prepared: token definitions,
component conventions, a role-grouped screen inventory, a reusable prompt template, a `DESIGN.md`
for upload, and a documented import workflow.
**Action for the team:** follow [`../design/STITCH_MCP.md`](../design/STITCH_MCP.md) with a project
API key. Because Stitch output is HTML + screenshot, the import step is a manual re-implementation
against `@restaurant-os/ui` — by design, since Stitch HTML is not production code.

### B4 — Recorded, not blocking: realtime and caching are not installed

Redis, WebSockets and the event transport are approved but unused by any current code. Installing
them now would add infrastructure with no consumer — explicitly ruled out by the task
("do not create unnecessary infrastructure"). Deferred to M2 (realtime) and M3+ (Redis), tracked in
the tracker as `INF-06`/`INF-07`.

---

## 5. Verification performed

Every claim below was executed in this workspace, not assumed.

| Check                         | Command                                      | Result                                         |
| ----------------------------- | -------------------------------------------- | ---------------------------------------------- |
| Dependency install            | `pnpm install`                               | 515 packages, no peer warnings                 |
| Formatting                    | `pnpm format:check`                          | clean                                          |
| Linting                       | `pnpm lint`                                  | 0 errors                                       |
| Types (5 packages, strict)    | `pnpm typecheck`                             | clean                                          |
| Tests                         | `pnpm test`                                  | 27 passed                                      |
| Migration applies (in-memory) | `pnpm --filter @restaurant-os/database test` | 5 passed                                       |
| Migration applies (on-disk)   | `pnpm db:migrate`                            | `1 recorded migration(s)`                      |
| Idempotent replay             | `migrate()` twice                            | no error, still 1 record                       |
| API build                     | `pnpm --filter @restaurant-os/api build`     | success                                        |
| Web builds                    | `next build` ×2                              | success, 3 routes each, TS-checked             |
| API runtime                   | `GET /health`                                | `{"status":"ok",...}`                          |
| Readiness                     | `GET /health/ready`                          | `200`, postgres check `ok`, latency measured   |
| Error contract                | `GET /nope`                                  | `404` with `ErrorEnvelope`, request id present |
| OpenAPI                       | `GET /docs`, `GET /docs/json`                | `200`, 4 documented paths                      |
| Web → API proxy               | `GET localhost:3000/health`                  | API response through the Next rewrite          |
| Token compilation             | generated CSS                                | semantic tokens + dark overrides present       |

---

## 6. What a new developer can do after this task

1. `pnpm install && pnpm setup` — dependencies and local env files.
2. `pnpm db:migrate` — create the database (embedded, zero setup).
3. `pnpm dev` — API on `:4000`, guest app on `:3000`, management app on `:3001`.
4. Open `/docs` for the API reference, `/design` for the design system.
5. `pnpm check` — formatting, lint, types and tests in one command.

No product feature exists yet, and nothing pretends to: the only pages are a foundation status page
and the design-system gallery.
