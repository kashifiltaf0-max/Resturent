# Project Documentation

Source of truth for **ServeMind** — a multi-tenant, multi-branch Restaurant Operating System
(working name: *Restaurant OS*).

These documents were imported from the Google Drive folder
[`Resturent`](https://drive.google.com/drive/folders/1llguM8-qjYrPc0vc5Od7t6cExK8Z-fx_)
on 2026-12-01. Text was exported as `text/plain`, converted from CRLF to LF, and the BOM was
stripped. Nothing else was changed apart from turning the documents' underscore separators into
Markdown horizontal rules (`---`).

## Contents

| File | Original Drive name | Drive ID | Role |
| --- | --- | --- | --- |
| [`PRD.md`](PRD.md) | ` ServeMind Pd` | `1TV8EwE8nfEvN44CrEkQ-urEaYIoLEKS9Br7OWAKe7lI` | Product Requirements Document + system specification (v1.0). Defines vision, roles, modules A–G, workflows, security, reliability, SaaS model and metrics. |
| [`SYSTEM_ARCHITECTURE.brief.md`](SYSTEM_ARCHITECTURE.brief.md) | `ROLE: Principal Software Architect` | `1Xav1kTK1E2JQBcpF0eznzg5bSHwr9EMZP8ZnOA03nUY` | Brief/spec for producing `SYSTEM_ARCHITECTURE.md`. |
| [`DATABASE_SCHEMA.brief.md`](DATABASE_SCHEMA.brief.md) | `Data base scheme` | `1BoePIH7pHICjJhCheA9iq-m64piGBXylvEz2EOKDZy8` | Brief/spec for producing `DATABASE_SCHEMA.md`, including the entity inventory. |
| [`DEVELOPMENT_MASTER_PLAN.brief.md`](DEVELOPMENT_MASTER_PLAN.brief.md) | `Devolapment MasterPlane` | `1M6cqbTrKbqzfIKUPtCxSQ-q0m_xF2of6pFOvN3cr5Io` | Brief/spec for producing `DEVELOPMENT_MASTER_PLAN.md`. |

## Reading order and dependency

```
PRD.md  ──►  SYSTEM_ARCHITECTURE.md   (written from SYSTEM_ARCHITECTURE.brief.md)
                     │
                     ▼
              DATABASE_SCHEMA.md      (written from DATABASE_SCHEMA.brief.md)
                     │
                     ▼
        DEVELOPMENT_MASTER_PLAN.md    (written from DEVELOPMENT_MASTER_PLAN.brief.md)
```

Only the PRD is an actual specification so far. The three `*.brief.md` files are **instructions**
for the document that still has to be produced — the deliverables named in them
(`SYSTEM_ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `DEVELOPMENT_MASTER_PLAN.md`) do not exist in this
repository yet.

## Confirmed architecture decisions (from the PRD and briefs)

- Multi-tenant SaaS from day one; organization-level ownership, branch-level operational isolation.
- Modular monolith first — no premature microservices.
- PostgreSQL as the primary database; decimal (never floating-point) money and quantities.
- REST APIs, WebSockets for live kitchen/order operations, event-driven background work with an
  outbox, Redis for caching and job coordination only (never as a source of truth).
- Provider-independent AI layer that reads through authorized business services and never writes
  directly to transactional tables; sensitive actions require human approval.
- Strict tenant isolation, RBAC, auditability and immutable financial snapshots.
