---
title: page
sources:
  - web/index.html
  - web/vite.config.ts
  - web/src/main.tsx
  - web/src/live.ts
  - web/src/clock.ts
  - web/src/chances.ts
  - web/src/facts.ts
  - web/src/Page.tsx
  - web/src/Card.tsx
  - web/src/List.tsx
  - web/src/Time.tsx
  - web/src/strip.ts
  - web/src/Panel.tsx
  - web/src/Panels.tsx
  - web/src/Details.tsx
  - web/src/Footer.tsx
  - web/src/worker.ts
  - web/src/ask.ts
  - web/src/format.ts
covers: >
  the state of the page, what moves its clock, what the card, the list, the strip and the panels show,
  where the focus goes, and how the page is built
max_lines: 60
generated: 2027-01-01
---

# Page

React for what stands still, a frame loop for what moves. **The page works out no physics:** it counts,
subtracts shown times and cuts off digits. Every number is read from an engine result.

**State** (`live.ts`). One object, `Live`, outside React. A component reads from it with `useLive` and is
drawn again only when what it reads has changed, so a reader must give a number, a text or an object that
the state holds. `MapView.tsx` has the one frame loop: state, map, names over the map, then the
"painters" (strip and sphere).

**Searching** is done in a worker (`worker.ts`), with the same compiled engine and the same orbit text. A
late answer to an old question is dropped. The period starts now. While time is live and no chance is
chosen the page searches again when the first chance ends, and every 10 minutes.

**Clock** (`clock.ts`). Live, 60x, 300x, paused, or a play: from 2 minutes before a chance at 40x, at 9x
while it is open, to 100 s after it. With reduced motion a chosen chance is shown at one moment, held.
A new place, another period and the cross all go back to live.

**List** (`List.tsx`, `chances.ts`). Times are cut off, never rounded (`format.ts`), and a gap is the
difference of two times as shown. The list is one stop for the Tab key. Rows are cut off under the line of
the Sun, because that line has no ground of its own on the glass.

**Panels** (`Panels.tsx`, `facts.ts`). Three, in one place, one at a time: details, a satellite, the page
itself. Short names and short values, no sentences, nothing that unfolds. Closing a satellite's panel stops
following it. A panel takes the focus and gives it back to what opened it, else to the search field. On a
phone it stands where the card was.

**Details** (`Details.tsx`). A first page and two behind it: how the chosen chance was worked out, and why the
others have none. There each name leads to its section of a model page (`PAGES` in `facts.ts`), and "assumed"
stands beside a value when `Assumed` finds it in the engine's constant. "In reach" is the difference of its two
times as shown. What the page does not know is the last line of the first page, outside what scrolls.

**In sight in every state:** the name in the footer, which opens the credits and the checks, and with every
answer the line under the list. That line begins with the age of the orbits when it is over 24 h.

**The figures of the checks** in the page's own panel are written by hand from `docs/models/orbit.md`.

**Build** (`vite.config.ts`). `theme` writes the colours and the stored choice into the page's head, so that no
other theme is seen first. `modelPages` turns `docs/models/*.md` into `models/*.html`, with an id on each
heading. `typefaceLicense` puts the license beside the fonts. Every address is relative, so the site works
from any folder. Port 4391; the tests use others.

**Tests** (`web/tests`). The page gives them no word about what it drew: they read text by role and name, and
pixels from pictures of the window, with their own copy of the projection. `npm test` runs all but the one that
measures time: `npm run test:speed` needs a shown window that fits on the screen, and nothing else running.
