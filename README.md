# Resturent

A new experience for restaurants — **ServeMind**, a multi-tenant restaurant intelligence SaaS.

> **Read first:** [`AGENT_BRIEF.md`](AGENT_BRIEF.md) — the pinned brief and non-negotiable engineering
> rules for every agent working in this repository.

## Where things stand (2026-12-29)

| Path | Contents |
| --- | --- |
| [`AGENT_BRIEF.md`](AGENT_BRIEF.md) | Pinned principal-engineer brief: verbatim instructions, project binding, rules mapping |
| [`docs/PRODUCT_THESIS.md`](docs/PRODUCT_THESIS.md) | ⚠️ **Placeholder** — the named source document has not been supplied (see `docs/DECISIONS.md` D-001) |
| [`docs/TECHNICAL_SPECIFICATION.md`](docs/TECHNICAL_SPECIFICATION.md) | ⚠️ **Placeholder** — the named source document has not been supplied (see D-001); stack conflict summarised in §3 |
| [`docs/DECISIONS.md`](docs/DECISIONS.md) | Ambiguity register: D-001 … D-004, each with assumption, impact and reversible default |

**Existing code lives on the unmerged sibling branch `arena/8c28ad4c-resturent`** (14 commits: engineering
foundation, tenancy/identity/RBAC, menu & catalogue, customer ordering, kitchen operations, payments/POS).
See `docs/DECISIONS.md` D-003 and D-004 for the open decisions about merging it and about the stack
(Supabase-native per brief vs Fastify/Drizzle/Next.js as built).
