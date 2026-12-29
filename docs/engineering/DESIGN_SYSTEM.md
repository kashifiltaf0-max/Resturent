# Design system specification

The design system exists so that screens generated in a design tool, screens built by different
people, and screens added a year apart still look like one product — and so that a menu image or a
branch's brand colour can change without a component rewrite.

Live reference: **`/design`** in both web apps (renders the real components, not a copy).

## Two token layers

| Layer                    | Where                                                         | Who may use it                                                   |
| ------------------------ | ------------------------------------------------------------- | ---------------------------------------------------------------- |
| 1 — Palette & primitives | `packages/design-tokens/src/tokens.css`, first `@theme` block | Designers, charts, illustrations. **Not** product components     |
| 2 — Semantic             | Same file, `:root` / `.dark` → `@theme inline`                | Every component and screen. This is the API of the design system |

Layer 2 is runtime-themeable: swapping `--ui-*` values changes the product's appearance without
touching a single component. That is what makes dark mode, per-surface density and future
per-restaurant branding possible.

### Naming

```
--ui-<role>-<property>      →  --color-<role>-<property>  →  utility
--ui-surface-raised         →  --color-surface-raised      →  bg-surface-raised
--ui-content-primary        →  --color-content-primary     →  text-content-primary
--ui-border-default         →  --color-border-default      →  border-border-default
```

If a value has no semantic name, add one. Never inline a hex value in a component.

## Tokens

### Surfaces

| Token             | Light    | Dark       | Use                                   |
| ----------------- | -------- | ---------- | ------------------------------------- |
| `surface-base`    | sand-50  | sand-950   | Page background                       |
| `surface-raised`  | white    | sand-900   | Cards, panels, sheets                 |
| `surface-sunken`  | sand-100 | near-black | Wells, table headers, disabled fields |
| `surface-inverse` | sand-900 | sand-50    | Inverse sections, toasts              |
| `surface-accent`  | ember-50 | ember-950  | Highlights, selected rows             |

### Content

| Token               | Use                                                          |
| ------------------- | ------------------------------------------------------------ |
| `content-primary`   | Body text, headings                                          |
| `content-secondary` | Supporting text                                              |
| `content-muted`     | Metadata, timestamps, placeholders                           |
| `content-inverse`   | Text on `surface-inverse`                                    |
| `content-brand`     | Links, brand emphasis                                        |
| `content-on-brand`  | Text on a brand-coloured fill (must be checked for contrast) |

### Borders and focus

`border-subtle` (dividers), `border-default` (inputs, cards), `border-strong` (emphasis),
`border-focus` (**keyboard focus ring — never remove it**).

### Intent

Four tones, each with `bg`, `fg`, `border`: `success`, `warning`, `danger`, `info`.
They are semantic, not decorative:

| Tone      | Means                        | Examples                             |
| --------- | ---------------------------- | ------------------------------------ |
| `success` | Completed, healthy, in stock | order ready, integration healthy     |
| `warning` | Needs attention, degraded    | preparation delayed, low stock       |
| `danger`  | Failed, destructive, unsafe  | payment failed, out of stock, delete |
| `info`    | Neutral information          | preparing, new, syncing              |

Colour is never the only signal: always pair a tone with text or an icon.

### Typography

| Token                              | Size / line-height | Use                               |
| ---------------------------------- | ------------------ | --------------------------------- |
| `text-display-lg` / `text-display` | 52 / 40 px         | Marketing and QR landing only     |
| `text-heading-lg`                  | 30 px              | Page titles                       |
| `text-heading`                     | 24 px              | Section titles                    |
| `text-heading-sm`                  | 20 px              | Card titles                       |
| `text-body-lg`                     | 18 px              | Menu item descriptions, lead text |
| `text-body`                        | 16 px              | Default body                      |
| `text-body-sm`                     | 14 px              | Tables, controls, dense UI        |
| `text-caption`                     | 12 px              | Timestamps, helper text, badges   |

System font stack only: no build-time font download, no layout shift, no third-party request on the
guest path. Numerals in tables and money use `font-mono` for column alignment.

### Shape, elevation, motion

`radius-xs…2xl`; `shadow-elevation-1…3` (1 = resting card, 2 = raised control, 3 = overlay);
durations `120/200/320 ms` with `ease-standard` (or `ease-emphasized` for entrances).
Motion is functional: transitions communicate state change, never decorate. Respect
`prefers-reduced-motion` for anything longer than a state change.

