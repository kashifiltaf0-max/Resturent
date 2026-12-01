# Repository structure

```
restaurant-os/
├── apps/
│   ├── api/                     Fastify modular monolith (HTTP only)
│   │   ├── src/
│   │   │   ├── app.ts           composition root: plugins, error handler, routes
│   │   │   ├── server.ts        process entry: config, database, listen, shutdown
│   │   │   ├── modules/         one folder per business domain (owns its routes + services)
│   │   │   │   └── health/
│   │   │   └── platform/        cross-cutting, domain-free infrastructure
│   │   │       ├── config/      environment parsing and validation
│   │   │       ├── db/          database plugin (shared handle, shutdown hook)
│   │   │       ├── errors/      AppError + the single HTTP error handler
│   │   │       ├── logging/     Pino configuration and redaction
│   │   │       └── openapi/     Swagger/OpenAPI registration
│   │   ├── scripts/             operational scripts (OpenAPI export)
│   │   └── test/                integration tests that boot the real app
│   ├── customer-web/            guest app: QR entry, menu, cart, order tracking (Next.js)
│   └── management-web/          owner/manager/staff app (Next.js)
├── packages/
│   ├── contracts/               HTTP schemas + types shared by API and clients (TypeBox)
│   ├── database/                schema, migrations, seeds, driver factory, CLI
│   ├── design-tokens/           tokens.css (source of truth) + typed mirrors
│   └── ui/                      shared React primitives + design-system gallery
├── docs/
│   ├── PRD.md                   imported product requirements
│   ├── *.brief.md               imported commissions for the missing specifications
│   ├── adr/                     architecture decision records
│   ├── api/openapi.json         generated API contract (committed, diffed in review)
│   ├── design/                  screen inventory, Stitch prompt template, Stitch MCP notes, DESIGN.md
│   ├── engineering/             this documentation set
│   └── planning/                implementation tracker
├── infrastructure/
│   └── docker/                  docker-compose for PostgreSQL + Redis (developer opt-in)
├── scripts/                     repository-level scripts (env setup)
├── tests/                       (reserved) cross-app end-to-end tests
├── eslint.config.js             one lint config for every workspace
├── tsconfig.base.json           shared TypeScript settings
├── pnpm-workspace.yaml
└── package.json                 root scripts: dev, build, test, db:*, check
```

## Rules that keep the structure honest

1. **`apps/*` may depend on `packages/*`; never the reverse.** A package that imports an app is a
   dependency cycle waiting to happen.
2. **`packages/*` never import each other's internals.** Only the package's public entry
   (`@restaurant-os/ui`, `@restaurant-os/contracts`, …) may be imported.
3. **`platform/` is domain-free.** If a file in `platform/` mentions orders, menus or payments, it
   belongs in a module.
4. **A module owns its tables.** Another module reads them through that module's service interface
   or a domain event — never with a join across module boundaries. Enforced in review; see
   [`CODING_STANDARDS.md`](CODING_STANDARDS.md).
5. **Migrations are append-only.** Applied migrations are never edited; corrections are new
   migrations.
6. **`tests/` at the root is for flows that cross apps** (browser → API → database). Anything that
   fits inside one workspace belongs in that workspace's `test/`.

## Where new code goes

| You are adding…                                     | Put it in                                                               |
| --------------------------------------------------- | ----------------------------------------------------------------------- |
| A new business capability (orders, inventory)       | `apps/api/src/modules/<domain>/`                                        |
| A cross-cutting concern (rate limiting, auth guard) | `apps/api/src/platform/<concern>/`                                      |
| A request/response schema                           | `packages/contracts/src/<domain>.ts`                                    |
| A table                                             | `packages/database/src/schema/<domain>.ts` + a new migration            |
| A UI primitive (Button, Dialog)                     | `packages/ui/src/` + a gallery entry                                    |
| A design token                                      | `packages/design-tokens/src/tokens.css` (+ typed mirror if JS needs it) |
| A screen                                            | `apps/<app>/app/<route>/page.tsx`                                       |
| A decision with trade-offs                          | `docs/adr/NNNN-*.md`                                                    |
