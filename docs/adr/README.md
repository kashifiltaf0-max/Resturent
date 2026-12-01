# Architecture decision records

One file per decision that is expensive to reverse. Format: Context → Decision → Consequences →
Alternatives considered.

Status values: `Proposed` (needs ratification), `Accepted`, `Superseded by NNNN`, `Rejected`.

| ADR                                           | Title                                       | Status   |
| --------------------------------------------- | ------------------------------------------- | -------- |
| [0001](0001-pnpm-workspace-monorepo.md)       | pnpm workspace monorepo                     | Accepted |
| [0002](0002-fastify-modular-monolith.md)      | Fastify modular monolith                    | Accepted |
| [0003](0003-drizzle-postgres-pglite.md)       | Drizzle ORM with PostgreSQL and PGlite      | Accepted |
| [0004](0004-nextjs-tailwind-design-tokens.md) | Next.js, Tailwind v4 and two-layer tokens   | Accepted |
| [0005](0005-contracts-typebox-zod.md)         | TypeBox for HTTP contracts, Zod for config  | Accepted |
| [0006](0006-deferred-infrastructure.md)       | Defer Redis, realtime and AI infrastructure | Accepted |

ADRs 0001–0006 were taken during the M0 foundation task, before `SYSTEM_ARCHITECTURE.md` exists. They
must be reviewed against that document when it is authored; where it disagrees, the document wins and
the ADR is superseded.
