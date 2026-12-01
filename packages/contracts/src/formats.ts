import { FormatRegistry } from '@sinclair/typebox';

/**
 * Registers the JSON-Schema formats used by our contracts so `Value.Check` (and therefore tests
 * and any runtime validation) understands them. Ajv handles this on the API side.
 */
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

if (!FormatRegistry.Has('date-time')) {
  FormatRegistry.Set('date-time', (value) => !Number.isNaN(Date.parse(value)));
}

if (!FormatRegistry.Has('uuid')) {
  FormatRegistry.Set('uuid', (value) => uuidPattern.test(value));
}
