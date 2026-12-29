import { pgSchema } from 'drizzle-orm/pg-core';

/** Logical schema holding all product tables. `public` stays free for extensions and tooling. */
export const appSchema = pgSchema('app');
