---
title: page
sources:
  - web/index.html
  - web/vite.config.ts
  - web/src/main.tsx
  - web/src/App.tsx
  - web/src/Results.tsx
  - web/src/Working.tsx
  - web/src/globe.ts
  - web/src/format.ts
covers: >
  what the page shows and draws, where its numbers come from, its clock, and how it is built
max_lines: 60
generated: 2026-12-30
---

# Page

React and CesiumJS. It works out no orbit and no angle: every number shown is read from an engine
result, and `format.ts` is where they are rounded. The camera's direction is the one thing worked
out from a velocity, for the picture only.

**Always in sight:** the sentence on what is not known (sticky at the top of the panel) and the
credit line (fixed at the bottom), in every state and in a narrow window.

**Clock** (`App.tsx`). Live, or held at the moment of a chosen row. The globe asks for the time at
every picture and draws all satellites at the engine's positions. Choosing a row holds the clock and
draws the line of sight, the vertical at the target and 150 s of path on each side, with the camera
looking along the path so that right is right. "Back to now", a second click or a new target ends it.

**Search.** From now, for 72 h. When the first listed opportunity ends, the page asks again, unless
the clock is held.

**Results** (`Results.tsx`). One row for each satellite: its next opportunity in order of start, or its
reason. Every opportunity shows how good its times are. A cut end and a search that stopped early are said on the row. When every satellite's
elements are too old, only that is said.

**Working** (`Working.tsx`). Each line's name leads to a section of a model page. Each limit shows its
origin, and an assumed one, or an assumed part, carries the mark "assumed".

**Build** (`vite.config.ts`). Two small plugins: `modelPages` turns `docs/models/*.md` into
`models/*.html` with an id on each heading, and `cesiumFiles` copies CesiumJS's workers and its
Natural Earth II tiles. No token is set and no other host is asked. Port 4391.
