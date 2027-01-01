# Reach

The area on the ground that a satellite can reach at one moment.

Code: `crates/engine/src/reach.rs`.

The [search](opportunity-search.md) stays at a place and asks *when*. The reach stays at a moment and
asks *where*. The limits are the same, and so are the [angles](viewing-geometry.md).

## The shape

Seen from above, with the satellite flying up the page:

```text
            \   ahead   /
    left     \    ^    /     right
 far   near   \   |   /   near   far
  (      (     \  o  /     )      )
               /     \
              /       \

 \ and /    squint 45 deg, ahead and behind
 ( and )    incidence: 5 deg at the near edge, 45 deg at the far one
```

Each side is a quarter of a ring. Under the satellite is a gap, because there the look is too steep.
Inside each area lies a smaller one, from 20 to 40 deg, where images are meant to meet the
[specification](opportunity-search.md#quality-range).

## One corner

A corner is the place with a given incidence, squint and side. **Squint** can be set at once: it is an
angle in the satellite's own level plane, so it picks a level direction `h`:

```text
h    = ahead sin(squint) + right cos(squint)            on the left: minus right
look = down cos(turn) + h sin(turn)
```

What is left is how far to **turn** the look away from straight down. Incidence is an angle at the
ground, and where the look meets the ground is not known yet. On a round Earth one triangle solves
it: the Earth's centre, the satellite and the place.

```text
r sin(turn) = R sin(incidence)          r: centre to satellite,  R: the Earth's radius
```

The Earth is not quite round, so this first try is up to 0.25 deg off. Then:

1. Follow the look until it meets the ellipsoid.
2. Work out the true incidence there, with the same function as everywhere else.
3. Turn further by what is missing. The same triangle says how much:
   `d(turn) = d(incidence) x R cos(incidence) / (r cos(turn))`.

Each round leaves less than 1/250 of the error, so the third or fourth look is right to 2 mm on the
ground. This is Newton's method, with the slope taken from a simpler Earth.

**Meeting the ellipsoid.** Stretch everything along the Earth's axis until the Earth is a ball. Straight
lines stay straight, and where a line meets a ball is a quadratic equation.

## The outline

The corners go once around the area. Two neighbours are at most 2.5 deg of squint apart along an edge of
one incidence, and at most 1.25 deg of incidence along an edge of one squint. A map joins them by
straight lines. These lines are at most 0.02 deg of incidence and 0.03 deg of squint off the true edge
(measured, 150 random satellites and moments).

Longitudes run on from the satellite's own. From 179 deg one step east is 181, not -179, so an area over
the Pacific is one piece.

## A pole inside

Walk once around the pole, and your longitude goes around too, by 360 deg. Walk around any other area, and
it comes back to where it was. So the engine adds up the steps in longitude. If they make a full turn,
the area holds a pole. A flat map cannot draw that, and the engine gives no outline. For this fleet it
does not happen: in 12,000 outlines the highest edge was at 87.2 deg (measured).

## On the map

The page's map is in Miller's projection, which stretches the north and the south. **An area looks larger
near a pole than it is.** A degree of longitude always has the same width on it, but on the ground it gets
shorter towards the pole. So at latitude L an area is drawn 1 / cos(L) times too wide:

| Latitude | Too wide | Too high |
|---|---|---|
| 0 | 1.0 | 1.0 |
| 60 deg | 2.0 | 1.5 |
| 75 deg | 3.9 | 2.0 |
| 80 deg | 5.8 | 2.3 |

The height follows from the projection, `1.25 ln tan(45 deg + 0.4 L)`, whose slope is `1 / cos(0.8 L)`. The
satellite passes over the same width of ground everywhere. Only the picture grows.

## How far to each side

The two distances are from the point below the satellite, straight out to the right, to 5 deg and to 45
deg of incidence, [along the ground](viewing-geometry.md#distance-along-the-ground). To the left they
differ by at most 0.4 km (measured).

## Old elements

Past [7 days](orbit.md#age-of-the-elements) there is no outline. The search gives no opportunity then, and an
area would promise what it denies. The height and the two distances are still given.

## Limits of the model

- One moment. A second later the area has moved by about 7 km.
- The limits are for the centre of an image, and the same for every satellite: **assumed**.
- No terrain.

## Check

Gate B2 asks the area and the search the same question. A place is inside the left outline exactly when
the search has an opportunity open to the left, and the same on the right. The outline is joined by
straight lines on a map in Miller's projection. The inner outlines are held against the angles at that
moment. Cases within 0.05 deg of incidence or 0.1 deg of squint of a limit, about 1 km on the ground, are
not judged.

| Cases | Number | Not judged | Wrong |
|---|---|---|---|
| Around every window of gate A1 | 32,440 | 0.6% outer, 0.7% inner | **0** |
| Random places within 10 deg of the point below | 20,000 | 0.4%, 0.4% | **0** |
| Just inside and just outside every edge | 4,800 | none | **0** |

Of the last, over 130 of each 400 are above 70 deg of latitude, and 48 or more have an outline across 180 deg.
The same comparison fails, as it should, with left and right swapped and with the outer limit at 44 deg.

At the two distances to the side, incidence is 5 and 45 deg to within a millionth of a degree. The distances are
within 0.41% of the triangle on a round Earth, for 2,048 satellites and moments (gate B13).
