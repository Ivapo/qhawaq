# Time and frames

An orbit is worked out in axes that do not turn. A town turns once a day with the ground. This
page is how one is put beside the other.

Code: `crates/engine/src/time.rs`, `frames.rs`, `earth.rs`.

## Time

Every moment is UTC, as seconds since 1970-01-01 00:00. No leap seconds are needed, because
nothing leaves UTC. Seconds are used and not a Julian date because they keep more digits: steps
of 0.24 microseconds, against 40.

## The sidereal angle

How far the Earth has turned, from the direction of the spring equinox to the Greenwich meridian
(IAU 1982):

```text
T     = (UTC - 2000-01-01 12:00) in days / 36525
angle = 67310.54841 + (876600 x 3600 + 8640184.812866) T + 0.093104 T^2 - 0.0000062 T^3
        in seconds of time; 86400 of them are one full turn
```

It grows by one turn in 23 h 56 min 4 s, not in 24 h. In a day the Earth also moves about one
degree around the Sun, and must turn that much more to face it again.

## From the stars to the ground

One rotation about the Earth's axis by the sidereal angle `a`:

```text
x' =  x cos a + y sin a
y' = -x sin a + y cos a
z' =  z
```

The velocity is rotated the same way. Then the drift of the turning ground is taken away, or a
satellite would seem to fly over a still Earth:

```text
v' = R v - w x r'        w = 7.292e-5 rad/s, about the axis
```

At 550 km up that drift is as much as 0.5 km/s, out of 7.6.

## Latitude, longitude and the vertical

The Earth is an ellipsoid, WGS84: 6378.137 km to the equator, and flattened by 1 part in 298.257.

```text
up = (cos lat cos lon, cos lat sin lon, sin lat)
n  = 6378.137 / sqrt(1 - e2 sin^2 lat)          e2 = f (2 - f)
target = (n up.x, n up.y, n (1 - e2) up.z) + height x up
```

Latitude on a map is measured from the vertical, not from the Earth's centre. The two directions
differ by up to 0.19 deg.

## Height of the target

The page always uses 0: every place is on the smooth ellipsoid. **This is assumed.** Over the 728
open images the true height moves incidence by at most 0.42 deg, for one at 7,370 m.

## Limits of the model

- UT1, the time that follows the Earth's true rotation, is taken to be UTC. They differ by 0.09 s
  now, which is about 41 m at the equator. By design they never differ by more than 0.9 s, or 420 m.
- The small wander of the poles, about 10 m, is left out.

## Check

Over 72 h the positions stay within 45 m of Skyfield's for all 64 satellites. Skyfield corrects
UT1, and that difference is nearly all of the 45 m. The sidereal angle also matches Vallado's
published example for 1992-08-20 (a unit test in `time.rs`).
