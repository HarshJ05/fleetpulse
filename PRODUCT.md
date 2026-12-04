# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

React (Vite) frontend, Node.js + Express API, PostgreSQL for vehicles/rules/acknowledgements, ClickHouse for time-series readings and materialized views. Deployed as one Vercel project (static site + Express serverless function).

## Users

Fleet operations managers who supervise a fleet of cars during the working day. They keep the dashboard open on a desktop monitor, glance at it often, and act when something needs attention: a vehicle speeding, idling too long, or braking hard. Secondary visitors: engineers and recruiters evaluating the project, who need to understand within seconds that the data is real and live.

## Product Purpose

FleetPulse shows where every vehicle is right now, flags unsafe or wasteful driving automatically, and lets a manager investigate any trip or ask a question about the fleet in plain English. Success: a manager can go from "something is wrong" to "which car, which trip, what happened" in under a minute.

## Positioning

Built on real driving data, not mock numbers: 4.43 million OBD-II readings from 349 cars driven in Ann Arbor, Michigan (Vehicle Energy Dataset, Nov–Dec 2017), with real trips replayed as a live stream. Every alert points to a real trip that can be replayed second by second.

## Operating Context

- Live map: 60 vehicles replaying real recorded trips on a 60-minute loop; positions refresh every 2 seconds.
- Alerts: speeding (> 120 km/h), long idling (> 10 min per trip), harsh braking (≥ 3 hard stops per trip). Thresholds are editable per visitor (saved in the browser; shared defaults stay fixed); alerts can be acknowledged with a note.
- Trips: 6,633 trips, each with distance, duration, max speed, idle time, fuel and harsh-brake count; any trip can be replayed on the map with speed and acceleration charts.
- Ask your fleet: plain-English question → AI-written SQL → safety check → read-only query → table and chart. Runs in demo mode with prepared questions when no API key is set.
- Under the hood: a live benchmark comparing a daily report from 4.4M raw rows vs the materialized view.

## Capabilities and Constraints

- Data window is fixed: 1 Nov – 27 Dec 2017. Timestamps are real; the "live" view is a replay, and the UI must say so honestly.
- 349 vehicles: ICE, HEV, PHEV and EV; classes Car/SUV/Truck. Vehicles are named "Unit 008" etc. (no makes or models in the dataset).
- No user accounts; the public demo is open. Writes (rules, acknowledgements) are rate-limited.
- Fuel for petrol cars is estimated from the mass-air-flow sensor where the logger did not record fuel rate.

## Evidence on Hand

- Data: `data/*.parquet`, `data/vehicles.csv` (derived from github.com/gsoh/VED, Apache-2.0).
- No customers, testimonials or usage numbers exist. Never invent them.

## Product Principles

1. Truth first: every number on screen comes from a query on real data; label replays and estimates as such.
2. Attention is scarce: what needs action (open alerts, moving vehicles) is visible before anything decorative.
3. Every summary leads to its evidence: a KPI leads to a list, a list to a trip, a trip to its replay.
4. Fast by design: the dashboard reads pre-aggregated tables; heavy queries are the exception.

## Accessibility & Inclusion

WCAG 2.2 AA contrast, full keyboard navigation, status never conveyed by color alone, respects prefers-reduced-motion.
