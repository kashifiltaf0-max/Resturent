# Technology stack

Every choice below is either **approved** (fixed by the PRD or the architecture brief) or
**adopted** (selected here because the approved documents leave it open). Adopted choices are
recorded as ADRs in [`../adr/`](../adr/) so they can be ratified, challenged or replaced with a
written record instead of tribal memory.

## Runtime and language

| Concern         | Choice                                               | Rationale                                                                                                                                                       |
| --------------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runtime         | Node.js 22 LTS                                       | Approved stack is a TypeScript-friendly REST + realtime service. Node 22 is the current LTS, ships `fetch`, `node:test`, `--env-file`, and a stable ESM loader. |
| Language        | TypeScript 5.9, `strict`, `noUncheckedIndexedAccess` | One language across API and web keeps DTOs and contracts shared. Strictness is a correctness tool, not a preference.                                            |
| Module system   | ESM everywhere                                       | Matches Next.js, Fastify 5 and modern tooling. Enforced by lint rule `consistent-type-imports` (an accidental value-import of a type crashes ESM at runtime).   |
| Package manager | pnpm 9 workspaces                                    | Content-addressed store, strict dependency boundaries (a package cannot import what it did not declare), fast CI installs.                                      |

## Backend

| Concern        | Choice                             | Rationale                                                                                                                                                                                                                     |
| -------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP framework | Fastify 5                          | Fastest mainstream Node framework; JSON-Schema-native, which is what makes contract-first OpenAPI generation work; first-class plugin lifecycle for clean shutdown.                                                           |
| Architecture   | Modular monolith                   | Approved: "modular monolithic backend initially… do not introduce microservices unnecessarily". Modules own their data; cross-module calls go through service interfaces and domain events.                                   |
| Validation     | TypeBox (HTTP) + Zod (config)      | HTTP contracts must be JSON Schema so they can drive both Ajv validation and OpenAPI generation — TypeBox is native to that. Configuration parsing is ergonomic in Zod and never leaves the process. Two tools, one job each. |
| API docs       | `@fastify/swagger` + Swagger UI    | Spec is derived from route schemas; there is no hand-written spec to drift.                                                                                                                                                   |
| Logging        | Pino                               | Structured JSON, near-zero overhead, redaction built in.                                                                                                                                                                      |
| ORM / query    | Drizzle ORM                        | SQL-shaped, typed, no code generation step, no engine binaries (important for CI and containers), and migrations are plain SQL we can review.                                                                                 |
| Migrations     | `drizzle-kit generate` + SQL files | Reviewable diffs, deterministic order, replayable in CI. Custom SQL is supported for triggers, RLS and extensions.                                                                                                            |
| Tests          | Vitest                             | One runner for packages, API and future component tests; native TS/ESM.                                                                                                                                                       |

## Data

| Concern                | Choice                          | Rationale                                                                                                                                                                  |
| ---------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database               | PostgreSQL                      | Approved.                                                                                                                                                                  |
| Local / CI driver      | PGlite (`@electric-sql/pglite`) | Real PostgreSQL 17 compiled to WASM: same SQL, same migrations, same constraints, no server. Removes "works only with Docker" friction without changing the target engine. |
| Server driver          | `postgres` (postgres.js)        | Used whenever `DATABASE_URL` is set; production requires it.                                                                                                               |
| Money / quantity types | `numeric`, never float          | Approved: "never use floating-point types for monetary values".                                                                                                            |

## Frontend

| Concern    | Choice                             | Rationale                                                                                                                                                          |
| ---------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Framework  | Next.js 16 (App Router)            | The guest experience is public and needs server rendering for menus; the management app needs routing and server-side data access. One framework, two deployments. |
| UI runtime | React 19                           | Required by Next 16; server components keep data access on the server.                                                                                             |
| Styling    | Tailwind CSS v4 (CSS-first config) | Tokens live in CSS as custom properties, so they are themeable at runtime (dark mode, per-brand accents) and there is no JS config to keep in sync.                |
| Components | `@restaurant-os/ui` (our own)      | A small, owned primitive set. No component framework: the product needs a specific look and full accessibility control.                                            |
| Icons      | Not installed yet                  | Deferred until the first product screen; avoid unused dependencies.                                                                                                |

## Tooling and operations

| Concern        | Choice                                   | Rationale                                                                                                                           |
| -------------- | ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Lint           | ESLint 9 flat config + typescript-eslint | Single root config for all workspaces.                                                                                              |
| Format         | Prettier 3                               | Formatting is not a review topic.                                                                                                   |
| CI             | GitHub Actions                           | Repository is on GitHub; one workflow covers all gates.                                                                             |
| Local services | Docker Compose (PostgreSQL, Redis)       | Optional for developers who want real services; the default path needs nothing installed.                                           |
| API bundle     | tsup (esbuild)                           | Bundles workspace TypeScript sources into one ESM file; avoids a multi-package build graph that would fight Next's own compilation. |

## Pinned versions worth knowing

| Pin                                    | Why                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@fastify/type-provider-typebox@5.2.0` | TypeBox split into a new `typebox` package (1.x). Provider 6.x depends on `typebox@1.4.7`, so it computes schemas with a different type world than our `@sinclair/typebox@0.34` contracts — response types silently degrade to `never`. Provider 5.2 peers on `@sinclair/typebox >=0.26 <=0.34`, which matches. Revisit as a single, deliberate migration of contracts + provider together. |
| `typescript@5.9.3`                     | TypeScript 7 (native compiler) is not yet supported by `typescript-eslint` (peer range `<6.1.0`).                                                                                                                                                                                                                                                                                           |
| `eslint@9`                             | ESLint 10 is available; `typescript-eslint@8` supports it, but the flat-config ecosystem around it is still settling. Upgrade as one change.                                                                                                                                                                                                                                                |

## Deliberately not adopted

| Rejected               | Why                                                                                                                                                                     |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prisma                 | Downloads native query engines at install time (fragile in restricted CI/containers) and pushes schema state into a generated client; we want SQL we can read and diff. |
| GraphQL                | The brief specifies REST for application communication. Adding GraphQL now would double the contract surface with no consumer.                                          |
| NestJS                 | Heavy module/decorator runtime and a DI style that hides call graphs. Fastify's plugin model gives structure without the framework weight.                              |
| Turborepo / Nx         | Three apps and four packages do not need a task graph; `pnpm -r` covers it. Revisit when CI time becomes the bottleneck.                                                |
| Storybook              | The `/design` route renders the real components in the real app. Storybook would duplicate the build for no additional signal today.                                    |
| Playwright (now)       | Needs browser binaries; the first e2e flow (QR scan → order) does not exist yet. Added when M2 lands.                                                                   |
| Kubernetes / Terraform | No approved deployment target yet. Premature infrastructure is what the task forbids.                                                                                   |
| Redis (now)            | No consumer until caching and job coordination exist (M2/M3).                                                                                                           |
