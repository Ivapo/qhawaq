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
  - crates/engine/src/sun.rs
  - crates/engine/src/reach.rs
  - crates/engine/src/limits.rs
covers: >
  the engine's building blocks below the search: units, time scale, frames, Earth shape, viewing
  angles and their signs, the orbit model and its errors, the Sun and the days, the area a satellite
  can reach, and how constants and checks carry origin
max_lines: 60
generated: 2026-12-31
---

# Physics

Pure functions of time. No clock, no network, no global state. Units are km, km/s, seconds and
degrees at every boundary; radians only inside a function.

**Time.** `Utc` is f64 seconds since 1970 with no leap seconds. UT1 is taken as UTC.
`time.rs:sidereal_angle` is IAU 1982, and `time.rs:sidereal_rate` is the slope of the same
polynomial, so there is no separate constant for the Earth's rotation. `time.rs:bisect` returns the
moments on both sides of a change, 1e-6 s apart, and `time.rs:Edge` is an end that can be `cut`. The
search and the Sun use both.

**Frames.** `TemeState` and `FixedState` are different types. `frames.rs:rotate` takes the angle
and rate as arguments, and `frames.rs:to_earth_fixed` gives it the true ones. The tests use the
first to put in a wrong rate. Everything after it is Earth-fixed.

**Earth.** WGS84. `earth.rs:Target` is latitude, longitude and height in metres.
`Target::site` gives the point and the ellipsoid's vertical. `earth.rs:GroundPoint::below` is the way back
from a position, five rounds of a fixed point. `earth.rs:distance_along_ground_km` is on a ball of
`earth.rs:MEAN_RADIUS`, assumed.

**View** (`geometry.rs:view`, with the satellite's own directions from `geometry.rs:axes`):

- Incidence is measured from the ellipsoid's vertical at the target. Elevation is 90 minus it.
- Squint is in the plane at right angles to the line to the **Earth's centre**, with Earth-fixed
  velocity. Positive is forward, the opposite of ICEYE's sign.
- Right is `down x velocity`.
- `range_rate` is zero at the closest approach, `climb_rate` at the least incidence.

**Orbit.** `orbit.rs:Satellite` wraps the `sgp4` crate through
`from_elements_afspc_compatibility_mode` (WGS72). A failure is an `OrbitError`: the model's own, or
`BelowGround` when the radius is under WGS72's, which the crate does not check.
`Fleet::from_json` sets a record it cannot read aside in `unreadable`; text that is not a list is
an error. `Fleet::ground_points` and `Fleet::ground_track` give latitude, longitude and height, NaN where there
is no position.

**Sun** (`sun.rs`). The US Naval Observatory's short formula, turned by the engine's own sidereal angle, and
infinitely far. `sun.rs:elevations` (a table) and `sun.rs:elevations_at` (points) go through one function in
one order, so they agree to the last digit. Day is a `Check` against `limits.rs:DAYLIGHT`.
`sun.rs:periods` takes the Sun as a function, so that a test can put it wrong. A boundary between two periods
is the first moment of the later one.

**Reach** (`reach.rs`). `reach.rs:reach` takes one state, an age check and the limits. A corner comes from the
triangle on a round Earth, corrected with `view` until incidence is within 1e-7 deg. Corners are at most 2.5
deg of squint or 1.25 deg of incidence apart. Longitudes run on from the satellite's. An outline is `None` when
its longitudes make a full turn (a pole is inside) or when the age check fails.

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
