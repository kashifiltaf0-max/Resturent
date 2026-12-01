import { type Static, Type } from '@sinclair/typebox';

/**
 * Explicit tuple of literals (not a mapped array) so TypeBox's `Static` and Fastify's type provider
 * resolve it instead of collapsing to `never`. `serviceStatuses` is the runtime mirror, guarded by
 * `satisfies` and an exhaustiveness check.
 */
export const ServiceStatusSchema = Type.Union([
  Type.Literal('ok'),
  Type.Literal('degraded'),
  Type.Literal('error'),
]);

export type ServiceStatus = Static<typeof ServiceStatusSchema>;

export const serviceStatuses = [
  'ok',
  'degraded',
  'error',
] as const satisfies readonly ServiceStatus[];

type UnlistedServiceStatus = Exclude<ServiceStatus, (typeof serviceStatuses)[number]>;
const serviceStatusesAreExhaustive: UnlistedServiceStatus extends never ? true : never = true;
void serviceStatusesAreExhaustive;

/**
 * Liveness: process is up and the event loop is responsive. Must not touch dependencies —
 * orchestrators restart on failure, and a database blip must not kill healthy pods.
 */
export const LivenessResponse = Type.Object(
  {
    status: Type.Literal('ok'),
    service: Type.String({ examples: ['serve-mind-api'] }),
    version: Type.String({ examples: ['0.1.0'] }),
    environment: Type.String({ examples: ['local', 'staging', 'production'] }),
    uptimeSeconds: Type.Number(),
    timestamp: Type.String({ format: 'date-time' }),
  },
  { $id: 'LivenessResponse' },
);

export type LivenessResponse = Static<typeof LivenessResponse>;

export const DependencyCheckSchema = Type.Object({
  name: Type.String({ examples: ['postgres'] }),
  status: ServiceStatusSchema,
  latencyMs: Type.Optional(Type.Number()),
  detail: Type.Optional(Type.String({ description: 'Sanitised reason when not `ok`.' })),
});

export type DependencyCheck = Static<typeof DependencyCheckSchema>;

/**
 * Readiness: the instance can serve traffic, i.e. its hard dependencies answer.
 * Returns 503 while `status !== 'ok'` so load balancers stop routing to it.
 */
export const ReadinessResponseSchema = Type.Object(
  {
    status: Type.Union(serviceStatuses.map((status) => Type.Literal(status))),
    checks: Type.Array(DependencyCheckSchema),
    timestamp: Type.String({ format: 'date-time' }),
  },
  { $id: 'ReadinessResponse' },
);

export type ReadinessResponse = Static<typeof ReadinessResponseSchema>;
