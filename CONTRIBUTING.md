# Contributing

## Setup

```bash
pnpm install
pnpm setup        # local .env files
pnpm db:migrate   # embedded PostgreSQL, no server needed
pnpm dev          # API :4000 · guest :3000 · management :3001
```

Full environment details: [`docs/engineering/DEVELOPMENT_ENVIRONMENT.md`](docs/engineering/DEVELOPMENT_ENVIRONMENT.md).

## Before you open a pull request

```bash
pnpm check        # format, lint, types, tests (exactly what CI runs)
pnpm build        # API bundle + both apps
pnpm api:openapi  # if you touched a route or contract — commit the result
```

## Definition of done

A change is complete only when:

- [ ] the requirement it implements is stated in the pull request;
- [ ] API contracts are updated and `docs/api/openapi.json` is regenerated (if routes changed);
- [ ] migrations are included and replay cleanly from an empty database (if the schema changed);
- [ ] permissions and tenant scope are enforced and tested (if data is touched);
- [ ] tests cover the new behaviour, including the failure paths;
- [ ] errors use `AppError` with a stable code, and nothing internal leaks to the client;
- [ ] empty, loading and error states exist for any new screen;
- [ ] documentation or an ADR is updated when a decision was made;
- [ ] no secrets, credentials or customer data are in the diff.

## Conventions

- [Coding standards](docs/engineering/CODING_STANDARDS.md) · [API conventions](docs/engineering/API_CONVENTIONS.md) ·
  [Database conventions](docs/engineering/DATABASE_CONVENTIONS.md) ·
  [Design system](docs/engineering/DESIGN_SYSTEM.md)
- Conventional commits: `feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`.
- One logical change per pull request.
- Screens: follow the [screen inventory](docs/design/SCREEN_INVENTORY.md) and the
  [Stitch workflow](docs/design/STITCH_MCP.md); rebuild generated designs with `@restaurant-os/ui`,
  never ship generated HTML.

## What needs an ADR

A decision that is expensive to reverse, changes an approved constraint, or picks between real
alternatives (storage engine, transport, auth model, a new external dependency in a critical path).
