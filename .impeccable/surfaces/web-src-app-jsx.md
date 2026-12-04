---
version: 1
slug: "web-src-app-jsx"
primary_target: "web/src/App.jsx"
related_targets: []
---

# FleetPulse dashboard (web app shell)

Scope: the whole app (Live, Overview, Alerts, Trips, Vehicle, Ask). Mode: Operate.
Audience: fleet operations manager at a desk monitor in daylight; secondary: engineers/recruiters judging in seconds that the data is real and live.
Task: notice what needs attention, open the vehicle or trip, act (acknowledge, tune a rule), or ask a question in plain English.
Constraints: replay must be labelled as a replay of 2017 data; no invented claims.

## Direction contract

THESIS: The fleet as a production line. FleetPulse reads like an andon board from a Michigan car plant, where every vehicle is a station that is either running, waiting or calling for help. This replaces the category default of a dark navy map wall with floating KPI cards.

OWN-WORLD: A light, cool steel-grey ground (#F4F6F8), white work panels and hairline #D9E0E6 borders. A deep steel-blue rail (#1F3A52) carries the navigation. Andon signal colours appear only where they mean state: run green #1E8E3E, call amber #F2A900 (text #8A5300), stop red #C62828, standby grey #8796A5. The type is Fira Sans for the UI, with Fira Code tabular figures for every number. Panels are dense, with square 6 px corners and no shadows beyond 1 px.

STORY: The manager sees at once how many cars are running, how many are calling and which ones. They click a light to fly to that car, open its trip and watch the replay with the hard stops marked. They acknowledge the alert with a note, then ask the fleet a question and get SQL plus a chart.

FIRST VIEWPORT: The left rail holds the logo and nav (Live, Overview, Alerts, Trips, Ask). The top band is the ANDON STRIP: 60 cells, one per live vehicle, coloured by status, labelled with the unit number, with the counts beside them (running / idling / parked / open alerts) and a "Replaying real trips · Nov 2017" tag. Below it, a full-height map (Esri light grey) fills about 70% of the width, and a right panel lists the selected vehicle's telemetry, or the open alerts when nothing is selected. The primary action is selecting a vehicle, from the strip or the map.

FORM: Andon board (direction 7 of 7 grounded; degraded roll, no challengers). seed:0f5d5d08237f4e3d. Signature move: the andon strip. Its cells change state with a 200 ms colour fade, and an amber or red cell carries a corner notch, so state is never shown by colour alone.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
