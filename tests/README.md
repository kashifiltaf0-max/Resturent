# Cross-application tests

Reserved for flows that cross application boundaries — browser → API → database — which cannot live
inside a single workspace:

```
tests/
  e2e/     Playwright journeys (QR scan → order → kitchen → completed), added in M2
  load/    k6 scenarios for order throughput and kitchen realtime, added in M7
```

Workspace-level tests stay with their code (`apps/api/test`, `packages/*/test`). See
[`docs/engineering/TESTING_STRATEGY.md`](../docs/engineering/TESTING_STRATEGY.md).
