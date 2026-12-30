---
title: binding
sources:
  - crates/wasm/Cargo.toml
  - crates/wasm/src/lib.rs
  - crates/wasm/tests/native_vs_wasm.mjs
  - web/src/engine.ts
covers: >
  what crosses between the engine and the page, in which form, and what has to stay in step
max_lines: 40
generated: 2026-12-30
---

# Binding

`crates/wasm` converts types and contains no physics.

- `Engine::new(text)`: CelesTrak's JSON list. An error if it is no list or holds no satellite.
- `names()`: JSON list, in the order that `positions` uses. `search` keeps the same order.
- `positions(utc)`: Earth-fixed km, three numbers for each satellite, NaN where there is none.
- `search(latitude, longitude, height, from, hours)`: `FleetResult` as JSON text.
- `page_constants()`: the constants the page needs before it has a result.

Results cross as text written by the engine's own types, so no other library is needed.
`web/src/engine.ts` repeats those types by hand: change them together with `search.rs`,
`sourced.rs` and `orbit.rs`.

`wasm-bindgen` is pinned to the exact version of the tool that wasm-pack has in its cache. Raising it
makes wasm-pack fetch or build another. The package goes to `crates/wasm/pkg`, which is not tracked.
