# Orbit

Where a satellite is at a given moment.

Code: `crates/engine/src/orbit.rs`. This is the one part of the physics that is not written by
hand here.

## Elements

A public orbit is not a list of positions. It is a set of *mean elements*: the size, shape and
tilt of an averaged orbit, where on it the satellite is, and one number for drag. They describe one
moment, the *epoch*. USSPACECOM measures them by radar, Space-Track publishes them, and CelesTrak
passes them on.

## SGP4

Only the recipe that made the averages can turn them back into a position. It is called SGP4. It
starts from a plain ellipse and adds the main effects of the Earth's bulge and of thin air:

```text
elements + minutes since the epoch  ->  position and velocity
```

It is about a hundred terms long. This project uses the `sgp4` crate, in the mode that copies the
reference program. That mode uses gravity constants from 1972 (WGS72). They are not the best ones
today, but the elements were made with them. Newer ones give a position up to 0.17 km off in 72 h.

## Age of the elements

The answer gets worse as time passes since the epoch, mostly because the drag of the air cannot be
known ahead. The error is nearly all along the path: the satellite takes the right road, but is
early or late. So it is told in seconds.

qhawaq uses elements for at most **7 days**. One limit for every satellite is **assumed**. The figures
below show that low satellites do much worse, and a shorter limit for them is an open question.

## How good the times are

Measured on real images. ICEYE publishes a precise orbit with each open image, so the true position
is known. Elements from before the image were carried forward to it, and the two compared. 95% of the
errors were within:

| Elements at least | Used for ages | Above 500 km | Under 500 km |
|---|---|---|---|
| 24 h old | up to 48 h | **1.2 s** (258 images) | **4.3 s** (25 images) |
| 72 h old | 48 to 96 h | **3.1 s** (287 images) | **7.9 s** (31 images) |
| 168 h old | over 96 h | **15 s** (275 images) | **39 s** (30 images) |

- The opportunity that is chosen shows the figure for its own age and height. In the list a "~" marks one
  whose figure is over 30 s or not measured. Between two measured ages it takes the
  older one.
- **The 30 s are assumed**, a choice: the list gives times to the minute, and half a minute of error is already too
  much for that. **The split at 500 km is assumed** too: it is where this project parts its measurements, to
  keep the low satellites apart.
- The figures count satellites that manoeuvred in between, since nobody can know of that ahead.
- One time in twenty was worse. The worst were 13, 13 and 51 s for the three ages.
- **Under about 390 km nothing was measured**, because no image came from there. The page says "not
  measured": the error is larger, by an unknown amount.
- The images are from November 2025 and from August and September 2026. The air changes with the Sun,
  so another month can be better or worse. Few images are from under 500 km, so those figures are rough.
- Height here is above a round Earth of 6,371 km.

## The prediction gate failed

Before any of this was measured, the design set a target: with elements 72 to 96 h old, 95% of the
images with no manoeuvre in between must be under 2 s. **It was not met: 88.4% were, 275 of 311.** The
target was not changed. The page tells you the error instead.

The calculation is not the cause. The same check made with Skyfield and the official SGP4 gives the
same 311 images and the same 88.4%. What the 36 misses have in common is **our reading, not proven**:

- **15 are from satellites under 500 km**, where drag is strong. Nearly half of the images from there
  miss.
- **12 are from 7 to 9 November 2025**, from five satellites above 500 km. All were 2 to 3 s ahead of
  the prediction, so they fell faster than expected, which denser air would do. The Kp index, a
  measure of magnetic storms, which heat and swell the upper air, supports it in part. It averaged
  3.9 between elements and image, with a peak of 6.7, against 2.9 in the ten days before.
- **3 look like a lowering of the orbit**, of 300 to 360 m: ICEYE-X61 twice and ICEYE-X72. The rule that
  finds manoeuvres looks only for a rise, and cannot see a lowering.
- **3 may be small rises** of ICEYE-X49, too small for that rule.
- **3 are from 27 and 28 November 2025.** Those satellites were 5 to 6 s behind the prediction. The
  cause is unknown. Kp had risen there too, and the error went the other way, which is a reason not to
  trust the storm explanation too far.

Kp: GFZ Helmholtz Centre for Geosciences, [kp.gfz.de](https://kp.gfz.de/), CC BY 4.0, 25 October to
2 December 2025.

**What still held:** all 276 Spot and Dwell images fell inside an opportunity that qhawaq would have
shown, on the correct side, with elements from 24 h old and again from 72 h old. An opportunity
is about a minute long, so an error of a few seconds moves its ends but does not lose it.

## When the model fails

SGP4 can break down on bad elements, or bring a very low satellite into the ground. qhawaq stops
there, keeps what it found before that moment, and says so. The `sgp4` crate does not check for the
ground, so `orbit.rs` does, at the same height as the reference program.

## When a record cannot be read

A satellite whose record in the list has a value missing, or one that is no number, is left out whole. The page
counts it as "unreadable". All the others are answered as usual.

## Limits of the model

- **A satellite can manoeuvre after its elements were published.** Then it is not where they say,
  and nothing here can know it until new elements come.
- Nothing says whether a satellite is working.

## Check

- **The calculation:** gate A1 compares it with the official C++ SGP4, through Skyfield. See
  [opportunity search](opportunity-search.md#check).
- **The prediction:** gate A2 failed and gate A3 passed, as told above. A test works the table of
  timing errors out again from the data, so this page's figures and the check cannot drift apart
  unseen.
