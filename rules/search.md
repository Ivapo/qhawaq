---
title: search
sources:
  - crates/engine/src/search.rs
  - crates/engine/examples/results.rs
covers: >
  how opportunities are found, what a result carries, where a search stops, and which reason a
  satellite without an opportunity gets
max_lines: 60
generated: 2026-12-30
---

# Search

`search.rs:search` works on one trajectory, a function from time to an Earth-fixed state.
`search_satellite` and `search_fleet` call it. `examples/results.rs` prints the same JSON natively.

**Method.** A 60 s first look over the period plus 20 minutes on both sides. Passes are the
stretches between two greatest distances. In a pass that comes inside 45 deg of incidence, knots are
set every 10 s, plus the least incidence and the zero of squint. Each of five limits is bisected on its
own between knots, to 1e-6 s. The crossings cut the pass into pieces, each tested in its middle.
Neighbouring pieces inside the limits are joined.

`search.rs:bisect` returns the moments on both sides of a change. A window starts on the good side of
its crossing, so its ends pass their own checks.

**An opportunity** has a start and an end, each with `cut`, true when the search began or stopped
there. `shown` is the moment of least squint, inside 20 to 40 deg if any of it is; of two within 1e-6
deg the earlier. `limits` and `quality` are the checks at that moment. The label and the length are
methods. `closest_approach` is `None` when the orbit model fails before it.
`timing` is `limits.rs:timing_error` for the age and height at the moment shown.

**Where it stops** (`stopped_by`, `searched_to`): the end of the period, the elements' 7 days, or the
last moment at which the orbit model works. What was found before is kept. An error in the 20 minutes
outside the period changes nothing.

**Reasons**, the first that applies, for the part searched:

1. `OrbitModelFails`: only when it fails at the start. The one reason without a check.
2. `ElementsTooOld`: over 7 days at the start.
3. `NeverRises`: highest elevation below 0.
4. `TooFarToTheSide`: least incidence above 45 deg.
5. `SquintBeyondLimit`: the pass with the least squint while incidence is inside 5 to 45.
   `squint` is `None` when only the steep middle of a pass was searched.

`FleetResult::all_too_old` is true when every satellite has reason 2.
