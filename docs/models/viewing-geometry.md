# Viewing geometry

The three things that decide if a satellite can image a place: incidence, squint and side.

Code: `crates/engine/src/geometry.rs`. Everything is in Earth-fixed axes, in which the target
stands still. See [time and frames](time-and-frames.md).

## Incidence

Stand at the target. One arrow points straight up. Another points to the satellite. **Incidence is
the angle between them.**

```text
              up
               |        satellite
               |       /
               |  i   /          i = incidence
               |     /
               |    /            0 deg: straight overhead
               |   /            90 deg: on the horizon
               |  /
   ____________|_/____________
             target
```

```text
u = (satellite - target) / distance
cos(incidence) = up . u
```

`up` is the [vertical of the ellipsoid](time-and-frames.md#latitude-longitude-and-the-vertical), not
the line from the Earth's centre. The code takes the angle from its sine and cosine together,
because the cosine alone is nearly flat close to overhead.

**The limits.** A radar measures distance. When it looks almost straight down, every point of the
ground is at nearly the same distance, and the picture folds together. When it looks very flat, the
signal is weak and the shadows are long. ICEYE publishes 5 to 45 deg for the Spot mode, and 20 to
40 deg as the range in which images are meant to meet the specification.

The page calls this angle "from overhead". That the limits are
[the same for every satellite](#the-same-limits-for-every-satellite) is assumed.

An incidence of 31 deg passes both. For it to become 46, the satellite would have to fly farther to
the side of the target.

## Horizon

Elevation is 90 deg minus incidence. A satellite can be seen when it is above 0. **That the horizon
is at 0 is assumed**: the ground is smooth, with no hills, and the air does not bend the line.

## Squint

**The limit of 45 deg is published, and two things about it are assumed:** that it holds for every
satellite, and how the angle is measured. The page calls the size of this angle "off side-on".

Now ride on the satellite. It looks out to its side. **Squint is how far ahead of straight-out-to-
the-side, or how far behind, it must look to see the target.** 0 is straight out to the side. +90 is
straight ahead, and -90 straight behind.

```text
down  = from the satellite to the Earth's centre
right = down x velocity
ahead = right x down                    all three with length 1
L     = unit vector from the satellite to the target

squint = atan2(L . ahead, |L . right|)
```

The velocity is the one over the turning ground. During a pass squint falls from near +90 to near
-90, and is zero close to the closest approach. The limit is 45 deg either way.

**The definition is assumed.** The pages read give the limit and do not say how the angle is
measured. Four ways were tried against the 70 open images with more than 5 deg of squint. This one
is the closest: half of them agree within 0.6 deg, and the worst is 6.3 deg off. So near the limit,
a start or an end can be wrong by seconds. ICEYE counts squint backward as positive. qhawaq counts
forward as positive.

## Side

Right if `L . right` is positive, left if not. Both sides are allowed: of the 728 open images, 367
look left and 361 right, and 28 of 35 satellites have done both.

## Distance along the ground

How far a place is from the point below the satellite. The Earth is taken to be a ball for this:

```text
distance = 6371 km x (angle between the two verticals)
```

**The ball is assumed.** Against the shortest way over the ellipsoid it is up to about 0.6% off, which is 6
km in 1,000. Nothing is decided by this number. It is only shown, to 10 km.

## The same limits for every satellite

**The limits are published, and that they hold for every satellite is assumed.** Both are true at once, so the
page names the source and says "assumed" beside the same number. ICEYE's product specification 6.0.7 gives for
the Spot mode an incidence of 5 to 45 deg, with 20 to 40 deg for full quality, and a squint of up to 45 deg. It
does not split them by generation, and qhawaq uses them for every satellite, old and new.

## Limits of the model

- The limits are for the centre of an image. Its edges can lie outside.
- No terrain: a mountain does not hide a valley.
- Real images used for checking lie between 19.8 and 44.4 deg of incidence. They say nothing about
  steeper looks.

## Check

- Against Skyfield, at both ends of every window of gate A1. See
  [opportunity search](opportunity-search.md#check).
- Against ICEYE's own numbers, with ICEYE's own orbit states: the side agrees for all
  344 images of the two periods. For the 276 Spot and Dwell images, half agree in incidence within
  0.001 deg, 95% within 0.011 deg, and the worst is 0.33 deg off. For the 38 of them with more than 5
  deg of squint, half agree within 0.4 deg, and the worst is 1.8 deg off.
- The distance along the ground is within 0.56% of GeographicLib's over the ellipsoid, for 200 pairs of
  places up to 3,000 km apart (gate B2).
