/**
 * HTTP contract primitives shared by the API and every client.
 *
 * These are JSON-Schema-native definitions (TypeBox), so the same objects validate requests,
 * serialise responses and generate the OpenAPI document. Clients import the `Static<>` types
 * instead of re-declaring shapes by hand.
 */
import { type Static, Type } from '@sinclair/typebox';

export const API_VERSION = 'v1' as const;
export const API_PREFIX = `/api/${API_VERSION}` as const;

/**
 * Machine-readable error codes. Clients switch on these, never on message text.
 * Adding a code is a backwards-compatible change; renaming one is not.
 *
 * The union is written out rather than derived from the array: TypeBox's `Static` (and Fastify's
 * type provider) resolve an explicit tuple of literals, but collapse a mapped array to `never`.
 * `errorCodes` stays the runtime list, and the `satisfies` + exhaustiveness check below keeps the
 * two from drifting apart.
 */
export const ErrorCodeSchema = Type.Union([
  Type.Literal('VALIDATION_FAILED'),
  Type.Literal('NOT_FOUND'),
  Type.Literal('UNAUTHENTICATED'),
  Type.Literal('FORBIDDEN'),
  Type.Literal('CONFLICT'),
  Type.Literal('RATE_LIMITED'),
  Type.Literal('DEPENDENCY_UNAVAILABLE'),
  Type.Literal('INTERNAL_ERROR'),
]);

export type ErrorCode = Static<typeof ErrorCodeSchema>;

export const errorCodes = [
  'VALIDATION_FAILED',
  'NOT_FOUND',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'CONFLICT',
  'RATE_LIMITED',
  'DEPENDENCY_UNAVAILABLE',
  'INTERNAL_ERROR',
] as const satisfies readonly ErrorCode[];

// Compile-time guard: every ErrorCode must appear in `errorCodes`.
type UnlistedErrorCode = Exclude<ErrorCode, (typeof errorCodes)[number]>;
const errorCodesAreExhaustive: UnlistedErrorCode extends never ? true : never = true;
void errorCodesAreExhaustive;

export const ErrorDetail = Type.Object({
  path: Type.String({ description: 'Field path or parameter that caused the failure.' }),
  message: Type.String(),
});

export type ErrorDetail = Static<typeof ErrorDetail>;

export const ErrorEnvelope = Type.Object(
  {
    error: Type.Object({
      // A union of literals, not `{ enum }`: TypeBox's Value.Check validates unions and ignores the
      // `enum` keyword on strings.
      code: ErrorCodeSchema,
      message: Type.String({
        description: 'Human-readable, safe to display. Never a stack trace.',
      }),
      requestId: Type.String({ description: 'Correlation id; quote it in support requests.' }),
      timestamp: Type.String({ format: 'date-time' }),
      details: Type.Optional(Type.Array(ErrorDetail)),
    }),
  },
  { $id: 'ErrorEnvelope', description: 'Every non-2xx response from the API has this shape.' },
);

export type ErrorEnvelope = Static<typeof ErrorEnvelope>;

/** Cursor pagination. Offsets are deliberately unsupported on high-volume tables (orders). */
export const PaginationQuery = Type.Object({
  limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 100, default: 20 })),
  cursor: Type.Optional(Type.String({ description: 'Opaque cursor from a previous page.' })),
});

export type PaginationQuery = Static<typeof PaginationQuery>;

export const PageMeta = Type.Object({
  limit: Type.Integer({ minimum: 1 }),
  hasMore: Type.Boolean(),
  nextCursor: Type.Optional(Type.Union([Type.String(), Type.Null()])),
});

export type PageMeta = Static<typeof PageMeta>;

/** Wraps a list payload with page metadata: `{ data: [...], page: {...} }`. */
export function paginated<T extends ReturnType<typeof Type.Array>>(items: T) {
  return Type.Object({ data: items, page: PageMeta });
}

export const Timestamp = Type.String({ format: 'date-time' });
export const Uuid = Type.String({ format: 'uuid' });
