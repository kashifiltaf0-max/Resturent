# Architecture decision records

One file per decision that is expensive to reverse. Format: Context → Decision → Consequences →
Alternatives considered.

Status values: `Proposed` (needs ratification), `Accepted`, `Superseded by NNNN`, `Rejected`.

| ADR                                                 | Title                                             | Status                     |
| --------------------------------------------------- | ------------------------------------------------- | -------------------------- |
| [0001](0001-pnpm-workspace-monorepo.md)             | pnpm workspace monorepo                           | Accepted                   |
| [0002](0002-fastify-modular-monolith.md)            | Fastify modular monolith                          | Accepted                   |
| [0003](0003-drizzle-postgres-pglite.md)             | Drizzle ORM with PostgreSQL and PGlite            | Accepted                   |
| [0004](0004-nextjs-tailwind-design-tokens.md)       | Next.js, Tailwind v4 and two-layer tokens         | Accepted                   |
| [0005](0005-contracts-typebox-zod.md)               | TypeBox for HTTP contracts, Zod for config        | Accepted                   |
| [0006](0006-deferred-infrastructure.md)             | Defer Redis, realtime and AI infrastructure       | Accepted (amended by 0007) |
| [0007](0007-realtime-outbox-analytics.md)           | SSE, transactional outbox, analytics/AI tables    | Accepted                   |
| [0008](0008-restaurant-brand-layer.md)              | Restaurant (brand) layer above branches           | Accepted                   |
| [0009](0009-tenant-transactions-run-as-app-role.md) | Tenant transactions run as `app_api`              | Accepted                   |
| [0010](0010-payments-provider-seam-and-ledger.md)   | Payments: provider seam, no live provider, ledger | Accepted                   |

ADRs 0001–0006 were taken during the M0 foundation task, before `SYSTEM_ARCHITECTURE.md` existed. They
have since been reviewed against `SYSTEM_ARCHITECTURE.md` v1.0 and `DATABASE_SCHEMA.md` v1.0:

| ADR                           | Review outcome                                                                    |
| ----------------------------- | --------------------------------------------------------------------------------- |
| 0001 pnpm monorepo            | Consistent with the architecture document — unchanged                             |
| 0002 Fastify modular monolith | Consistent — module boundaries in the document match the ADR's intent             |
| 0003 Drizzle + PGlite         | Consistent — dual driver retained exactly as decided                              |
| 0004 Next.js + tokens         | Consistent — the guest, management, POS and KDS surfaces use the same token layer |
| 0005 TypeBox contracts        | Consistent — the API architecture assumes shared contracts on every route         |
| 0006 Deferred infrastructure  | Deferral retained; the specific choices are now fixed by ADR-0007                 |

ADR-0007 is the first decision taken _after_ the specifications exist, and is the template for future
ones: the document decides, the ADR records why.
