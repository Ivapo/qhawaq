---
title: map
sources:
  - web/src/map.ts
  - web/src/MapView.tsx
  - web/src/sphere.ts
  - web/src/projection.ts
  - web/src/gestures.ts
  - web/src/theme.ts
  - web/src/places.ts
  - web/src/zones.ts
  - web/map-data/prepare.mjs
  - web/map-data/README.md
covers: >
  how the map and the sphere are drawn, what is asked of the engine and how often, how the map moves,
  the colours, the map's data and the clock of a place
max_lines: 60
generated: 2027-01-01
---

# Map

A plain canvas in Miller's projection (`projection.ts`): degrees of longitude across, a stretched latitude
up, one scale in pixels to a degree. Positions, areas, paths and the Sun's elevations are the engine's.

**Layers** (`map.ts`). The day side and the thin lines over the night are drawn when the view moves. The
shade is a table of 176 x 240 elevations, asked for again after 60 s of the map's time or for a new place.
What moves is drawn on top at every frame. So is the area of the followed satellite, which `Live` asks for
once for a moment, for the map and the panel together.

**Day and night.** The night begins where the engine ends the day and is deepest 9 deg below. Marks take
their night colours from 4 deg below the horizon on (`theme.ts`). A path changes its colour there too.

**How it moves** (`live.ts`, `projection.ts`). A place that is named and a chance that is played come to the
middle of what the card and the time controls leave free. So does a satellite found by its name, once, at
the present scale. A click moves nothing. Once moved, the map can show a little past a pole; for a satellite
as much as it needs, and then it does not jump back when it is touched.

**Hands** (`gestures.ts`). Two fingers on a trackpad move the map and a mouse wheel zooms. The browser sends
both as the same event; they are told apart by the older field `wheelDelta`.

**The sphere** (`sphere.ts`) has the middle of the map in its middle and is drawn at least 5 times a second.
Its night is asked for each of its pixels. Its land is read from a flat picture of the map's land, point by
point: filling outlines fails where one goes round the far side. It is a picture: no pointer, no Tab, not
in the accessibility tree. Not drawn on a phone.

**Colours** (`theme.ts`). One table for both themes, and the style sheet has no colour of its own. Green and
amber mean good and lower quality, and nothing else. A change of the place's pink, an area's fill or the
outline has to be worked out again: the place has 3.03 to 1 at its worst, where 3 is asked. Gate B8 does it.

**Data** (`web/map-data`). `prepare.mjs` makes `world.json` from Natural Earth 5.1.2. Cities are in order of
rank, and the code relies on that.

**A place's clock** (`zones.ts`). `tz-lookup` is small and sometimes wrong. For the 97 listed cities where it
is, the right zone is in `world.json`. At any other point the clock has a "~" before it.
