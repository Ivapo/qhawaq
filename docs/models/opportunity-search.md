# Opportunity search

An **opportunity** is a continuous stretch of time in which one satellite sees the target inside
every limit: incidence from 5 to 45 deg and squint within 45 deg, to either side.

Code: `crates/engine/src/search.rs`.

## How it is found

The angles change smoothly, but the answer is yes or no. Asking "can it now?" every ten seconds
would miss short opportunities and get every start and end wrong. So the search looks for the
moments when something changes.

1. **Passes.** Once a minute, take the speed at which the distance changes. Where it goes from
   shrinking to growing, the satellite passed closest.
2. **Turning points.** In each pass find the moment of closest approach, of least incidence and of
   zero squint. Each is where some quantity crosses zero.
3. **Crossings.** Between two turning points each angle goes only one way. So each limit is
   crossed at most once there, and the crossing can be found on its own.
4. **Pieces.** The crossings cut the pass into pieces. Inside a piece nothing changes sides, so
   one test in its middle answers for all of it. Neighbours that are both inside are joined.

Each zero and crossing is found by **bisection**: halve the stretch, keep the half that holds the
change, and repeat until it is a millionth of a second long.

```text
closest approach:   u . v = 0
least incidence:    up . (v - u (u . v)) = 0
zero squint:        L . ahead = 0
```

## Start and end

The moments when the first and the last limit is crossed. One pass can hold two opportunities,
when it is too steep in the middle. A start or an end marked **cut** crosses no limit: the search
began or stopped there with the opportunity still open.

The page shows both moments cut to the second, and "in reach" is the difference of the two as shown. It can be up
to a second off the true length.

There is no least length. Spot usually collects for 10 s (published), so the length is shown.

## The moment shown

The one with the least squint, inside the quality range if any of the opportunity is. The angles,
the side and the working are those of that moment.

## Quality range

**The range of 20 to 40 deg is published, and that it holds for every satellite is assumed.** The
specification [does not split it](viewing-geometry.md#the-same-limits-for-every-satellite) by generation.

"Good" means that incidence is inside 20 to 40 deg at some moment of the
opportunity. Outside it, ICEYE's glossary says that images "are not intended to meet the product
specifications".

## How far ahead

72 h from the start: a choice, marked as **assumed**. The search of one satellite stops earlier
when its elements reach [7 days](orbit.md#age-of-the-elements), or when its
[orbit model fails](orbit.md#when-the-model-fails). The result says how far it went and why.

It is long enough for most satellites to pass most places, and short enough for the orbits to hold. The page
offers 24, 48 and 72 h.

## The longest wait

The longest stretch of the period in which no satellite has an opportunity open. Put every
opportunity in order of start and walk along them. Remember up to when the time so far is covered. If the
next one starts later than that, there was a gap.

- It runs from the **end** of one opportunity to the **start** of the next. It is not the time between two
  starts.
- **Both ends of the period count:** from its start to the first opportunity, and from the last one to its
  end. Whoever waits, waits through those too. A wait that is cut by the end of the period is "at least"
  that long, since what comes after was not searched.
- With no opportunity at all, it is the whole period.

If the search of a satellite stopped early, an opportunity of it may be missing, and the true wait may be
shorter.

## Reasons for no opportunity

Exactly one for each satellite, the first that applies:

| | Reason | What would have to change |
|---|---|---|
| 1 | The orbit model fails at the start | Better elements |
| 2 | The elements are more than 7 days old | Newer elements |
| 3 | It never rises above the horizon | An orbit tilted more, or a target nearer the equator |
| 4 | It passes too far to the side: incidence stays above 45 deg | A path nearer to the target |
| 5 | While incidence is inside its limits, squint is beyond its own | A path farther to the side |

Reason 5 is nearly always a pass close to overhead. The target must be far enough to the side of the
path. When the path runs over it, the target is out to the side only for the moment in which it is
also straight below, and that is too steep.

## Limits of the model

- An opportunity is geometry. It does not say that a satellite is working, free or for sale.
- Times are as good as [the orbit](orbit.md#how-good-the-times-are), not as good as the bisection.
  Each opportunity shows by how much they can be off.

## Check

Gate A1 compares every opportunity with Skyfield, for the 64 satellites, six places and 72 h.
Skyfield runs the official C++ SGP4 and has its own time, frames and Earth shape. The reference
script looks at every second and shares no method with the search.

A pass that only touches a limit can turn one window into two for a difference of 0.004 deg. So the
reference is written with every limit tightened, and again with every limit loosened, by 0.01 deg of
incidence and 0.1 deg of squint. Every window here must hold the tightened one and lie inside the
loosened one.

**It passes**, with nothing exempt: 1,622 reference windows. At their starts and ends the largest
difference is 0.006 deg of incidence and 0.051 deg of squint. At the closest approaches it is 0.005 s
and 0.007 deg. The same comparison fails, as it should, when the Earth is made to turn 0.1% too fast or
left and right are swapped.

**The longest wait** is held against a count of every second, made from Skyfield's windows, for six places and
24, 48 and 72 h (gate B3). All 18 are within 1 s, and all are cut at the same ends. Leaving out the
opportunity that ends the wait makes the gate fail.

Gate A3 asks the same question of real images: all 276 fall inside an opportunity. See
[how good the times are](orbit.md#how-good-the-times-are).
