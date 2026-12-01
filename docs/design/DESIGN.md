# ServeMind — Design System Brief

> Machine-readable design brief for Google Stitch and for designers.
> Upload this file to a Stitch project (`upload_design_md`) and build the Stitch design system from
> it **before** generating any screen, so output starts from our palette and type scale.
>
> The authoritative source is `packages/design-tokens/src/tokens.css` (OKLCH). Hex values below are
> the exact sRGB conversions of those tokens, for tools that only accept hex.

## Product

ServeMind is a restaurant operating system: guests order from a QR code, kitchens cook from a display,
managers run menus, stock and staff, and owners read the business. Five surfaces share one design
language:

| Surface            | Feel                                                         | Mode                   |
| ------------------ | ------------------------------------------------------------ | ---------------------- |
| Guest (phone)      | Warm, appetising, calm, generous spacing                     | Light                  |
| Kitchen display    | Legible from 2–3 m, high contrast, urgency via colour + text | Dark                   |
| POS / cashier      | Fast, keypad-first, dense but calm                           | Light                  |
| Management / owner | Analytical, sober, data-dense, tabular numerals              | Light (dark supported) |
| Platform admin     | Functional, utilitarian                                      | Light                  |

**Design must survive real data.** Long dish names, missing descriptions, zero rows, 30 tickets at
once, prices in the thousands, Arabic/Urdu text. Design for those cases, not for the demo.

## Colour

### Brand — "Ember" (primary)

| Token         | Hex           | Use                                  |
| ------------- | ------------- | ------------------------------------ |
| ember-50      | `#fef4ed`     | Brand-tinted background              |
| ember-100     | `#fde6d8`     | Subtle brand border                  |
| ember-200     | `#fbd1b9`     | Selection background                 |
| ember-300     | `#f9b18d`     | Dark-mode brand text                 |
| ember-400     | `#f28c5f`     | Dark-mode brand fill                 |
| ember-500     | `#e56839`     | Accent, charts, focus (dark)         |
| **ember-600** | **`#c84c29`** | **Primary action fill (light mode)** |
| ember-700     | `#a23820`     | Primary hover, brand text on light   |
| ember-800     | `#7a2a1a`     | Primary active                       |
| ember-900     | `#5a2115`     | Deep accents                         |
| ember-950     | `#300f09`     | Dark-mode brand background           |

### Neutral — "Sand" (warm grey)

| Token    | Hex       | Use                                    |
| -------- | --------- | -------------------------------------- |
| sand-50  | `#fbfaf8` | Page background (light)                |
| sand-100 | `#f5f4f1` | Sunken surface                         |
| sand-200 | `#e6e5e1` | Subtle border, divider                 |
| sand-300 | `#d5d3cf` | Default border                         |
| sand-400 | `#a2a09b` | Muted text, placeholder                |
| sand-500 | `#817f79` | Strong border, muted text              |
| sand-600 | `#64625d` | Secondary text                         |
| sand-700 | `#4a4843` | Secondary text (strong)                |
| sand-800 | `#302e2a` | Dark-mode border                       |
| sand-900 | `#1d1c19` | Primary text, dark-mode raised surface |
| sand-950 | `#0e0d0b` | Dark-mode background                   |

**Note:** the neutral is deliberately warm. Pure grey next to food photography looks clinical; do not
substitute `#f5f5f5`/`#888`.

### Surfaces and text (semantic — use these names)

| Role           | Light     | Dark      |
| -------------- | --------- | --------- |
| Surface base   | `#fbfaf8` | `#0e0d0b` |
| Surface raised | `#ffffff` | `#1d1c19` |
| Surface sunken | `#f5f4f1` | `#141310` |
| Border subtle  | `#e6e5e1` | `#302e2a` |
| Border default | `#d5d3cf` | `#4a4843` |
| Text primary   | `#1d1c19` | `#f5f4f1` |
| Text secondary | `#4a4843` | `#d5d3cf` |
| Text muted     | `#817f79` | `#a2a09b` |
| Text on brand  | `#ffffff` | `#300f09` |

### Intent

| Tone    | Light background | Light text | Dark background | Dark text | Meaning                             |
| ------- | ---------------- | ---------- | --------------- | --------- | ----------------------------------- |
| Success | `#e8f9ed`        | `#197042`  | `#12331f`       | `#cef3da` | Completed, healthy, in stock        |
| Warning | `#fff5e1`        | `#a9611e`  | `#3a2d14`       | `#ffe9bd` | Delayed, low stock, needs attention |
| Danger  | `#ffeeec`        | `#a32528`  | `#3d1a1a`       | `#ffddd9` | Failed, destructive, out of stock   |
| Info    | `#e9f6ff`        | `#11599f`  | `#122539`       | `#d2edff` | Neutral status information          |

Base fills for interactive intent elements: success `#32ac6a`, warning `#eca428`, danger `#ca3336`,
info `#308cdf`.

### Rules

