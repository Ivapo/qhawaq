---
title: physics
sources:
  - crates/engine/Cargo.toml
  - crates/engine/src/lib.rs
  - crates/engine/src/vector.rs
  - crates/engine/src/sourced.rs
  - crates/engine/src/time.rs
  - crates/engine/src/frames.rs
  - crates/engine/src/earth.rs
  - crates/engine/src/geometry.rs
  - crates/engine/src/orbit.rs
  - crates/engine/src/limits.rs
covers: >
  the engine's building blocks below the search: units, time scale, frames, Earth shape, viewing
  angles and their signs, the orbit model and its errors, and how constants and checks carry origin
max_lines: 60
generated: 2026-12-30
---

# Physics

Pure functions of time. No clock, no network, no global state. Units are km, km/s, seconds and
degrees at every boundary; radians only inside a function.

**Time.** `Utc` is f64 seconds since 1970 with no leap seconds. UT1 is taken as UTC.
`time.rs:sidereal_angle` is IAU 1982, and `time.rs:sidereal_rate` is the slope of the same
polynomial, so there is no separate constant for the Earth's rotation.

**Frames.** `TemeState` and `FixedState` are different types. `frames.rs:rotate` takes the angle
and rate as arguments, and `frames.rs:to_earth_fixed` gives it the true ones. The tests use the
first to put in a wrong rate. Everything after it is Earth-fixed.

**Earth.** WGS84. `earth.rs:Target` is latitude, longitude and height in metres.
`Target::site` gives the point and the ellipsoid's vertical.

**View** (`geometry.rs:view`):

- Incidence is measured from the ellipsoid's vertical at the target. Elevation is 90 minus it.
- Squint is in the plane at right angles to the line to the **Earth's centre**, with Earth-fixed
  velocity. Positive is forward, the opposite of ICEYE's sign.
- Right is `down x velocity`.
- `range_rate` is zero at the closest approach, `climb_rate` at the least incidence.

**Orbit.** `orbit.rs:Satellite` wraps the `sgp4` crate through
`from_elements_afspc_compatibility_mode` (WGS72). A failure is an `OrbitError`: the model's own, or
`BelowGround` when the radius is under WGS72's, which the crate does not check.
`Fleet::from_json` sets a record it cannot read aside in `unreadable`; text that is not a list is
an error.

**Constants.** `sourced.rs:Sourced` has private fields and three constructors, `published`,
`measured` and `assumed`, so none exists without an origin. `assuming` adds the part of a published
number's use that is assumed. All limits are in `limits.rs`. The page's 72 h, 6 h, 7 days and target
height come from `limits.rs:PAGE_CONSTANTS`.

**Timing.** `limits.rs:TIMING` holds the 95% timing errors that gate A2 measured, for sets from 24,
72 and 168 h old, under 500 km and above. `timing_error` takes the row for ages up to 48, 96 and 168 h,
and gives `NotMeasured` under 390 km. `a2_a3_prediction.rs` works the table out again from the
fixtures. Height is `earth.rs:rough_height_km`, above 6,371 km, on both sides.

**Checks.** `sourced.rs:Check` stores the measured value, the direction and the limit. `passed` is a
method, and the JSON form calls it while writing.
