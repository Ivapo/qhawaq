---
title: binding
sources:
  - crates/wasm/Cargo.toml
  - crates/wasm/src/lib.rs
  - crates/wasm/tests/native_vs_wasm.mjs
  - crates/wasm/tests/speed.mjs
  - web/src/engine.ts
covers: >
  what crosses between the engine and the page, in which form, and what has to stay in step
max_lines: 40
generated: 2027-01-01
---

# Binding

`crates/wasm` converts types and contains no physics.

- `Engine::new(text)`: CelesTrak's JSON list. An error if it is no list or holds no satellite.
- `names()`: JSON list, in the order that `positions` uses. `search` keeps the same order.
- `positions(utc)`: Earth-fixed km, three numbers for each satellite, NaN where there is none.
- `search(latitude, longitude, height, from, hours)`: `FleetResult` as JSON text.
- `ground_points(utc)` and `ground_track(satellite, from, step, count)`: latitude, longitude and height in km,
  NaN where there is none.
- `sun_elevations(utc, latitudes, longitudes)` and `sun_elevations_at(utc, points)`: degrees.
- `day_and_night(latitude, longitude, from, hours)` and `reach(satellite, utc)`: JSON text. `reach` gives `null`
  where the satellite has no position.
- `page_constants()`: the constants the page needs before it has a result.

A satellite is its place in `names`. A place out of range, a satellite not in the list and points of an odd
length are errors, thrown as text. Lists of numbers cross as `Float64Array`.

Other results cross as text written by the engine's own types, so no other library is needed.
`web/src/engine.ts` repeats those types by hand: change them together with `search.rs`,
`sourced.rs`, `orbit.rs`, `sun.rs`, `reach.rs`, `time.rs` and `limits.rs`. The page uses every call but
`positions`.

`engine.ts` fetches and compiles the WebAssembly once. The page's worker is handed the compiled module and the
text of the orbits, and makes its own `Engine` from them.

`native_vs_wasm.mjs` compares both engines. `speed.mjs` times one frame's calls, and needs a machine on which
nothing else runs.

`wasm-bindgen` is pinned to the exact version of the tool that wasm-pack has in its cache. Raising it
makes wasm-pack fetch or build another. The package goes to `crates/wasm/pkg`, which is not tracked.
