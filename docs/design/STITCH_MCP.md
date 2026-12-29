# Google Stitch: capabilities and import workflow

## What Stitch is

Google Stitch (Google Labs, `stitch.withgoogle.com`) generates UI designs — and front-end HTML/CSS —
from text prompts, images and voice. It is free with a Google account and has monthly generation
caps that Google does not publish.

Two properties matter for us:

1. **Output is a starting point, not production code.** Generated HTML uses inline styles and its own
   class names; it must be re-implemented against `@restaurant-os/ui`. We use it for composition,
   hierarchy and visual direction.
2. **It is a design accelerator, not a source of truth.** The design system in
   `packages/design-tokens` stays authoritative; `docs/design/DESIGN.md` is what we feed _into_ Stitch
   so its output starts from our tokens instead of its defaults.

## MCP capabilities

Stitch exposes a hosted MCP server (streamable HTTP) at `stitch.googleapis.com`. Authentication is a
Google API key created in Stitch settings (sent as `X-Goog-Api-Key`) or Google OAuth. There is also an
`@google/stitch-sdk` and several community MCP proxies; the hosted server is the supported path.

Roughly 18 tools are exposed. The ones we use:

| Tool                                            | What it does                                          | How we use it                                                |
| ----------------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------------ |
| `create_project`                                | Creates a project container                           | One project per app surface (guest, kitchen, management)     |
| `list_projects` / `get_project`                 | Enumerate and inspect projects                        | Check what exists before generating                          |
| `upload_design_md`                              | Uploads a `DESIGN.md` into a project                  | Upload `docs/design/DESIGN.md` **first**                     |
| `create_design_system_from_design_md`           | Builds a Stitch design system from the uploaded file  | Keeps generated screens on our palette and type scale        |
| `create_design_system` / `update_design_system` | Create or edit colours, typography, shape, appearance | Only for correcting drift, never as a second source of truth |
| `apply_design_system`                           | Applies a design system to selected screens           | Re-align screens after a token change                        |
| `generate_screen_from_text`                     | Generates a new screen from a prompt                  | The main generation call, one screen at a time               |
| `edit_screens`                                  | Applies a text-directed edit to existing screens      | Iterate instead of regenerating                              |
| `generate_variants`                             | Produces 1–5 variants of existing screens             | Only after a direction is agreed                             |
| `list_screens` / `get_screen`                   | Inspect screens and their metadata                    | Review before import                                         |
| `download_file`                                 | Downloads a screen's HTML or screenshot               | The import step                                              |

Practical constraints:

- **Generation is slow** (often 30–120 s per screen) and asynchronous. Batch requests, do not block on
  one screen.
- **Quotas are real and unpublished.** Generate deliberately; use `edit_screens` rather than
  re-generating; keep variants at 1–3.
- **No component awareness.** Stitch does not know `@restaurant-os/ui`; the prompt must enumerate the
  allowed components, and the rebuild maps its output onto them.
- **Not available from this environment.** No Stitch credentials or MCP client exist here, so no
  screens were generated in this task. Everything needed for the team to do it is prepared.

## Workflow

```
1. Prepare (once)
   docs/design/DESIGN.md  ──upload_design_md──►  Stitch project
                                              └─ create_design_system_from_design_md

2. Generate (per screen, batch 1 = 8 screens from the inventory)
   docs/design/STITCH_PROMPT_TEMPLATE.md  ──generate_screen_from_text──►  screen
                                                   │
                                          edit_screens (2–3 rounds)

3. Review
   get_screen / list_screens  →  checklist below  →  decide: adopt / adjust / discard

4. Import
   download_file (HTML + screenshot)
        └─►  design/stitch/<app>/<SCREEN-ID>-<slug>.{html,png}   (reference only, not imported by code)
        └─►  rebuild the screen in apps/<app>/app/<route>/page.tsx using @restaurant-os/ui
        └─►  add the screenshot to the pull request for design review

5. Reconcile
   Anything the design needs that the system cannot express  →  proposal: new token or new primitive
                                                              →  ADR if it changes the visual language
```

### Where Stitch artefacts live

```
design/stitch/            git-ignored by default (screenshots are large)
  guest/SCR-GST-02-digital-menu.png
  guest/SCR-GST-02-digital-menu.html
```

Only the **rebuilt code** and the **screenshot of the implemented screen** are committed. Stitch HTML
is never committed into `apps/` and never imported by application code.

## Review checklist (before rebuilding)

| Check                                             | Failing looks like                                                        |
| ------------------------------------------------- | ------------------------------------------------------------------------- |
| Uses only DESIGN.md colours, type sizes and radii | A new pink/teal accent, a 34 px heading, a 20 px radius                   |
| Reproducible with existing primitives             | A bespoke component that would need to be invented                        |
| Device size respected                             | A phone layout for the kitchen display                                    |
| Density appropriate to the surface                | Back-office spacing on a QR menu, or cramped 12 px text on a tile display |
| All four states designed                          | Only the happy path, with placeholder content                             |
| Real content fits                                 | Names truncated to "Item…", prices missing, a table with 2 rows           |
| One dominant action                               | Three competing primary buttons                                           |
| Contrast and focus visible                        | Grey-on-grey labels, no focus ring                                        |
| Language matches the product                      | Marketing superlatives, exclamation marks, emoji                          |

A screen that fails three or more of these is discarded, not patched: the prompt was wrong.

## Mapping Stitch output to code

| Stitch artefact           | Becomes                                                                |
| ------------------------- | ---------------------------------------------------------------------- |
| Colour usage              | Semantic tokens (`bg-surface-raised`), never the hex it printed        |
| Type sizes                | `text-*` tokens; round to the nearest scale step                       |
| Spacing                   | Tailwind spacing utilities on a 4 px grid                              |
| Buttons / badges / inputs | `Button`, `Badge`, `Field`+`Input` with the matching variant           |
| Cards and panels          | `Card` + header/content/footer                                         |
| Alerts and empty states   | `SurfaceNotice` with the matching tone                                 |
| Icons                     | Deferred: choose an icon set once, when the first product screen lands |
| Charts                    | `chartPalette` order; never Stitch's arbitrary colours                 |

## If Stitch output is consistently unusable

Two documented fallbacks, in order of preference:

1. **Iterate with `edit_screens`** and a tighter prompt (state the failing rule explicitly).
2. **Design directly in code** using the gallery as the reference. This is slower for exploration but
   produces reviewable, accessible output with no translation step. It is an acceptable outcome — the
   design system, not the tool, is what keeps the product coherent.