### Charts

`chartPalette` (in `design-tokens`) is an ordered, colour-blind-aware categorical scale. Series
colours are assigned in order and never chosen arbitrarily; a series keeps its colour across
screens. `packages/design-tokens/src/index.ts` mirrors the CSS values for canvas/PDF rendering.

## Components (`@restaurant-os/ui`)

| Component                                              | Variants                                                                | Rules                                                                                                                  |
| ------------------------------------------------------ | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `Button`                                               | `primary`, `secondary`, `ghost`, `danger` × `sm`, `md`, `lg`; `loading` | One primary action per view. Destructive actions are never primary. `loading` keeps the label and blocks double-submit |
| `buttonStyles()`                                       | same variants                                                           | For links that must look like buttons — never nest `<a>` in `<button>`                                                 |
| `Badge`                                                | `neutral`, `brand`, `success`, `warning`, `danger`, `info`              | Non-interactive status text. Always textual, never colour alone                                                        |
| `Card` + `CardHeader/Title/Description/Content/Footer` | —                                                                       | Default container. One idea per card                                                                                   |
| `Field` + `Input`                                      | —                                                                       | `Field` owns label, hint, error and ARIA wiring. Never write a bare `<label>`                                          |
| `SurfaceNotice`                                        | `info`, `success`, `warning`, `danger`                                  | Inline page-level message with `role="status"`. Empty states and degraded dependencies use this, not a toast           |
| `DesignSystemGallery`                                  | —                                                                       | The `/design` page contents                                                                                            |

### Conventions

1. **Composition over configuration.** A screen combines primitives; it does not pass a dozen props
   to one mega-component.
2. **Layout primitives are Tailwind utilities** (`flex`, `grid`, `gap-*`), using the spacing scale.
   No bespoke layout components until a pattern repeats three times.
3. **Every component forwards `className`** through `cn()` so a screen can adjust spacing without
   forking the component.
4. **Density:** guest surfaces use comfortable spacing (larger touch targets, ≥44 px); back-office
   surfaces use compact spacing (`h-8`/`h-10` controls, `text-body-sm`).
5. **States are mandatory.** Every interactive component defines default, hover, focus-visible,
   active, disabled and (where relevant) loading and error. A component without a focus state is
   unfinished.
6. **Empty, loading and error are designed, not afterthoughts.** Each data surface needs all three.

## Accessibility baseline

- Contrast ≥ 4.5:1 for body text, ≥ 3:1 for large text and UI boundaries.
- Visible focus ring on every interactive element (`outline-border-focus`), never `outline: none`.
- Touch targets ≥ 44×44 px on guest surfaces.
- Semantic HTML first: `button`, `label`, `table`, `nav`, `main`. ARIA only to close a real gap.
- Status changes that happen without navigation are announced (`role="status"` /
  `aria-live="polite"`), e.g. order status in the kitchen.
- Colour never carries meaning alone; icons and text accompany every intent tone.
- Every form control has a programmatic label; errors are associated via `aria-describedby` and
  marked with `aria-invalid`.
- Full keyboard operation, including drawers, dialogs and menus.

## Dark mode

Opt-in via the `dark` class on a container (or `<html>`). Tokens flip; components do not change.
Intended use: kitchen displays and POS in dim environments, and a user preference in management.
Guest menus default to light — food imagery reads better.

## Adding to the system

**A token:** add the raw value to the palette block only if genuinely new; add a semantic `--ui-*`
in `:root` **and** `.dark`; expose it in `@theme inline`; document it in the table above; show it in
the gallery. Never skip the dark value — a missing one is a bug that appears at night.

**A component:** build it from tokens, cover all states, add it to `src/index.ts`, add a gallery
entry, and add a test if it has behaviour (variant mapping, disabled logic, ARIA wiring).

**A screen:** compose primitives; if it needs three new tokens, the design is probably off-system —
raise it before inventing values.

## Design tool handoff (Stitch)

1. `docs/design/DESIGN.md` is uploaded to Stitch so generated screens use these colours, radii and
   type sizes.
2. Screens are designed at the sizes in the inventory, then re-implemented with
   `@restaurant-os/ui` — Stitch HTML is a visual reference, never shipped.
3. Any visual idea that cannot be expressed with existing tokens is reviewed as a design-system
   change, not patched locally.
