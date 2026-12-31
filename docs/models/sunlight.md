# Sunlight

When it is day at a place, and how high the Sun stands there. A radar works at night too. The Sun is
here because people think in days and nights.

Code: `crates/engine/src/sun.rs`.

## The Sun among the stars

Seen from the Earth, the Sun goes once around the sky in a year, about 1 deg a day. The formula is the
[US Naval Observatory's](https://aa.usno.navy.mil/faq/sun_approx). With `D` the days since
2000-01-01 12:00, and all angles in degrees:

```text
g = 357.529 + 0.98560028 D                      how far the Earth is along its oval orbit
q = 280.459 + 0.98564736 D                      where a Sun of even speed would be
L = q + 1.915 sin(g) + 0.020 sin(2 g)           where the true Sun is
e = 23.439 - 0.00000036 D                       the tilt of the Earth's axis
```

**Why the two sines.** The Earth's orbit is slightly oval. The Earth is nearest to the Sun in January
and moves fastest then, so the Sun seems to hurry. In July it seems to dawdle. So the true Sun is up to
1.9 deg ahead of an even one, or behind it.

**Why the tilt.** The Sun's yearly path leans against the equator by `e`. So it stands over the northern
half in June and over the southern half in December:

```text
sun = (cos L,  cos e sin L,  sin e sin L)       length 1, axes fixed to the stars
```

## The Sun over the turning Earth

The same rotation as for a satellite, by the [sidereal angle](time-and-frames.md#the-sidereal-angle).
After it, the arrow `sun` points to where on Earth the Sun is overhead.

## Elevation

How high the Sun's centre stands above the horizon. One arrow points
[straight up](time-and-frames.md#latitude-longitude-and-the-vertical), the other to the Sun:

```text
sin(elevation) = up . sun
               = sin(lat) sun.z + cos(lat) (cos(lon) sun.x + sin(lon) sun.y)
```

90 deg is overhead, 0 is on the horizon, and below 0 the Sun is down.

## Day

It is day when the elevation is **at least -0.8333 deg**
([published](https://aa.usno.navy.mil/faq/RST_defs)). The limit is below zero for two reasons:

- The Sun is a disc. Its upper edge rises first, 16 arcminutes before its centre.
- The air bends light. Near the horizon the Sun is seen 34 arcminutes higher than it is.

Together that is 50 arcminutes, or 0.8333 deg. The elevation given is without the bending: only the
limit takes it in.

## Days and nights of a place

From midnight to noon the Sun only climbs, and from noon to midnight it only sinks. So it crosses the
limit at most once in each. The engine finds every noon and midnight, then the crossings between
them, by [bisection](opportunity-search.md#how-it-is-found). Near the poles there may be no crossing
for months.

The first period and the last are marked **cut**: there the time asked about began or ended, and not
the day.

## Limits of the model

- The formula is good to about 1 arcminute, 0.017 deg (published).
- The Sun is taken to be infinitely far. From the edge of the Earth it is really up to 0.0024 deg lower.
- Where the Sun rises straight up, 0.01 deg is 2.4 s. Where it slides along the horizon, near the poles, the
  same 0.01 deg can be many minutes.
- The horizon is smooth. A mountain in the east makes the morning later. The air bends more on a cold
  day than on a warm one, and the limit is for an average.
- UT1 is taken to be UTC, as [everywhere here](time-and-frames.md#limits-of-the-model).

## Check

Gate B1, against Skyfield with JPL's ephemeris DE421, which knows the true motion of the planets:

- **Elevation:** 2,000 random moments from 2026 to 2035, each at a random place. The largest difference is
  0.011 deg, and the gate allows 0.02.
- **Days:** six places, 72 h from each equinox and solstice of 2027. The reference is written with the limit
  raised and lowered by 0.02 deg. Every day here holds the raised one and lies inside the lowered one.
  Away from the poles, sunrise and sunset are within 3.4 s of Skyfield's.

The same comparison fails, as it should, with the Sun 0.1 deg too far along its path.
