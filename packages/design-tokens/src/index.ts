/**
 * Typed mirrors of the design tokens in `tokens.css`.
 *
 * CSS remains the single source of truth for the visual system. These exports exist for the cases
 * where a value has to reach JavaScript: chart series colours, canvas/PDF rendering, e-mail
 * templates and server-rendered reports, where CSS custom properties are not available.
 *
 * Keep in sync with `tokens.css`. `tokens.test.ts` guards the parts that matter most (chart order).
 */

export const palette = {
  ember: {
    50: 'oklch(0.972 0.014 55)',
    100: 'oklch(0.941 0.032 55)',
    200: 'oklch(0.891 0.058 52)',
    300: 'oklch(0.821 0.098 48)',
    400: 'oklch(0.741 0.138 44)',
    500: 'oklch(0.662 0.168 40)',
    600: 'oklch(0.579 0.166 36)',
    700: 'oklch(0.489 0.145 34)',
    800: 'oklch(0.401 0.115 33)',
    900: 'oklch(0.331 0.088 33)',
    950: 'oklch(0.221 0.057 32)',
  },
  sand: {
    50: 'oklch(0.985 0.003 90)',
    100: 'oklch(0.966 0.004 90)',
    200: 'oklch(0.922 0.005 90)',
    300: 'oklch(0.868 0.006 90)',
    400: 'oklch(0.707 0.008 90)',
    500: 'oklch(0.596 0.009 90)',
    600: 'oklch(0.497 0.009 90)',
    700: 'oklch(0.402 0.008 90)',
    800: 'oklch(0.302 0.007 90)',
    900: 'oklch(0.228 0.006 90)',
    950: 'oklch(0.161 0.005 90)',
  },
} as const;

/**
 * Categorical palette for charts and reports. Order is stable and colour-blind-aware: the first
 * four series remain distinguishable under deuteranopia and protanopia.
 */
export const chartPalette = [
  'oklch(0.662 0.168 40)',
  'oklch(0.627 0.152 250)',
  'oklch(0.663 0.145 155)',
  'oklch(0.771 0.152 75)',
  'oklch(0.548 0.152 252)',
  'oklch(0.577 0.132 155)',
  'oklch(0.489 0.145 34)',
  'oklch(0.596 0.009 90)',
] as const;

/** Semantic tones shared by Badge, alerts and status indicators across all apps. */
export const intentTones = ['neutral', 'brand', 'success', 'warning', 'danger', 'info'] as const;
export type IntentTone = (typeof intentTones)[number];

/** Density presets: guest surfaces are comfortable, back-office surfaces are compact. */
export const density = {
  comfortable: { rowHeight: '3rem', gap: '1rem', padding: '1.25rem' },
  compact: { rowHeight: '2.25rem', gap: '0.5rem', padding: '0.75rem' },
} as const;
