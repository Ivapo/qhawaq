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

## From a point back to latitude and longitude

For a map the way back is needed: which place lies straight below a satellite, and how high it is.
Longitude is easy, since the Earth is round that way. Latitude is not. The vertical through the
satellite does not come from the Earth's centre. It crosses the axis lower down, by `e2 n sin(lat)`:

```text
tan(lat) = (z + e2 n sin(lat)) / sqrt(x^2 + y^2)
height   = sqrt(x^2 + y^2) cos(lat) + z sin(lat) - 6378.137 sqrt(1 - e2 sin^2(lat))
```

The latitude is on both sides of the first line. So begin with the line to the Earth's centre, put it
in on the right, and take what comes out on the left. Each round makes the error at least 149 times
smaller, and the engine does five. Leaving this out would put a satellite up to 0.18 deg, or 20 km, away from
where it is.

The page shows the height of a satellite from here, to 10 km.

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

The point below a satellite is within 0.041 km of Skyfield's on the ground, and the height within 1 m, for
2,048 satellites and moments (gate B13). With the latitude taken from the Earth's centre it is up to 20 km
off, and the gate fails.
