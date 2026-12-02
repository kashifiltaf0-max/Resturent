# ServeMind — Restaurant OS

An integrated restaurant operating system: guests order from a QR code, kitchens cook from a live
display, managers run menus, stock and staff, and owners read the business — on one shared data
foundation, with AI as an intelligence layer over real operational records.

**Status: M2 complete — restaurant setup, menu and catalogue management.** On top of the M1 platform
(authentication, organizations, restaurants, branches, memberships, invitations, RBAC, audit logging),
a manager can now configure a restaurant profile, branch settings and opening hours, lay out seating
areas and tables, issue a QR code per table, build categories, products, variants and modifiers, compose
and **publish** a versioned menu, and read pricing back from the server before anything is written.
Twenty-four management screens call the real API. The customer ordering loop (cart → order → kitchen)
is next, tracked as **M2b**. See
[`docs/planning/IMPLEMENTATION_TRACKER.md`](docs/planning/IMPLEMENTATION_TRACKER.md).

## Quick start

```bash
pnpm install
pnpm setup        # local .env files (never overwrites)
pnpm db:migrate   # embedded PostgreSQL — no server required
pnpm dev          # API :4000 · guest app :3000 · management app :3001
```

| URL                                | What                                          |
| ---------------------------------- | --------------------------------------------- |
| http://localhost:3000              | Guest app — foundation status page (M2b next) |
| http://localhost:3000/design       | Design system gallery (tokens + primitives)   |
| http://localhost:3001              | Management app — setup, menus, products, team |
| http://localhost:4000/docs         | API reference (OpenAPI, generated)            |
| http://localhost:4000/health/ready | Readiness probe (checks PostgreSQL)           |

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
| [docs/DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md)                 | v1.2    | 114-table target (36 live), RLS, ledgers, indexing, retention |
| [docs/DEVELOPMENT_MASTER_PLAN.md](docs/DEVELOPMENT_MASTER_PLAN.md) | v1.0    | M0–M7 with deliverables, acceptance criteria and gates        |

Platform foundation (M1) is complete: a live end-to-end run covers register → organization →
restaurant → branch → invite → accept → access control, and tenant isolation is asserted at both the
repository and the database (RLS) layer. How it works:
[`docs/engineering/ACCESS_CONTROL.md`](docs/engineering/ACCESS_CONTROL.md).

M2 is complete: 36 tables, 6 cross-tenant-safe functions, 4 append-only tables enforced by grants,
**77 automated tests** (81 including the UI package) and **71 documented API paths**. Publishing freezes
an immutable snapshot — a later price change does not rewrite what guests were already served — and
every price change appends to `product_price_history`. The arithmetic (variant replaces base price,
modifier deltas per unit, service charge, tax base) is proved by test rather than by eye.

Not yet built, deliberately: dining sessions, cart, orders, kitchen display, payments, POS, promotions,
inventory, and any screen in the guest app beyond the foundation page. Details:
[`docs/engineering/AUDIT.md` §7](docs/engineering/AUDIT.md).
