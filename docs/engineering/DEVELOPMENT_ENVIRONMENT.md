# Development environment

## Prerequisites

| Tool    | Version                      | Notes                                                                 |
| ------- | ---------------------------- | --------------------------------------------------------------------- |
| Node.js | 22 LTS (`.nvmrc` pins major) | `nvm use` or any 22.x                                                 |
| pnpm    | 9 (via `corepack enable`)    | `packageManager` in `package.json` pins the exact version             |
| Docker  | optional                     | Only to run PostgreSQL/Redis locally instead of the embedded database |
| Git     | any recent                   |                                                                       |

No PostgreSQL, Redis or Docker installation is required to run, test or build the project.

## First run

```bash
pnpm install          # installs every workspace
pnpm setup            # copies .env.example → .env for each app (never overwrites)
pnpm db:migrate       # creates the embedded database and applies migrations
pnpm dev              # API :4000 · guest app :3000 · management app :3001
```

Useful URLs once running:

| URL                                | What                               |
| ---------------------------------- | ---------------------------------- |
| http://localhost:3000              | Guest app (foundation status page) |
| http://localhost:3000/design       | Design-system gallery              |
| http://localhost:3001              | Management app                     |
| http://localhost:4000/health       | API liveness                       |
| http://localhost:4000/health/ready | API readiness (checks PostgreSQL)  |
| http://localhost:4000/docs         | Swagger UI                         |
| http://localhost:4000/docs/json    | OpenAPI document                   |

## Environment variables

Configuration is validated at process start. A missing or malformed value stops the process with a
message naming the variable — never a silent `undefined` at request time.

### API (`apps/api/.env`)

| Variable                        | Default                       | Purpose                                                                                                               |
| ------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                      | `development`                 | `development` \| `test` \| `production`                                                                               |
| `SERVICE_NAME`                  | `serve-mind-api`              | Reported by `/health` and every log line                                                                              |
| `SERVICE_VERSION`               | `0.1.0`                       | Reported by `/health`; set from the build in CI                                                                       |
| `HOST`                          | `0.0.0.0`                     | Bind address (must stay `0.0.0.0` in containers)                                                                      |
| `PORT`                          | `4000`                        | Bind port                                                                                                             |
| `LOG_LEVEL`                     | `info`                        | `fatal`…`trace`, `silent` in tests                                                                                    |
| `LOG_PRETTY`                    | `false` (true in development) | Human-readable logs; always JSON in production                                                                        |
| `DOCS_ENABLED`                  | `true`                        | Swagger UI and `/docs/json`                                                                                           |
| `CORS_ORIGINS`                  | _(empty)_                     | Comma-separated allowlist. Empty in production = same-origin only                                                     |
| `DATABASE_DRIVER`               | auto                          | `postgres` or `pglite`. Inferred from `DATABASE_URL` when unset                                                       |
| `DATABASE_URL`                  | _(unset)_                     | PostgreSQL connection string. **Required in production**                                                              |
| `PGLITE_DATA_DIR`               | `<repo>/.data/pglite`         | Embedded database location; `:memory:` in tests                                                                       |
| `DATABASE_POOL_MAX`             | `10`                          | Connection pool ceiling                                                                                               |
| `DATABASE_SSL`                  | `false`                       | Force TLS to PostgreSQL                                                                                               |
| `AUTH_JWT_SECRET`               | dev-only value                | Access-token signing key. **At least 32 chars**; production refuses to boot on the development default                |
| `AUTH_ACCESS_TOKEN_TTL_SECONDS` | `900`                         | Access-token lifetime; the refresh cookie is what keeps a session alive                                               |
| `AUTH_REFRESH_TOKEN_TTL_DAYS`   | `30`                          | Refresh-token and session lifetime                                                                                    |
| `APP_PUBLIC_URL`                | `http://localhost:3001`       | Public origin of the management app, used to build invitation links                                                   |
| `PAYMENT_PROVIDER`              | `simulated`                   | `none` \| `cash` \| `manual` \| `simulated`. Any other name (e.g. `stripe`) is **refused at startup**, not downgraded |
| `PAYMENT_WEBHOOK_SECRET`        | dev-only value                | HMAC-SHA256 key for provider callbacks. Unset = nothing verifies, so no callback is applied                           |

#### Payments in this environment

There is **no live payment provider**. `simulated` is an offline adapter: it validates, records a
`provider_reference` and captures without opening a socket, and every payment it produces is stamped
`is_simulated` and reported as `mode: 'simulated'`, `verifiedAgainstProvider: false`. Cash needs no
provider at all. Naming a provider the build has no adapter for is a startup error rather than a silent
fallback — a POS that says "live" while simulating money is the worst failure this module could have.
Webhooks can still be exercised locally: sign the raw body with `PAYMENT_WEBHOOK_SECRET` using
HMAC-SHA256 and post it to `/api/v1/payments/webhooks/simulated/<organizationId>`; an unsigned or mis-signed body is
rejected and logged.

### Web apps (`apps/*-web/.env`)

| Variable                   | Default                 | Purpose                                                                    |
| -------------------------- | ----------------------- | -------------------------------------------------------------------------- |
| `API_INTERNAL_URL`         | `http://127.0.0.1:4000` | Server-side proxy target for `/api`, `/health`, `/docs`                    |
| `NEXT_PUBLIC_API_BASE_URL` | _(empty)_               | Only if the browser must call the API on another origin. Empty is the norm |

