import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { chartPalette, density, intentTones, palette } from '../src/index';

/**
 * `tokens.css` is the single source of truth for the visual system; `src/index.ts` mirrors the
 * values that JavaScript needs (charts, canvas, PDF, e-mail). These tests guard the parts that
 * matter most: the mirror has not drifted from the CSS, and the chart order is stable.
 */

const css = readFileSync(fileURLToPath(new URL('../src/tokens.css', import.meta.url)), 'utf8');

const ok = (value: string) => value.startsWith('oklch(');

describe('design tokens mirror', () => {
  it('mirrors every palette value that tokens.css defines', () => {
    for (const [family, shades] of Object.entries(palette)) {
      for (const [shade, value] of Object.entries(shades)) {
        // `--color-ember-500: oklch(0.662 0.168 40);`
        expect(css, `--color-${family}-${shade} missing from tokens.css`).toContain(
          `--color-${family}-${shade}: ${value};`,
        );
      }
    }
  });

  it('keeps the chart palette in its documented, colour-blind-aware order', () => {
    // Series colours are assigned in order and never chosen arbitrarily; a reordering is a visual
    // breaking change for every chart and report. Every entry must be a real token value.
    expect(chartPalette).toHaveLength(8);
    expect(new Set(chartPalette).size).toBe(chartPalette.length);
    expect(chartPalette.slice(0, 4)).toEqual([
      'oklch(0.662 0.168 40)',
      'oklch(0.627 0.152 250)',
      'oklch(0.663 0.145 155)',
      'oklch(0.771 0.152 75)',
    ]);
    for (const colour of chartPalette) {
      expect(ok(colour), colour).toBe(true);
      expect(css, `${colour} is not a value in tokens.css`).toContain(colour);
    }
  });

  it('keeps the intent tones in a stable order and the density presets usable', () => {
    expect(intentTones).toEqual(['neutral', 'brand', 'success', 'warning', 'danger', 'info']);
    expect(density.comfortable.rowHeight).toBe('3rem');
    expect(density.compact.rowHeight).toBe('2.25rem');
  });

  it('exposes the CSS entry point it advertises in package.json', () => {
    // `@restaurant-os/design-tokens/tokens.css` is the import every app uses; a dangling export map
    // entry would fail at build time only, in one app, long after the change that broke it.
    const manifest = JSON.parse(
      readFileSync(fileURLToPath(new URL('../package.json', import.meta.url)), 'utf8'),
    ) as { exports: Record<string, string> };
    for (const [subpath, target] of Object.entries(manifest.exports)) {
      const file = fileURLToPath(new URL(`..${target.slice(1)}`, import.meta.url));
      expect(() => readFileSync(file), `${subpath} -> ${target}`).not.toThrow();
    }
    expect(manifest.exports['./tokens.css']).toBe('./src/tokens.css');
  });
});
