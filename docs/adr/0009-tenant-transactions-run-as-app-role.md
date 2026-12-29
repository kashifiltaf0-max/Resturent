# 0009 — Tenant transactions run as the unprivileged `app_api` role

**Date:** 2026-12-01 · **Status:** Accepted · **Fixes:** a cross-tenant read found during M2c acceptance

## Context

Every tenant table has `organization_id`, Row-Level Security enabled and a policy restricting rows to
`app.current_organization_id()`. Migrations grant the application role `app_api` exactly the privileges
the product needs and take away the ones it must not have (no `UPDATE`/`DELETE` on history tables).

What the application actually did was connect as the database owner to run queries, and open a
transaction that only did:

```sql
select set_config('app.organization_id', $1, true);
```

The owner is a superuser, and **superusers bypass row-level security**. So:

- the 40 policies were decorative at runtime;
- tenant isolation depended on every single query remembering `where organization_id = …`, which is an
  invariant nobody can review across a growing codebase;
- the append-only revokes had no effect either, because the owner can update anything.

The M2c live acceptance run proved the consequence: a newly created organization could fetch another
tenant's order detail and kitchen board with `200`. The in-process tests did not catch it because the
isolation tests happened to exercise callers that also had a branch restriction.

## Decision

Inside every tenant transaction, drop to the application role:

```ts
await tx.execute(sql`select set_config('app.organization_id', ${organizationId ?? ''}, true)`);
await tx.execute(sql`set local role app_api`);
```

`set local` means the role — like the tenant binding — reverts at `commit`/`rollback`, so nothing leaks
to the next request on the same connection.

Two properties make this the right layer rather than a workaround:

1. **It is the layer the migrations were written for.** The grants and revokes in `0001`–`0007` describe
   the application's intended privilege set; the role switch is what makes that description binding.
2. **It fails closed.** A query that forgets `organization_id` returns nothing instead of everything; an
   `UPDATE` on an append-only table raises `42501` instead of silently rewriting history.

## Consequences

- Tenant isolation no longer depends on developer discipline for the paths that go through `withTenant`.
  Code that skips `withTenant` still runs as the owner and still has to filter explicitly — the role
  switch tightens the paths that already took tenant binding seriously, and `rls.test.ts` keeps asserting
  the policies.
- A missing grant is now a runtime error rather than a silent success. That is intended: it is the only
  way a privilege gap gets noticed before production. The whole suite passed unchanged after the switch,
  which is evidence there was no hidden dependence on owner rights.
- Application errors keep their shape: a privilege violation surfaces as a database error and is mapped
  by the existing error handler, not leaked to the client.
- Any future module added under `withTenant` inherits the protection without writing a line of it.

## Alternatives considered

| Alternative                                                       | Why not                                                                                                                                                             |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connect the whole application as `app_api`                        | Auth, migrations and seeds legitimately need to read across tenants (login looks up a user by email before a tenant exists). The transaction is the right boundary. |
| `FORCE ROW LEVEL SECURITY` and stay the owner                     | `FORCE` applies to the table owner but **not** to superusers; the connection is a superuser, so this changes nothing.                                               |
| Keep superuser access and audit every query for `organization_id` | That is the state that produced the defect. A review can miss one query; the database cannot.                                                                       |
| Move to a separate migration/connection pool per role             | More moving parts than one `set local`, and PGlite runs a single connection — the pool would be a fiction here.                                                     |
