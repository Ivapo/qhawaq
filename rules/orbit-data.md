---
title: orbit-data
sources:
  - web/src/orbits.ts
  - web/src/snapshot/README.md
  - web/src/Panels.tsx
covers: >
  when the page asks CelesTrak, what it keeps, what it falls back on and what it says about it
max_lines: 40
generated: 2027-01-01
---

# Orbit data

`loadOrbits` in `web/src/orbits.ts` runs once for each load of the page, before React.

- An attempt is written to local storage (`qhawaq.attempt`) **before** the request. For 6 h after
  it, whatever came of it, nothing is asked. A load that was broken off counts.
- If local storage cannot be written, CelesTrak is not asked at all.
- Only a 200 whose text the engine can read is stored (`qhawaq.orbits`, with its fetch time). Any
  other status, a dropped connection, a wait of 20 s or a text that is no list is a failure.
- Without a fresh answer the newer of the stored list and the built-in snapshot is used.
- The source, the fetch time and the last failure with the next try are behind the name "Qhawaq". The
  orbits' own age is in "Details", and over 24 h also on the line that opens it.

The 6 h come from `crates/engine/src/limits.rs:REFETCH_AFTER`. The snapshot is `iceye.json` in
`web/src/snapshot/`. Its fetch time is in `orbits.ts`, so change both together.

No test asks CelesTrak. `web/tests/setup.ts` puts a stub in its place and blocks every other host.
