# 0004 — Next.js 16, Tailwind CSS v4 and a two-layer token system

**Date:** 2026-12-01 · **Status:** Accepted

## Context

The guest experience is a public surface reached by scanning a QR code: it must load fast on a phone
on restaurant Wi-Fi and be indexable/linkable per restaurant. The management surfaces are
authenticated, data-dense and branch-scoped. Both must look like the same product, support dark mode
(kitchen), and later support per-restaurant branding.

## Decision

- **Next.js 16 App Router** for both web apps, with server components for data access and server-side
  proxying of `/api` so the browser never calls another origin.
- **Tailwind CSS v4** with CSS-first configuration; no `tailwind.config.js`.
- **Two-layer design tokens** in `@restaurant-os/design-tokens`: a fixed palette (`@theme`) and
  semantic tokens declared in `:root`/`.dark` and exposed through `@theme inline`. Components use only
  semantic tokens.
- **`@restaurant-os/ui`** ships TypeScript sources consumed via `transpilePackages` — no separate build
  step, no stale `dist` in development.

## Consequences

- Server rendering means a guest gets a usable menu before JavaScript executes, and each restaurant's
  menu URL is shareable.
- Runtime-themeable tokens make dark mode, density and future per-brand colour a token swap rather than
  a component rewrite.
- Adding a semantic token requires a dark value; the gallery at `/design` makes gaps visible.
- Tailwind must be told to scan workspace packages explicitly (`@source`), because pnpm links them
  inside `node_modules`, which Tailwind skips.
- Two Next apps duplicate a little configuration (proxy, layout). Extracted only if a third app lands.

## Alternatives

- **Vite SPA** — simpler builds, but no server rendering for public menus and worse first paint on
  mobile.
- **CSS Modules / vanilla-extract** — strong typing, weaker runtime theming and slower iteration for a
  design-heavy product.
- **A component library (MUI, Chakra, shadcn)** — faster to start, but the product needs a specific
  visual identity and full accessibility control; adopting one would mean fighting its opinions in
  every screen.
- **Tailwind v3 config file** — tokens would live in JS, duplicated between CSS and TypeScript, with no
  runtime theming story.