Rules:

1. **Never commit `.env`.** Only `.env.example` is tracked; `.gitignore` blocks the rest.
2. **Never read `process.env` outside the config module.** The API reads it once in
   `loadConfig()`; the web apps read `NEXT_PUBLIC_*` only in `lib/config.ts`.
3. **Anything prefixed `NEXT_PUBLIC_` is public.** Never put a secret there.
4. Production values are injected by the platform, not baked into images.

## Database workflows

### Embedded (default)

`DATABASE_DRIVER=pglite` stores a real PostgreSQL data directory in `<repo>/apps/api/.data/pglite`
(git-ignored; the path is relative to the API process). It survives restarts, supports the same
migrations, constraints and SQL.

Two gotchas, both of which have cost real debugging time:

1. **The database CLI resolves the path from its own working directory.** `pnpm db:migrate` runs in
   `packages/database`, while the API runs in `apps/api` and reads `apps/api/.env`. With
   `PGLITE_DATA_DIR=.data/pglite` in that file, the two resolve to _different_ directories and the API
   starts against an empty database (`relation "app.users" does not exist`). Pass an absolute path:

   ```bash
   PGLITE_DATA_DIR=$PWD/apps/api/.data/pglite pnpm db:migrate
   PGLITE_DATA_DIR=$PWD/apps/api/.data/pglite pnpm db:seed
   ```

2. **An already-running API process keeps its handle on the old data directory** after `pnpm db:reset`.
   Restart the API after a reset, or you will write into a database nothing can read.

```bash
pnpm db:migrate                     # apply pending migrations
pnpm --filter @restaurant-os/database status   # which schemas exist
pnpm db:seed                        # runs seeds/*.sql in filename order
pnpm db:reset                       # drop and rebuild (refused when NODE_ENV=production)
```

### Real PostgreSQL

```bash
docker compose -f infrastructure/docker/docker-compose.yml up -d
export DATABASE_URL=postgres://restaurant:restaurant@127.0.0.1:5432/restaurant
pnpm db:migrate
pnpm dev:api
```

The driver is chosen by `DATABASE_URL`; no code changes. Production **requires** this path — the
process refuses to start with the embedded driver when `NODE_ENV=production`.

### Writing a migration

```bash
# 1. Change the Drizzle schema in packages/database/src/schema/
pnpm db:generate --name=add_organizations     # generates SQL from the schema diff
# or, for SQL the diff cannot express (triggers, RLS, extensions):
pnpm db:generate --custom --name=enable_rls

# 2. Review the generated SQL in packages/database/migrations/
# 3. Apply it
pnpm db:migrate

# 4. Replay from scratch to prove it is deterministic
pnpm db:reset
```

Migration rules: append-only, never edit an applied file, always replayable from empty, and
backwards-compatible when the change ships alongside running instances (add column → backfill →
switch reads → drop old column in a later release).

## Quality gates

```bash
pnpm format:check   # Prettier
pnpm lint           # ESLint (all workspaces)
pnpm typecheck      # tsc --noEmit, strict, per workspace
pnpm test           # Vitest
pnpm check          # all of the above in the order CI uses
pnpm build          # API bundle + both web apps
pnpm api:openapi    # regenerate docs/api/openapi.json
```

## Troubleshooting

| Symptom                                                       | Cause / fix                                                                                                          |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `ConfigurationError: Invalid environment configuration`       | A variable failed validation; the message names it. Run `pnpm setup`.                                                |
| `DATABASE_URL must be set… in production`                     | Expected: production refuses the embedded driver.                                                                    |
| API starts but `/health/ready` returns 503                    | Database not reachable. Check `DATABASE_URL` or run `pnpm db:migrate`.                                               |
| `EADDRINUSE :4000`                                            | Another instance is running: `pnpm dev` starts three services; stop the stray one.                                   |
| Migration fails halfway on the embedded database              | `pnpm db:reset` (development only); a failed migration in staging/production is investigated, never reset.           |
| `next dev` reachable locally but not through a hosted preview | The dev server must bind `0.0.0.0` and the preview origin must be allowed — both are configured in `next.config.ts`. |

## The embedded database is single-process

PGlite keeps the whole database in one directory (`apps/api/.data/pglite`) and **only one process may
have it open**. Two consequences worth knowing before they cost you a schema:

- **Never run `pnpm db:migrate`, `db:seed` or `db:reset` while the API is running.** The two processes
  write the same files and the result is a half-applied database: the migration journal says the
  migrations ran, and some of their tables are missing. This happened during M2c verification and cost a
  full rebuild.
- `tsx watch` restarts on a file change, and the old child can hold port 4000 for a few seconds. If a
  restart fails with `EADDRINUSE`, stop the orphan (`ss -ltnp | grep :4000`, then `kill <pid>`) before
  starting again.

Recovery, in order:

```bash
# stop the API first
rm -rf apps/api/.data/pglite
PGLITE_DATA_DIR="$PWD/apps/api/.data/pglite" pnpm db:migrate
PGLITE_DATA_DIR="$PWD/apps/api/.data/pglite" pnpm db:seed
pnpm --filter @restaurant-os/api dev        # then reseed the demo tenant
node scripts/acceptance/seed-demo.mjs
```

`PGLITE_DATA_DIR` must be **absolute**: the CLI resolves a relative path from `packages/database` and the
API resolves it from `apps/api`, so a relative value gives you two different empty databases.
