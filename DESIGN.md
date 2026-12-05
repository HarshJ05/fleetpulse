# Design: FleetPulse "andon board"

The fleet is shown as a production line. Every vehicle is a station that is running, waiting or calling for help, as on the andon boards of Michigan car plants. The visual world lends only type, palette, density and one signature move. Navigation, tables, tabs and inputs stay standard.

## Scene
A fleet operations manager uses a desktop monitor in an office, in daylight, all day. That is why the theme is **light**.

## Colour (Restrained, with the shell committed)
| Role | Token | Value |
|---|---|---|
| Ground | `--ground` | #F4F6F8 |
| Panel / panel-2 | `--panel`, `--panel-2` | #FFFFFF, #EEF2F5 |
| Hairlines | `--line`, `--line-strong` | #D9E0E6, #BFC9D2 |
| Ink | `--ink`, `--ink-2`, `--ink-3` | #14202B, #4A5B6B, #6B7B8A |
| Rail (navigation shell) | `--rail`, `--rail-ink` | #1F3A52, #E6EEF5 |
| Primary action | `--action` | #24557F (hover #1B4466) |
| Andon: running | `--run` | #1E8E3E (soft #E3F3E7) |
| Andon: call | `--call` / text `--call-ink` | #F2A900 / #8A5300 |
| Andon: stop | `--stop` | #C62828 (soft #FBE4E4) |
| Andon: standby | `--standby` | #8796A5 |

Signal colours appear **only** where they mean state: strip cells, map markers, badges, the brake marks and the speeding line. State is never colour alone: in the strip, idling cells carry a corner notch and alert cells a diagonal hazard hatch; on the map, driving is a square, idling a circle, parked a small square and an alert a diamond. A fourth signal, **violet `#7B4FB8`**, means "broke a rule earlier on this trip"; red (hatched) means "breaking a rule right now". Chart series use ink and steel blue, never the signal colours.

## Type
- **Fira Sans** 400/500/600 for all UI text. One family, fixed rem scale: 12 / 13 / 14 / 16 / 20 / 24.
- **Fira Code** with tabular figures (`.num`) for every number, time and ID, and for code and SQL.
- Headings use `text-wrap: balance`. There are no eyebrows or kickers.

## Shape and density
- Radius 6 px on panels and controls, 2 px on strip cells and 3 px on badges. Borders are 1 px hairlines, and there are no decorative shadows. Only floating map UI and tooltips get a soft shadow.
- Dense app shell: 208 px rail, 64 px status strip, then the work area. Tables use 36 px rows. KPIs share one bordered row, with hairline dividers between them instead of separate cards.

## Signature move: the andon strip
The 64 px band at the top of every page has one cell per live vehicle: green when driving, amber (notched) when idling, outlined grey when parked, red (notched) when the vehicle's current trip broke a rule. The tally counts sit on the left; on the right, the replay clock shows where the 60-minute loop of Nov–Dec 2017 trips is (`33:21 /60:00`). There is no pulsing dot. A cell fades colour over 200 ms, lifts 1 px on hover (fine pointers only) and scales to 0.94 on press. Clicking a cell selects the vehicle on the Live map.

## Motion
- 150–200 ms colour/background transitions with `cubic-bezier(0.23, 1, 0.32, 1)`. Buttons scale to 0.97 on press.
- Map markers glide linearly between the 2 s updates (1.9 s transform). The glide is disabled during zoom.
- Skeletons shimmer while loading. Nothing pulses.
- With `prefers-reduced-motion`, all movement is removed and only the colour transitions remain.

## Components
Rail nav (the active item is inverted), andon strip, panels with a head and body, KPI row, data table and virtual table (sortable headers with `aria-sort`), badges (run/call/stop/standby/plain), segmented tabs (`aria-pressed`), buttons (default/primary/ghost), inputs and selects, chips (Ask examples), telemetry grid (`dl`), alert list, jump list (trip brakes), maps (Esri light grey tiles, square markers with white borders), and Recharts with Fira Code ticks and #E6EBEF grid lines.

## Browser surfaces
The selection colour is #CFE0F1, the focus ring is a 2 px #2F7BD1 outline with a 2 px offset, scrollbars are thin #BFC9D2, link underlines are offset 3 px, and the theme colour is the rail blue.