1. **One primary action per screen** — ember-600 fill, white text.
2. **Colour is never the only signal.** Every intent colour carries a label, an icon or a number.
3. **No new colours, gradients or glass effects.** If a design needs a new hue, it needs a review.
4. **No pure black or pure white text.** `#0e0d0b` / `#f5f4f1`.
5. Contrast: ≥ 4.5:1 body, ≥ 3:1 large text and UI boundaries.
6. Charts use this fixed series order:
   `#c84c29`, `#308cdf`, `#32ac6a`, `#eca428`, `#1972c6`, `#1f9055`, `#a23820`, `#817f79`.

## Typography

System UI stack — no web fonts, no loading, no layout shift:

```
-apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif
```

| Role      | Size / line-height | Weight                |
| --------- | ------------------ | --------------------- |
| Display L | 52 / 55            | 600, tracking -0.02em |
| Display   | 40 / 44            | 600, tracking -0.02em |
| Heading L | 30 / 36            | 600                   |
| Heading   | 24 / 30            | 600                   |
| Heading S | 20 / 26            | 600                   |
| Body L    | 18 / 28            | 400                   |
| Body      | 16 / 25            | 400                   |
| Body S    | 14 / 20            | 400–500               |
| Caption   | 12 / 16            | 500                   |

Rules:

- Numerals in tables, prices and timers use a monospace/tabular font for column alignment.
- Prices: currency symbol + two decimals (`Rs 1,250.00`, `$18.50`), never a bare number.
- Times: 12-hour with am/pm in guest surfaces; 24-hour in kitchen and operations.
- No text smaller than 12 px; nothing below 16 px on the guest surface.
- Titles in sentence case. No ALL CAPS headings (labels inside badges may be uppercase with tracking).

## Shape, spacing and elevation

- Radii: 4 (xs), 6 (sm), 8 (md, inputs), 12 (lg, cards), 16 (xl, sheets), 24 (2xl, mobile sheets).
  Buttons are 8 px; cards 12 px. Nothing is fully round except pills/badges/avatars.
- Spacing scale: 4 px base — 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- Elevation: card `0 1px 2px rgba(30,20,10,.06)`; raised `0 2px 6px -1px rgba(30,20,10,.08)`;
  overlay `0 12px 24px -8px rgba(30,20,10,.14)`. No heavy or coloured shadows.
- Borders: 1 px. Prefer a border + flat surface over a shadow for dense tables.

## Components (all screens must be expressible with these)

| Component     | Variants                                             | Notes                                                  |
| ------------- | ---------------------------------------------------- | ------------------------------------------------------ |
| Button        | primary, secondary, ghost, danger; sm/md/lg; loading | Min height 32/40/48 px. Never two primaries            |
| Badge         | neutral, brand, success, warning, danger, info       | Pill, 12 px, always text                               |
| Card          | with header / content / footer                       | 12 px radius, 1 px border, subtle shadow               |
| Field + Input | with label, hint, error                              | Labels above controls; errors below in danger          |
| SurfaceNotice | info, success, warning, danger                       | Inline block with title + body; explains state changes |
| Table         | dense rows, sticky header                            | Numerals right-aligned, tabular                        |
| Chart         | line, bar, stacked                                   | Series colours in the fixed order above                |

## Density by surface

| Surface    | Control height | Body size | Row height |
| ---------- | -------------- | --------- | ---------- |
| Guest      | 44–48 px       | 16 px     | 64 px+     |
| Kitchen    | 56–64 px       | 20–24 px  | 88 px      |
| POS        | 40 px          | 14–16 px  | 48 px      |
| Management | 32–40 px       | 14 px     | 40 px      |

## Content and voice

- Calm, factual, human. Never salesy, never cute.
- Sentence case for everything except labels in badges.
- No exclamation marks, no emoji, no "Oops!", no "Yay!".
- Buttons are verbs: "Place order", "Confirm payment", "Mark ready", "Send to kitchen".
- Errors say what happened and what to do: "Payment was declined by the provider. Try another method."
  Never "Something went wrong" alone, never a raw error code as the headline.
- Empty states explain the next action, not the absence: "No orders yet today. New orders appear here
  the moment a guest confirms one."
- Labels are short and literal: "Table 7", "2× Cheeseburger", "Preparing", "Ready".

## Layout rules

- Mobile guest surfaces: single column, sticky bottom bar for cart total and primary action, 16 px
  page gutters, safe-area insets respected.
- Kitchen: no scrolling columns if it can be avoided; tickets newest-first, elapsed timer is the
  largest element on the card.
- Management: 12-column grid, max content width 1440 px, persistent left navigation, page title and
  primary action on one row, filters above content.
- Every data surface defines four states: normal, empty, loading (skeleton), error/degraded.
- Touch targets ≥ 44 px on guest, ≥ 40 px on POS. Never a 16 px tap target.

## Do not

- Generate dashboards made of identical grey statistic cards.
- Use stock-photo collages, decorative illustrations, glassmorphism, neumorphism, heavy gradients.
- Use placeholder copy ("Lorem ipsum", "Item name", "00.00", "User 1").
- Use more than one accent colour, or an accent colour outside this palette.
- Design a screen that cannot be built from the components above without a design review.
