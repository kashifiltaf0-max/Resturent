import { Value } from '@sinclair/typebox/value';
import { describe, expect, it } from 'vitest';

import { ErrorEnvelope, LivenessResponse, ReadinessResponseSchema, errorCodes } from '../src/index';

describe('shared contracts', () => {
  it('publishes stable $id values for reuse in generated documentation', () => {
    expect(ErrorEnvelope.$id).toBe('ErrorEnvelope');
    expect(LivenessResponse.$id).toBe('LivenessResponse');
    expect(ReadinessResponseSchema.$id).toBe('ReadinessResponse');
  });

  it('accepts a valid error envelope', () => {
    const value = {
      error: {
        code: 'NOT_FOUND',
        message: 'Order not found.',
        requestId: 'req_123',
        timestamp: new Date().toISOString(),
      },
    };
    expect(Value.Check(ErrorEnvelope, value)).toBe(true);
  });

  it('rejects an unknown error code', () => {
    const value = {
      error: {
        code: 'SOMETHING_ELSE',
        message: 'nope',
        requestId: 'req_123',
        timestamp: new Date().toISOString(),
      },
    };
    expect(Value.Check(ErrorEnvelope, value)).toBe(false);
    expect(errorCodes).toContain('INTERNAL_ERROR');
  });

  it('rejects a readiness payload with an unknown status', () => {
    expect(
      Value.Check(ReadinessResponseSchema, {
        status: 'fine',
        checks: [],
        timestamp: new Date().toISOString(),
      }),
    ).toBe(false);
  });
});