## Screens added after the first critique
- **Rule breaks on the road** (Live side panel): one row per vehicle whose current trip has broken a rule so far, breaking-now first. Each rule carries a NOW (red) or EARLIER (violet) tag, plus what the car is doing at this moment.
- **How it's built** (`/how-its-built`): all engineering detail and the benchmark live here, never on the operator screens.
- **Ask** is a query console: a `?` prompt bar with a Run button and a numbered list of questions to try. No chat bubbles or pill chips.
- **Overview** opens with one written sentence of fleet totals in Fira Code figures instead of a row of KPI tiles.
- Below 900 px, tables become stacked cards with a sort select, and the navigation becomes a labelled bottom tab bar.

## Changes after the second critique
- Signal colours are only for vehicle state. The brand mark and favicon are three steel-ink bars of different heights, not green/amber/red.
- The andon strip groups cells by state (alert, idling, driving, parked) with a small gap between groups, and is one keyboard toolbar (arrow keys, Home, End).
- Alert rules are edited per visitor: values live in the browser and travel as query parameters. Each rule shows its default next to the field, with "Reset to defaults".
- Times show in Ann Arbor time (America/Detroit), labelled once; calendar days stay as dates.
- Page headers state facts ("6,633 trips · 412 broke a rule"), not instructions. Overview sentence figures link to the rows behind them.
- Trip map: start is a hollow steel-blue dot, end is solid steel blue, "now" is ink with a white ring. Signal colours stay off the route.
- Mobile tab bar shows the open-alert count as a small pill on Alerts.
- Icons use one stroke weight, 1.6.

## Changes after the third critique
- Strip tallies are the same four groups as the lights (broke a rule, idling, driving, parked) and always add up to 60. Phones keep a thin row of the 60 lights.
- Rules are categories, not vehicle states: plain outlined badges with a glyph each (gauge = speeding, hourglass = idling, double chevron = harsh braking). Signal red is only for vehicles.
- Alerts: row checkboxes with one shared note for bulk acknowledge, A acknowledges a focused row, every acknowledge has Undo.
- Figures inside sentences use Fira Sans with tabular digits, and units are joined to their numbers with a non-breaking space.
- Ask: a facts line instead of an intro paragraph; the numbered questions sit under the prompt bar.
- A missing trip or vehicle says so in words with a link onward; 4xx errors are never retried.
- Touch screens get 44 px controls; the map sits in its own stacking layer so it can't cover the tab bar.

## Changes after the fourth critique
- Two kinds of red became two colours: hatched red = breaking a rule now, solid violet = broke one earlier on this trip. The strip has five groups (now, earlier, idling, driving, parked) that add up to 60; the map uses red and violet diamonds.
- "Now" and "earlier" are computed on the server from the replay position, so a rule that a trip breaks later no longer shows before it happens. Parked cars report 0 km/h.
- Trip replay marks idling stretches (amber band), the top speed (ink triangle) and harsh brakes (red ring), with a "Jump to" list for each.
- Fact lines under page titles are sentences in the text face; their counts filter the table.
- Every page sets its own tab title. Bad ids show a "not found" page with a heading and a way on.
- On phones the strip is a picture (not 60 tiny buttons) and the tallies sit on one row.
- "How it's built" is a pipeline diagram with real counts, the decisions and trade-offs, the checks that run on every push, and what's next.
- No one-sided accent bars: focus rows use a tint and a full outline.

## Auto-hide menu (desktop)
- "Auto-hide menu" at the foot of the rail slims it to a 64 px icon strip; "Keep menu open" pins it back. The choice is saved in the browser.
- While auto-hidden, resting the pointer on the strip for 120 ms opens the full 208 px menu **over** the page (width eases open over 260 ms, labels fade in just behind it); leaving closes it after 220 ms. Keyboard focus opens it too.
- Right after choosing auto-hide the strip stays shut until the pointer has left once, so the click doesn't pop it straight back open.
- The open-alerts count rides on the Alerts bell as a small pill while slim. Leaflet maps re-measure when their box changes size.
- The menu is open by default: six destinations and the live alert count are worth the space, and a hamburger would cost a click on every move. Phones keep the bottom tab bar.
