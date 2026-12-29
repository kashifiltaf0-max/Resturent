import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

/**
 * Every path in this package's `exports` map must exist on disk.
 *
 * `@restaurant-os/ui/styles.css` once pointed at `./src/styles.css`, which never existed: nothing
 * failed until a consumer imported it. This test turns that class of dangling export into a red
 * build here, at the package that owns the map.
 */
describe('package exports', () => {
  const manifest = JSON.parse(
    readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
  ) as { exports: Record<string, string> };

  it('points at files that exist', () => {
    const entries = Object.entries(manifest.exports);
    expect(entries.length).toBeGreaterThan(0);
    for (const [subpath, target] of entries) {
      const file = fileURLToPath(new URL(`..${target.slice(1)}`, import.meta.url));
      const exists = (() => {
        try {
          statSync(file);
          return true;
        } catch {
          return false;
        }
      })();
      expect(exists, `export "${subpath}" points at missing file ${target}`).toBe(true);
    }
  });

  it('keeps the component entry point the only export', () => {
    // The design tokens own the CSS. A stylesheet export here would be a second source of truth
    // for styling, which the design system deliberately does not have.
    expect(Object.keys(manifest.exports)).toEqual(['.']);
  });
});
