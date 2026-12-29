# Stitch prompt template

A reusable prompt shape for generating screens in Google Stitch. Copy the block, fill the slots, keep
the constraints — the constraints are what make the output usable instead of decorative.

## The template

```
Design a single {SCREEN_NAME} screen for {PRODUCT_AREA}. Screen id {SCREEN_ID}.

CONTEXT
- Product: ServeMind, a restaurant operating system. {ROLE} uses this screen {WHEN_AND_WHERE}.
- Device: {DEVICE_AND_SIZE}. Layout density: {DENSITY}.
- Goal of this screen: {PRIMARY_JOB}. Success in the user's words: "{SUCCESS_CRITERION}".

USE THE ATTACHED DESIGN SYSTEM
Follow the attached DESIGN.md exactly: colours, type scale, corner radii, spacing and component
styles come from it. Do not introduce new colours, gradients, shadows or fonts.

LAYOUT
1. {ZONE_1 — e.g. top bar with branch context and page title}
2. {ZONE_2 — e.g. category rail + item grid}
3. {ZONE_3 — e.g. persistent cart summary}
Keep the primary action visually dominant and within thumb reach on mobile.

CONTENT
- Realistic sample content: {SAMPLE_CONTENT — e.g. 6 dishes with names, prices, short descriptions}.
- Use the product's voice: calm, factual, sentence case, no exclamation marks, no emoji.
- Money as {CURRENCY} with two decimals and tabular numerals. Times as 12-hour with am/pm.

STATES TO SHOW
- Normal: {NORMAL_STATE}.
- Empty: {EMPTY_STATE}.
- Loading: {LOADING_STATE}.
- Error / degraded: {ERROR_STATE}.

COMPONENTS ALLOWED
{COMPONENT_LIST — only components that exist in @restaurant-os/ui, or explicitly flagged new}

AVOID
- Dashboards made of identical grey cards.
- Decorative illustrations, stock-photo collages, glassmorphism, heavy drop shadows.
- Placeholder text such as "Lorem ipsum", "Item name", "00.00".
- Tables that would not survive real data (over-long names, missing values, zero rows).
- Anything not reproducible with {COMPONENT_LIST}.

DELIVERABLE
One screen, {DEVICE_SIZE}, light theme {+ dark alternative if requested}. Provide the HTML view and a
screenshot. Do not generate variants yet.
```

## Filling the slots

| Slot                        | Guidance                                                                                                                                                                                                                       |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `SCREEN_NAME` / `SCREEN_ID` | From [`SCREEN_INVENTORY.md`](SCREEN_INVENTORY.md), e.g. `Digital menu` / `SCR-GST-02`                                                                                                                                          |
| `ROLE`                      | Guest, waiter, cashier, kitchen staff, inventory manager, branch manager, organization manager, owner, platform admin                                                                                                          |
| `WHEN_AND_WHERE`            | The physical situation drives density: "standing at a table, one hand, phone held at arm's length" vs. "at a desk with two monitors"                                                                                           |
| `DEVICE_AND_SIZE`           | Use the inventory's device targets; state pixels explicitly                                                                                                                                                                    |
| `DENSITY`                   | `comfortable` (guest, ≥44 px targets) or `compact` (back office, 32–40 px controls)                                                                                                                                            |
| `PRIMARY_JOB`               | One sentence, one job. If it needs "and", the screen is two screens                                                                                                                                                            |
| `SUCCESS_CRITERION`         | What the user would say when it works                                                                                                                                                                                          |
| `ZONE_*`                    | Three to five regions, ordered by visual priority                                                                                                                                                                              |
| `SAMPLE_CONTENT`            | Believable restaurant data in the target market's currency and language                                                                                                                                                        |
| `STATES`                    | All four. Empty and error states are where generated designs usually collapse                                                                                                                                                  |
| `COMPONENT_LIST`            | `Button (primary/secondary/ghost/danger)`, `Badge (neutral/brand/success/warning/danger/info)`, `Card`, `Field+Input`, `SurfaceNotice`, plus layout utilities. New components must be named as requests, not invented silently |

## Rules for good prompts here

1. **One screen per prompt.** Multi-screen prompts produce one polished screen and four sketches.
2. **State the job, not the layout, first.** Then constrain the layout. Reversed, you get a wireframe
   of your own assumptions.
3. **Give real content.** Stitch fills gaps with generic filler, and filler hides layout failures.
4. **Ask for the state variants explicitly**, especially empty and error.
5. **Say what to avoid.** Without "no stock-photo collages" you will get them.
6. **Iterate with `edit_screens`, not a new prompt** — a rewrite loses what worked.
7. **Generate variants only after a direction is chosen** (`generate_variants`), and cap at 3.

## Worked example — SCR-KDS-01 Kitchen display

```
Design a single Kitchen Display System screen for the kitchen surface. Screen id SCR-KDS-01.

CONTEXT
- Product: ServeMind, a restaurant operating system. Kitchen staff use this screen on a wall-mounted
  display 2-3 m away, in a hot, busy, loud environment, with wet or greasy hands.
- Device: landscape 1920x1080. Layout density: comfortable, oversized type.
- Goal: let a cook see, in under two seconds, which tickets are new, which are late and what to cook
  next. Success: "I never have to walk up to the screen to read it."

USE THE ATTACHED DESIGN SYSTEM
Use the dark theme tokens from DESIGN.md. High contrast, no gradients, no photographic imagery.
Colour is reserved for urgency: neutral for on-time, warning for approaching the target time, danger
for late. Never colour alone — pair with a text label and elapsed timer.

LAYOUT
1. Slim top bar: branch and station name, current time, ticket counts by state, connection status.
2. Ticket columns: New / In progress / Ready, each a scrollable stack of tickets.
3. Ticket card: table or order reference, elapsed timer (large), item list with quantity, modifiers
   in a distinct style, special instructions flagged, station tags.
4. Footer strip: "bump" and "recall" actions, keyboard hints.

CONTENT
Realistic tickets: e.g. "Table 7 · 2× Cheeseburger (no onion), 1× Fries, 1× Cola"; elapsed times
0:42, 4:15, 11:03; one ticket marked late.

STATES TO SHOW
- Normal: five tickets across three columns.
- Empty: no active tickets, with a calm "All tickets completed" message and the last completion time.
- Loading: skeleton columns.
- Error: "Kitchen display disconnected — showing last known state", with reconnect guidance.

COMPONENTS ALLOWED
Badge, Card, Button (ghost/secondary), SurfaceNotice. Layout with utility classes only.

AVOID
- Photographs of food, decorative icons, rounded playful shapes.
- Dense small text, light themes, subtle grey-on-grey contrast.
- Timers without a label, or colour without text.

DELIVERABLE
One 1920x1080 screen, dark theme, HTML view and screenshot. No variants yet.
```

## After generation

Follow [`STITCH_MCP.md`](STITCH_MCP.md) to pull the screen out of Stitch, review it, and rebuild it
with `@restaurant-os/ui`. Generated HTML is a reference, not a deliverable.
