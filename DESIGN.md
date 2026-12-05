# Design: FleetPulse, map-first operations on an andon board

The fleet is shown the way professional fleet platforms show it: the map is the work surface, a docked list does the triage, and a thin top bar carries navigation, search and the replay controls. The product's own idea, the **andon board** of a Michigan car plant (every station running, waiting or calling for help), lives in one place: the board under the top bar. Navigation, tables, tabs and inputs stay standard.

## Scene
A fleet operations manager at a desk monitor all day (light theme by default), or a dispatch room in the evening (dark theme). The switch is in the top bar and remembered per browser.

## Colour
| Role | Token | Light | Dark |
|---|---|---|---|
| Ground | `--ground` | #F4F6F8 | #0F1720 |
| Panel / panel-2 | `--panel`, `--panel-2` | #FFFFFF, #F1F4F7 | #111C26, #16232E |
| Hairlines | `--line`, `--line-strong` | #DDE3E8, #C3CDD6 | #223140, #2F4152 |
| Ink | `--ink`, `--ink-2`, `--ink-3` | #14202B, #4A5B6B, #66778A | #E3E9EE, #A3B3C2, #8597A8 |
| Rail | `--rail`, `--rail-ink` | #1F3A52, #E6EEF5 | #0B1219, #DCE5EC |
| Action / selection | `--action`, `--select` | #24557F, #1F3A52 | #9CC4E6, #9CC4E6 |
| Running | `--run` | #1E8E3E | #2FA650 |
| Waiting (idling) | `--call` | #F2A900 | #F2B01E |
| Breaking a rule now | `--stop` | #C62828 | #E04848 |
| Broke one earlier | `--mark` | #7B4FB8 | #9A72D6 |
| Parked | `--standby-edge` | #5E6F7E outline | #A3B3C2 outline |

Signal colours mean vehicle state and nothing else. State is never colour alone: one symbol set is shared by the board, map, legend and lists (square = driving, round = idling, outlined square = parked, diamond with a ring = breaking a rule now, plain diamond = broke one earlier on this trip); on the board, idling cells are notched and "now" cells hatched. Rules are categories, so they get plain outlined badges with a glyph. Charts use steel blue and ink. Charts and map paths take their colours from `useColors()` because SVG attributes can't read CSS variables.

## Type
- **Barlow** (drawn from US highway signage) for all text, with tabular figures (`.num`) for every number, time and ID. **Barlow Semi Condensed** 600 for page titles and the top-bar crumbs, **Barlow Condensed** 600 for the big board counts and telemetry figures.
- Scale 12 / 13 / 15 / 17 / 22 / 28 px. Headings use `text-wrap: balance`; no eyebrows, kickers or spaced capitals.

## Shape and density
- Hairline borders, no decorative shadows (only the callout, the find menu and the toast float). Radius 4 px on sections, 6 px on controls.
- Shell: a 64 px auto-hiding icon rail (216 px when open), a 52 px top bar, the board, then the work area. Table pages run edge to edge under their page head; Overview, Trip and How it's built keep framed sections.

## The board (signature)
Each state group has its count over its own lights: Breaking a rule · Broke one earlier · Idling · Driving · Parked, always adding up to 60. Lights are 9 × 22 px; hover or focus shows the vehicle in a tooltip; the whole board is one keyboard stop (arrow keys, Home, End, Enter). On phones it becomes a picture of 4 px lights under short labels.

## Live
The map fills the work area. Top-left: zoom and "show the whole fleet". Bottom-left: the legend, drawn with the real symbols. Right: a 372 px docked panel with tabs (Rule breaks · All vehicles · Alerts) and lists grouped under "Breaking a rule now" and "Broke a rule earlier on this trip". Selecting a row or marker rings the vehicle on the map and opens a callout with the rule, speed, engine and links to replay the trip or open its history.

## Top bar
FleetPulse / page name / detail · Find a unit or trip (combobox: "359" opens Unit 359, "359 2183" opens that trip) · replay controls (pause, 1× / 4× / 16×, position in the 60-minute loop, "Back to shared clock" once you've taken control) · theme switch. A paused or sped-up replay is the visitor's own: the position is sent with each poll (`/api/live?at=`).

## Motion
- 120–260 ms colour and size transitions with `cubic-bezier(0.23, 1, 0.32, 1)`; buttons scale to 0.97 on press.
- Map markers glide linearly between the 2 s updates (disabled while zooming). Skeletons shimmer while loading. Nothing pulses.
- With `prefers-reduced-motion`, movement is removed and only colour transitions remain.

## Browser surfaces
Focus ring 2 px `--focus` with a 2 px offset; selection tinted with `--select-fill`; thin scrollbars in `--line-strong`; link underlines offset 3 px.

# History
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
