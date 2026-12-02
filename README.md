# ServeMind — Restaurant OS

An integrated restaurant operating system: guests order from a QR code, kitchens cook from a live
display, managers run menus, stock and staff, and owners read the business — on one shared data
foundation, with AI as an intelligence layer over real operational records.

**Status: engineering foundation (M0).** No product features yet, by design. This repository
contains the environment, contracts, design system and data plumbing that the product will be built
on. See [`docs/planning/IMPLEMENTATION_TRACKER.md`](docs/planning/IMPLEMENTATION_TRACKER.md).

## Quick start

```bash
pnpm install
pnpm setup        # local .env files (never overwrites)
pnpm db:migrate   # embedded PostgreSQL — no server required
pnpm dev          # API :4000 · guest app :3000 · management app :3001
```

| URL                                | What                                        |
| ---------------------------------- | ------------------------------------------- |
| http://localhost:3000              | Guest app — foundation status page          |
| http://localhost:3000/design       | Design system gallery (tokens + primitives) |
| http://localhost:3001              | Management app                              |
| http://localhost:4000/docs         | API reference (OpenAPI, generated)          |
| http://localhost:4000/health/ready | Readiness probe (checks PostgreSQL)         |

## Repository layout

```
apps/
  api/              Fastify modular monolith (HTTP, contracts, migrations runner)
  customer-web/     Guest surface — QR menu, cart, order tracking
  management-web/   Owner / manager / staff surface
packages/
  contracts/        HTTP schemas + types shared by API and clients
  database/         Schema, migrations, seeds, driver factory, CLI
  design-tokens/    Two-layer design tokens (CSS source of truth)
  ui/               Shared React primitives + living gallery
docs/               PRD, engineering standards, design briefs, planning, ADRs
infrastructure/     Docker Compose for real PostgreSQL/Redis (optional)
```

## Stack

TypeScript · Node 22 · Fastify 5 · PostgreSQL (Drizzle ORM; PGlite for zero-setup local dev) ·
Next.js 16 · React 19 · Tailwind CSS v4 · TypeBox contracts · Zod config · Vitest · ESLint ·
Prettier · GitHub Actions.

Rationale and alternatives: [`docs/engineering/TECH_STACK.md`](docs/engineering/TECH_STACK.md),
[`docs/adr/`](docs/adr/).

## Commands

| Command                                                    | Does                                      |
| ---------------------------------------------------------- | ----------------------------------------- |
| `pnpm dev`                                                 | API + both web apps                       |
| `pnpm dev:api` / `dev:customer` / `dev:management`         | One surface                               |
| `pnpm check`                                               | Format, lint, types, tests (what CI runs) |
| `pnpm build`                                               | API bundle + both apps                    |
| `pnpm test`                                                | Vitest across all workspaces              |
| `pnpm db:migrate` / `db:generate` / `db:reset` / `db:seed` | Schema lifecycle                          |
| `pnpm api:openapi`                                         | Regenerate `docs/api/openapi.json`        |

## Documentation

| Start here                                                                                 |                                                                        |
| ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| [docs/README.md](docs/README.md)                                                           | Documentation index and reading order                                  |
| [docs/PRD.md](docs/PRD.md)                                                                 | Product requirements and system specification                          |
| [docs/engineering/AUDIT.md](docs/engineering/AUDIT.md)                                     | What this repository was, what it is now, and what blocks product work |
| [docs/engineering/DEVELOPMENT_ENVIRONMENT.md](docs/engineering/DEVELOPMENT_ENVIRONMENT.md) | Setup, env vars, database workflows                                    |
| [docs/engineering/CODING_STANDARDS.md](docs/engineering/CODING_STANDARDS.md)               | Review criteria                                                        |
| [docs/design/SCREEN_INVENTORY.md](docs/design/SCREEN_INVENTORY.md)                         | Every screen, by role                                                  |
| [docs/planning/IMPLEMENTATION_TRACKER.md](docs/planning/IMPLEMENTATION_TRACKER.md)         | Milestones, workstreams, next 30 tasks                                 |
| [CONTRIBUTING.md](CONTRIBUTING.md)                                                         | Definition of done                                                     |

## Status

Foundation (M0) is complete and green. The three specifications that gated product work are authored:

| Spec                                                               | Version | Content                                                       |
| ------------------------------------------------------------------ | ------- | ------------------------------------------------------------- |
| [docs/SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md)         | v1.0    | Modules, boundaries, flows, API, tenancy/security, AI, events |
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)                 | v1.0    | 113 tables, RLS, ledgers, indexing, retention                 |
| [docs/DEVELOPMENT_MASTER_PLAN.md](docs/DEVELOPMENT_MASTER_PLAN.md) | v1.0    | M0–M7 with deliverables, acceptance criteria and gates        |

Next: **M1 — Platform core** (tenancy, identity, RBAC, catalogue), starting with deliverable `M1-01`.
Details: [`docs/engineering/AUDIT.md` §4](docs/engineering/AUDIT.md).
