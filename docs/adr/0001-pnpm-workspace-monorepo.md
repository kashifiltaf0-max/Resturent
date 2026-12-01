# 0001 — pnpm workspace monorepo

**Date:** 2026-12-01 · **Status:** Accepted

## Context

The product spans an API and at least two web surfaces (guest, management), with more planned
(kitchen display, POS). They share HTTP contracts, design tokens, UI primitives and database types.
The Master Plan brief already proposes a single repository with `apps/` and `packages/`.

## Decision

One repository, pnpm workspaces: `apps/*` for deployables, `packages/*` for shared libraries.
No task orchestrator (Turborepo/Nx) yet.

## Consequences

- Shared code is a real package with a real boundary: an app cannot import what it has not declared
  as a dependency (pnpm's strict linking enforces this at install time).
- One lockfile, one CI pipeline, atomic cross-cutting changes (a contract change plus its consumers in
  one pull request).
- A repository-wide change (lint rule, TypeScript version) is one commit.
- Cost: pnpm is required (pinned via `packageManager`), and `pnpm -r` runs tasks serially per package;
  build caching will be worth adding if CI exceeds ~5 minutes.

## Alternatives

- **Polyrepo per app** — simplest CI per service, but shared contracts and tokens would be versioned
  packages published between repositories: far more ceremony than the benefit today.
- **npm/yarn workspaces** — workable, but pnpm's content-addressed store and strict `node_modules`
  layout catch missing dependencies that npm/yarn silently hoist.
- **Turborepo/Nx now** — unnecessary for three apps and four packages; it is infrastructure with no
  current consumer.
