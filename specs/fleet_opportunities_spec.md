---
id: qhw-001
title: fleet-opportunities
note: >
  The live ICEYE fleet on a globe in the browser; click a place and get each satellite's
  next opportunity to image it, or the reason it has none, with the working shown.
status: accepted
last_updated: 2026-12-30

phases:
  - name: "Phase 1 — the live fleet and its imaging opportunities"
    reviewed: 2026-12-30
    shipped: null
    cut: null
    by: null

extends: null
supersedes: null
superseded_by: null
related: []
reference: null
---

# The live fleet and its imaging opportunities

## 1. Goal

**The observable: pick a place on the globe and see which real satellite can image it next,
when, and why the others cannot.**

The end state, with invented values:

```
 Target 60.17 N, 24.94 E                      Orbits: CelesTrak, fetched 2 h ago
 Geometry from public orbits. Not known: whether a satellite is working, busy or for sale.

 NEXT OPPORTUNITY OF EACH (UTC)        look    incidence
 > ICEYE-X44   14:07:31 - 14:08:40     right   31.2 deg   quality range
   ICEYE-X70   15:52:02 - 15:52:47     left    43.8 deg   outside quality range

 NO OPPORTUNITY IN 72 h
   ICEYE-X62   closest pass 51.3 deg incidence, limit 45      01 Jan 03:14
   ICEYE-X2    orbit data 9 days old, limit 7

 HOW ICEYE-X44 WAS WORKED OUT
   incidence at 14:08:05   31.2 deg   from satellite position, target, local vertical
   limit                   5 - 45     published: ICEYE product specification 6.0.7
   squint limit            45 deg     published: same; its definition is assumed here
```

Clicking a row moves the globe's clock to that moment and draws the line of sight.

It serves two aims: a public page that shows what a radar fleet can reach, and the owner's
own learning of orbital mechanics. The second is why §2.6 writes some parts by hand.

### 1.1 Non-goals

- Image quality, resolution, noise and image simulation.
- Scheduling, turning time, battery, storage, downlink, ground stations.
- Any claim that an image will be, or could be, bought or taken (§2.3).
- Modes other than Spot (§2.2). Terrain. Satellites under other names (OQ-6).
- A timeline to scrub, saved targets, accounts, a server, a desktop app.
- Publishing the page (§2.10).

### 1.2 How facts are marked

**Checked** means looked up in its source or measured on 2026-12-30, before any project
code existed. **Assumed** means neither. The measurements used throwaway scripts that are
not in the repository; Phase 1's gate repeats those that matter.

## 2. Design

### 2.1 Shape

- `crates/engine`: the physics, a plain Rust library. Pure functions of time; no clock, no
  network, no global state.
- `crates/wasm`: a thin binding. It converts types and contains no physics.
- `web/`: React and TypeScript. It fetches orbit data, draws and formats. It contains no
  physics: every number shown comes from an engine result (§2.8).
- `checks/`: the Python script that makes the reference values (§2.4). Not shipped.
- `docs/models/`: one page per model.

No ECS: under 100 satellites that do not affect each other are a plain vector.

### 2.2 What "can image" means

**Decision: an opportunity is a continuous stretch of time in which one satellite sees the
target within Spot's incidence and squint limits, to either side.**

| Term | Value | Origin |
|---|---|---|
| Mode | Spot | The mode aimed at a point, which is what a click is |
| Incidence, outer limits | 5 to 45 deg | Published, product specification 6.0.7, "Time Dominant" |
| Incidence, quality range | 20 to 40 deg | Published, same page, "Performant" |
| Squint | -45 to +45 deg | Published, same page |
| Look side | left and right | Measured, below |
| Limits are the same for every satellite | | **Assumed** (OQ-4) |

Sources: [imaging modes](https://sar.iceye.com/6.0.7/productspecification/imagingmodes/) and
[glossary](https://sar.iceye.com/6.0.7/productspecification/glossary/).

- **Incidence** is the angle at the target between the line to the satellite and the WGS84
  ellipsoid's vertical. The engine takes the target's height above the ellipsoid as an
  input. **The page always passes 0**, and says so in the working; only gate A3 passes
  another. Over the 728 open images the height moves incidence by at most 0.42 deg, for one
  at 7,370 m (measured); the model page says so.
- **Both ranges are shown, graded.** The glossary says that images outside the quality
  range "are not intended to meet the product specifications". So 5 to 45 decides whether
  there is an opportunity, and 20 to 40 decides its label. An opportunity is labelled
  "quality range" when any moment of it is inside 20 to 40.
- **Start and end** are the moments the first and last limit is crossed. One pass can hold
  two opportunities, when it is too steep in the middle.
- **An opportunity cut by the period searched is kept, cut there.** It carries a mark at that
  end: already open at the start, or still open at the end. The search looks at the two ends
  of the period as well as around closest approaches, since the closest approach of an open
  opportunity may already be past.
- **The moment shown** is the one with the least squint, whatever its sign, taken within the
  quality range if the opportunity has one, and the earlier of two equal ones. Incidence and
  side are those at that moment.
- **The list has one row per satellite: its next opportunity**, the one that starts first, in
  order of start. The engine returns every opportunity in the period; the page does not list
  the later ones.
- **No minimum length.** The limits apply to the centre of an image, so a short window is
  still valid. Spot typically collects for 10 s (published); the length is shown so that a
  reader can judge.
- **Look side** is left or right of the direction of motion over the ground. The pages read
  do not say that both are possible. The open images do: of 728, 367 look left and 361
  right, and 28 of the 35 satellites in them have done both (checked).
- **Squint** is the angle, in the satellite's horizontal plane and with Earth-fixed
  velocity, between the line of sight and the broadside direction. That plane is
  perpendicular to the line from the satellite to the **Earth's centre**, not to the
  ellipsoid's vertical; the choice moves a start or an end by up to 9.5 s on a steep pass
  (measured). Positive is forward, which is the opposite of ICEYE's sign. **The definition is
  assumed**: the pages read give the limit without one. Of four candidates tried against
  the 70 open images with more than 5 deg of squint, this one is the closest, with a
  median difference of 0.6 deg and a largest of 6.3 (OQ-3).

**The limits fit what the fleet does (checked).** Of 545 open images in the Spot and Dwell
families, one lies outside 5 to 45 deg, at 45.18, and the largest squint is 37.0 deg.

### 2.3 The limit of the claim

This is geometry from public orbits. Whether a satellite is working, busy, or for sale is
not public.

- One sentence, always visible above the results in every state, not in a tooltip or a
  footer: **"Geometry from public orbits. Not known: whether a satellite is working, busy
  or for sale."**
- The words are "can image" and "opportunity". Never "will image", "available", "scheduled"
  or "book".
- The page says it is independent of ICEYE.
- A satellite can manoeuvre after its elements were published. The orbit model page says so.

### 2.4 How predictions are shown to be right

Three questions, three references. None can stand in for another.

**R1 — is the calculation right?** Reference: Skyfield, a Python library that runs the
official C++ SGP4 (through the `sgp4` package) with its own time scales, frames and Earth
shape. `checks/` runs it on one frozen copy of the fleet's elements, the list of 2026-12-30
(OQ-1), for six targets over 72 h from 2026-12-30 16:00 UTC, and writes every opportunity to a file.
It is an independent implementation, not an independent orbit: it takes the same elements, so
it cannot show that the elements are good.

**R2 — is the prediction right?** Reference: ICEYE's own orbit states. The metadata of each
open image holds 50 of them, marked "precise" for 715 of the 728 images (checked). For a
set of real images, take elements published **before** the image and predict forward to it,
then compare with where the satellite really was.

**R3 — does a real image fall inside an opportunity we would have shown?** The same images
and elements, asked the page's own question for that satellite and that place.

R3 is one-sided. It can show that qhawaq misses opportunities that were used. It cannot
show that every opportunity listed was usable, which is §2.3's limit. Its images lie between
19.8 and 44.4 deg of incidence, so it says nothing about steeper ones; the model page says so.

**The data for R2 and R3.** Images from November 2025 (158, of which 147 Spot or Dwell, 35
of those squinted more than 5 deg) and from August and September 2026 (186, of which 129
Spot or Dwell). CelesTrak's current list cannot serve: it holds only today's elements. Its
[request form](https://celestrak.org/NORAD/archives/request.php) sends past ones by email,
for up to 100 satellites and 20,000 records a request. It asks for a name, an email address
and a CAPTCHA, so the owner submits it: two requests, one per period (OQ-1).

**How R2 measures.** At the image's orbit state nearest its centre time, so nothing is
interpolated. The difference is predicted minus actual position, Earth-fixed. Its component
along the actual velocity, with the Earth's rotation added back (v + w x r), divided by that
speed, is the **timing error**. The length of what remains is the error **across**.

**Which elements.** Three sets per image, each the newest that is at least 24, 72 or 168 h
older than the image, and less than 24 h older than that. Of two with the same epoch, the
last in the file. The 168 h one is the page's age limit (§2.5).

**Manoeuvres: a rule fixed on 2026-12-30, before any past elements were opened** (decision,
recorded; OQ-8). It uses elements only, never a prediction or its error:

> Turn each set's `MEAN_MOTION` n into a semi-major axis, a = (GM / n^2)^(1/3), with WGS72's
> GM, and put the satellite's sets in order of epoch, those with the same epoch counting as
> one, the last in the file. The satellite manoeuvred if there are
> three sets in a row, and three later ones in a row, such that **the lowest of the later
> three is more than 20 m above the highest of the earlier three**. The earlier three end at
> the set used or after it. The later three begin no later than the first set after the image.

- **Why only a rise.** Drag lowers an orbit and never raises it, so a rise needs no drag model
  and no judgement on how much drag is too much. A manoeuvre that lowers the orbit is not
  found, nor is a rise that drag hides: with a set every 6 h, a rise must exceed 20 m plus what
  drag takes in 1.25 days. Those images stay in the gate. So does one with fewer than three
  sets on either side.
- **Why three and three.** One set that is too low makes a bad prediction, and the good sets
  after it look like a rise. A rule that compared single sets would leave out exactly the
  misses that A2 is there to count. In made-up series, one or two bad sets in a row never set
  this rule off. Nor did scatter in 4,000 tries (normal, sigma 10 m, a set every 6 h, an orbit
  falling 10 m a day), where comparing single sets did in 72%. With no fall, the same scatter
  sets it off in about 0.6% of series. Such a false alarm leaves an image out, which the cap
  limits and A2's list shows. Three sets in a row that are all too low would still fool it, so
  A2 prints the errors of what was left out.
- **Why 20 m.** Left alone, a 20 m rise moves the timing by 1.5 s in 4 days (worked out:
  1.5 x rise / a x time), so a smaller one cannot by itself break the 2 s limit. That
  scatter and the Earth's uneven gravity do not lift three sets in a row by 20 m is
  **assumed**: no published figure in metres was found.
- **The cap: at most one third of the images left out.** The study below ran a detector of any
  change on ICEYE-X36. It flagged 23 events in 209 days, which it calls "consistent with TLE
  noise or minor adjustments". At that rate 31% of spans of 3.4 days, the typical length here,
  hold a flag, noise included. A stricter rule should leave out fewer; more than a third means
  that it is catching something else.
- **Neither number changes once the elements are open.** If the gate fails, the build stops
  and asks the owner.

**Tolerances, and where each comes from:**

| Compared | Tolerance | Reason |
|---|---|---|
| R1, incidence at a given moment | 0.01 deg | §2.6's simple frame change is within 45 m of Skyfield over 72 h (checked, all 64 satellites). 45 m at 600 km is 0.004 deg; the largest difference in a trial of A1 was 0.0073 |
| R1, squint at a given moment | 0.1 deg | The same 45 m on a steep, low pass, where the target is only about 22 km to the side. Largest in the trial: 0.055 |
| R1, moment of closest approach, and each start and end after the two limits above | 0.1 s | 45 m is about 0.006 s of motion. The rest is margin |
| R2, timing, elements 3 to 4 days old, no manoeuvre | 2 s for 95% | See below. 2 s is about 15 km along the orbit |
| R3, image centre inside the opportunity | none | With ICEYE's own orbits all 276 centres are inside, the nearest 5 s from an end (measured) |

**Why windows are compared by nesting (decision, recorded).** When a pass grazes a limit, a
0.004 deg difference can move a crossing by seconds, split one window in two, or make a
short one vanish. A tolerance in seconds then fails a correct engine: in the trial, one pass
over Quito with a closest incidence of 5.003 deg gave one window in one calculation and two in
the other. So the reference is written three times: with the limits as they are, and with
every limit **tightened** and **loosened** by the angles above. The first gives the moments to
compare. For the other two, the engine's windows must hold every tightened window and stay
inside the loosened ones. Nothing is exempt. The trial, in Python and on five sets of
targets, compared 8,175 windows with no failure. It failed as it should with the wrong
gravity constants, with "down" taken along the ellipsoid's vertical, and with the Earth's
rotation left out of the velocity.

A [2026 study](https://arxiv.org/abs/2611.29531) of ICEYE-X36's public elements gives a
95th-percentile error of 1.0 km after 1 day, 5.5 km after 3 and 32 km after 7. Those figures
come from pairs of elements with no manoeuvre flagged between them (its Table 2), so they
leave out what a manoeuvre does to a prediction, and X36 flies at about 540 km, above the
lowest satellites here. It compares elements with later elements, not with a precise orbit.
R2 does the comparison it could not.

### 2.5 Orbit data

**Decision: the browser asks CelesTrak directly, at most once every 6 hours, and keeps the
answer.** No server, no key.

- URL: `https://celestrak.org/NORAD/elements/gp.php?NAME=ICEYE&FORMAT=json`. 27 KB for 64
  satellites (checked). JSON rather than TLE, because new objects have six-digit catalogue
  numbers, which TLE cannot carry.
- **The answer carries `access-control-allow-origin: *`**, without which a page cannot read
  it. Checked by request on 2026-12-30 at 17:10 UTC: one request, for one satellite, with an
  `Origin` header, got a 200 and that header. It has not been read from a page yet. The
  build's first fetch, made once and from a page, confirms it before the cache is
  written. If the header is missing, the build stops and asks the owner.
- **Why 6 h:** CelesTrak looks for new data every 2 h, says the source updates 2 to 3 times
  a day, and asks for one download per update
  ([documentation](https://celestrak.org/NORAD/documentation/gp-data-formats.php),
  [policy](https://celestrak.org/usage-policy.php)).
- The answer and its fetch time are kept in the browser's local storage. A reload within
  6 h makes no request.
- **Any answer other than 200 is not retried** until 6 h have passed, across reloads too.
  The policy asks software to stop on one, and repeated errors get an address blocked. The
  documentation says an early repeat gets a 403. One repeat after 3 minutes got a 200, so
  the 403 has not been seen (OQ-5).
- **Fallback:** a snapshot of the list is built into the page, used when there is no
  answer and nothing stored.
- **What is shown:** always where the elements came from (just fetched, stored, or built-in
  snapshot) and when. When a fetch failed, that too. Each satellite's result carries the age
  of its own elements.

**How far ahead: 72 h from now, and never more than 7 days after a satellite's elements.**

- 72 h is long enough to be useful. From the 2026-12-30 list it held 145 opportunities for
  Quito, 214 for Helsinki and 849 for Svalbard (measured with a 20 s step, so slightly low).
- 7 days is where the study in §2.4 reaches 32 km, about 4 s of motion, for a satellite that
  does not manoeuvre. Windows are typically about a minute long, so the answer still holds;
  the times are no longer good to the second. Past it, the satellite gets a reason instead
  of an opportunity. For the lowest satellites the error is larger, perhaps longer than a
  window (estimated: 80 s at about 300 km, if drag is misjudged by 10%). R2's 168 h set
  measures it (OQ-7).
- With a stale snapshot, every satellite reaches that limit. The page then says that its
  orbit data is too old and lists nothing.
- The fleet includes satellites much lower than X36, where drag makes elements age faster.
  One limit for all is **assumed** (OQ-7), and marked so on screen.

### 2.6 By hand, or from a crate

| Part | Choice | Reason |
|---|---|---|
| Orbit model (SGP4) | crate `sgp4` 2.4, MIT, through `Constants::from_elements_afspc_compatibility_mode` | A long published recipe that must match its reference. Copying it teaches little. The plain `from_elements` uses WGS84's gravity constants where the reference uses WGS72's: up to 0.17 km apart over 72 h (measured) |
| Time scales | by hand | UTC to Julian date to sidereal angle: small, and the root of every frame error |
| Frame change, TEME to Earth-fixed | by hand | One rotation by sidereal angle (IAU 1982) |
| Earth shape, WGS84 | by hand | Latitude and longitude to a vector, and the local vertical |
| Incidence, side, squint | by hand | The heart of the project |
| Search for opportunities | by hand | Find closest approaches, then the limit crossings around each |

**Two simplifications, measured.** UT1 is taken as UTC, and polar motion is ignored. Over
72 h the result stays within 45 m of Skyfield, which corrects UT1 (checked, all 64
satellites). UT1 and UTC differ by 0.09 s now and by design never by more than 0.9 s, which
at the equator is about 420 m. Leap seconds are not needed, since everything is in UTC.

`anise` and `satkit` are not used. The first is not needed for one rotation; the second
fails to build for WebAssembly, and Skyfield already gives a reference.

The `sgp4` crate builds for `wasm32-unknown-unknown`. No crate has been run in a browser
yet; gate A6 is what shows it.

### 2.7 Reasons for no opportunity

Exactly one per satellite, the first that applies:

| # | Reason | What is shown |
|---|---|---|
| 1 | Its elements cannot be used: the orbit model returns an error | The error, and the age of the elements |
| 2 | Its elements are too old for the whole 72 h | Age, and the 7-day limit |
| 3 | It never rises above the target's horizon in the period searched | Its highest elevation, its inclination and the target's latitude |
| 4 | It passes, but always too far to the side: incidence is never 45 deg or less | The pass that came nearest: time, least incidence, and the 45 deg limit |
| 5 | It comes within 45 deg of incidence, but at no moment are both limits met. Nearly always a pass close to overhead | The pass that came nearest: time, its least squint, whatever its sign, while incidence is within 5 to 45 deg, and the 45 deg squint limit; also its least incidence, and the 5 deg limit |

- **Why one reason for a steep pass, not two.** Every steep pass crosses 5 to 45 deg on its way
  in and out, and gets no opportunity only because squint is beyond its limit then. In the
  trial of A1 this held for all 103 such passes. "Too steep" and "beyond the squint limit"
  are the same passes.
- 4 and 5 cannot both hold, and one of them does whenever 1 to 3 do not and there is no
  opportunity.
- If elements age out part way, the search stops there and the result says how far it went.
- The nearest pass is, for 4, the one with the least incidence, and for 5, the one with the
  least squint within the incidence limits. If the period is cut before a steep pass reaches
  5 deg, 5 shows the least incidence alone.
- The text of 5 says what the numbers say, that squint is beyond its limit while incidence is
  within its own. It does not say "overhead", which is untrue when the period begins late in an
  ordinary pass.
- Reason 3 is real: 12 satellites, the ones at 45 to 54 deg inclination, never rise at
  Svalbard. At the South Pole no satellite has an opportunity (checked, 72 h).

### 2.8 A result carries its working

**Decision: the verdict is computed from the values that are shown, and is not stored
beside them.**

- A limit test is one type, `Check`: the measured value, the limit, and the limit's origin.
  Whether it passed is a method on it, not a field. An opportunity and a rejection both
  carry their `Check`s, so neither can say something its numbers do not.
- A constant is one type, `Sourced`: value, unit, and origin, which is `Published` with a
  link, `Measured` with the data, or `Assumed` with the reason. There is no way to make one
  without an origin.
- Each opportunity also carries the vectors and angles it came from, at the moment shown:
  satellite position and velocity, target, line of sight, vertical, incidence, squint,
  distance, element epoch and age.
- `crates/wasm` passes this whole structure on. `web/` formats it, and computes nothing but
  formatting and local time.
- Every value on screen links to its model page. An assumed one is marked "assumed".

Model pages in Phase 1, each with its equation, limits and check: `orbit.md`,
`time-and-frames.md`, `viewing-geometry.md`, `opportunity-search.md`.

### 2.9 The globe

- **CesiumJS**, Apache-2.0, on WebGL. The `@cesium/engine` package alone: 28 MB unpacked
  against 81 MB for `cesium` (npm, checked).
- **Base map: Natural Earth II**, the low-resolution set shipped inside CesiumJS. It needs
  no account or token, and Natural Earth is in the public domain (checked:
  [offline guide](https://github.com/CesiumGS/cesium/blob/main/Documentation/OfflineGuide/README.md),
  [terms](https://www.naturalearthdata.com/about/terms-of-use/)). Coarse, and enough to
  pick a region; the target's coordinates are always shown and can be typed.
- **No terrain:** the smooth ellipsoid, which is also what the geometry assumes.
- Cesium ion is not used: no token is set, and the default imagery and geocoder are off.
- **Credit line:** "Made with Natural Earth. Orbits: USSPACECOM, from Space-Track.org, via
  CelesTrak." Space-Track allows its elements to be passed on if it is cited, and the page
  carries a snapshot of them (OQ-1). CesiumJS's own credit stays as it comes.
- Satellites are drawn at positions the engine returns for the clock's time. CesiumJS never
  propagates an orbit.

### 2.10 Hosting

Phase 1 runs locally and publishes nothing. **Decided: GitHub Pages** (decision, recorded:
owner, 2026-12-30), from this repository: static files, no account for visitors, and limits
(1 GB a site, 100 GB a month,
[checked](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits))
far above this page's needs. Publishing is a separate step after the gate, and needs a
separate yes from the owner (OQ-2).

## 3. Open questions

- **OQ-1** — Past orbit elements for R2 and R3. *(needs-input: the owner; **parts 1 and 3
  block gates**, A2 and A3 for the first)* Three parts:
  1. The owner submits two CelesTrak requests in JSON: November 2025 and August to
     September 2026, for the satellites in the open images of that period. Each starts at
     least 10 days before the period's first image: its 168 h set can be 8 days old, and the manoeuvre
     rule wants two sets before that one. Each ends at least 3 days after the last image, for
     the three sets that the rule wants there (§2.4):
     - 2025-10-24 to 2025-12-02, 15 satellites: 43800 48918 56963 58288 58302 59100 62384
       62389 62698 62707 63255 63258 64572 64574 64581.
     - 2026-07-24 to 2026-09-30, 20 satellites: 43800 46496 58288 58302 59100 62384 62389
       62698 62707 63255 63258 64572 64574 64581 64584 66751 66754 67372 68504 69893.

     48918 is ICEYE-X11. It re-entered on 2026-06-30 (CelesTrak SATCAT, checked), which is
     why the current list lacks it.
  2. ~~May the elements used, at most two per image, be committed as a fixture? CelesTrak's
     pages state no redistribution rule. The data comes from Space-Track, whose
     [documentation](https://www.space-track.org/documentation) gives "blanket approval" to
     redistribute elements with citation, while its user agreement forbids transfer without
     approval. *Proposed: commit them, with the source cited.* Otherwise they stay in the
     ignored `data/`, and only the comparison's results are committed. The built-in snapshot
     (§2.5) and R1's frozen list raise the same question.~~
     **RESOLVED 2026-12-30, by the owner: yes, with the source cited.** It covers the
     elements used, the built-in snapshot and R1's frozen list. The user agreement forbids
     transfer "without prior express approval", and the documentation page gives "express
     blanket approval" for basic data, which includes orbit mean-elements messages (OMMs),
     on condition of citation. So the two agree. Space-Track (USSPACECOM) and CelesTrak are
     cited in the README and beside each fixture (§4).
  3. The frozen list of R1 is the one fetched at setup, on 2026-12-30 at 15:36 UTC: 64
     satellites, 26,741 bytes, SHA-256
     `00ca2ae618058ad572aacf0abcc1cd0db7bbfa85995347396732f3d6dc1e3b6d`. It cannot be fetched
     again, and it is not in the repository yet, so the owner hands the file to the build,
     which commits it as the fixture. **Blocks A1, A5, A6 and A8.** No other list may stand in
     for it: A1's start time belongs to it.
- **OQ-2** — ~~Is GitHub Pages the host?~~ **RESOLVED 2026-12-30, by the owner: yes**
  (§2.10). **Still open:** may the page be published, which needs a separate yes; and does a
  scheduled job refresh the built-in snapshot, so that a first visit works while CelesTrak
  is down? *(design calls: the owner; they block publishing, not Phase 1)*
- **OQ-3** — ICEYE's definition of squint. *(needs-input: a source; does not block)* The one
  used can be off by several degrees near the 45 deg limit, which moves a window's start or
  end by seconds. Marked "assumed" on screen.
- **OQ-4** — Do older satellites have the same limits? *(needs-input; does not block)* The
  specification does not split Spot's limits by generation. Marked "assumed".
- **OQ-5** — Does CelesTrak's 403 carry the header that lets a page read it? If not, the
  page cannot tell "already downloaded" from "unreachable". *(deferred by evidence)* The
  behaviour is the same either way; only the wording changes.
- **OQ-6** — Satellites of the same make listed under a customer's name are missing. Are
  there any, and should they be added? *(deferred by evidence)*
- **OQ-7** — Should low satellites have a shorter age limit than 7 days? *(answerable by
  R2's 168 h set, down to about 390 km; does not block)* 34 of the 344 images were taken from
  under 500 km (OQ-8). The satellites now near 300 km have no images in it.
  **Evidence, 2026-12-30 (gate A2, sets 168 to 192 h old, all images with a set):** under 500 km, 30
  images, median 10.1 s, 95% within 38.5 s, largest 50.5 s. Above it, 275 images, 1.8 s, 15.4 s and 44.0
  s. By the owner's decision the limit does not change in Phase 1; it is the next change to this
  spec.
- **OQ-8** — ~~How does gate A2 treat satellites that manoeuvred, and low ones?~~ **RESOLVED
  2026-12-30, in review:** by a rule fixed in advance (§2.4). A2 counts the images with no
  manoeuvre between elements and image, leaves out at most a third, and prints the left out
  and the whole beside them. Low satellites stay in and are also printed apart. A3 keeps
  every image. What the question said:
  - The 2 s limit rests on one satellite in a period without manoeuvres (§2.4). A2 counts
    every image with a precise orbit, so a satellite that manoeuvred between its elements
    and the image counts as a miss.
  - Drag is stronger lower down. 34 of the 344 images were taken from under 500 km: 19 of
    158 in November 2025 and 15 of 186 in August and September 2026 (checked, from the orbit
    states, minus a 6371 km radius). Among the 333 with a precise orbit, which are the ones
    A2 uses, it is 32.
  - ~~The choices: A2 counts these images as it does now; or reports them apart; or detects
    manoeuvres by a rule fixed in advance.~~

## 4. Implementation phases

One phase is specified here. Work on image geometry and quality, a first simulated radar
image, operations, and real scenes is expected later, and is not designed here.

### Phase 1 — the live fleet and its imaging opportunities

*Produces the observable: yes, the whole of it.*

**Scope.** §2.1 to §2.9, and nothing from §1.1.

**One phase, built in order (decision, recorded).** It is large. It stays whole because the
engine alone shows nobody the observable, and because §2 fixes what passes between the parts,
so one plan can cover them. The order: the engine and `reference.py`, until A1, A4's first two
faults and A5 pass; then the binding and A8; then the page, A6 and A7. No page work starts
before A1 passes. A2 and A3 run as soon as the past elements arrive (OQ-1), and the phase does
not ship without them.

- `Cargo.toml`: a workspace of two crates, `debug = "line-tables-only"` in the dev profile,
  `publish = false`. Dependencies: `sgp4`, `serde`, `serde_json`, and `wasm-bindgen` for the
  binding. Anything more is argued for in the plan.
- `crates/engine/src/`: `sourced.rs` (`Sourced`, `Check`), `time.rs`, `frames.rs`,
  `earth.rs`, `orbit.rs` (elements in, position and velocity out), `geometry.rs`
  (incidence, side, squint), `search.rs` (opportunities and reasons), `limits.rs` (every
  constant of §2.2 and §2.5).
- `crates/wasm/src/lib.rs`: load elements; positions of all satellites at a time; results
  for a target, a start time and a length.
- `web/`: the orbit data cache, the globe, the target picker, the results, the working.
- `checks/reference.py`: writes R1's reference file. `checks/images.py`: writes the fixture
  for R2 and R3 from the images' metadata and the past elements in `data/`. The metadata is the
  `.json` file beside each image under `data/` in ICEYE's
  [open bucket](https://iceye-open-data-catalog.s3.us-west-2.amazonaws.com/), which holds the
  orbit states; the entries under `stac-items/` do not. Dependencies are pinned in each script.
- `docs/models/`: the four pages of §2.8.
- Fixtures: the frozen fleet list, R1's reference, and for R2 and R3 the image fields used
  (time, place, height, side, incidence, squint, the orbit state R2 uses) with ICEYE's credit
  beside them, and the elements used, those of the manoeuvre rule included. Every file of
  elements, the built-in snapshot included, has Space-Track (USSPACECOM) and CelesTrak cited
  beside it. Under 10 MB in all.

**Predictions**, written before any build. Each is recorded as held or not at close-out.

- **PR1** — Every R1 opportunity passes A1's comparison, with no exception.
- **PR2** — Against ICEYE's precise orbits, for images with no manoeuvre in between, 95% of
  timing errors are under 0.5 s with elements 1 to 2 days old, and under 2 s with elements 3
  to 4 days old.
- **PR3** — At least 95% of real Spot and Dwell images fall inside a predicted opportunity.
  Most of the misses are satellites that manoeuvred in between.
- **PR4** — A 72 h search of the whole fleet for one target takes under 1 s in the browser
  on the build machine.
- **PR5** — Native and WebAssembly results agree to 1 ms and 1e-6 deg.

**Exit gate.** All of A and M pass, and PR4's time is recorded. No automated test uses the
network.

*A — automated:*

- **A1 calculation (R1).** For the frozen list, 72 h from 2026-12-30 16:00 UTC, and six
  targets: Quito (-0.2, -78.5), Cape Town (-33.9, 18.4), Helsinki (60.17, 24.94), Longyearbyen
  (78.2, 15.6), Suva (-18.1, 178.4) and the South Pole (-90, 0). Per satellite and target:
  - every reference window with limits tightened by 0.01 deg of incidence and 0.1 deg of
    squint lies inside an engine window, and every engine window lies inside a reference
    window with limits loosened by as much, allowing 0.1 s at each end;
  - at the start and the end of every reference window, the engine's incidence is within 0.01
    deg, its squint within 0.1 deg and its side the same;
  - the closest approach of that window's pass is within 0.1 s, and its incidence within 0.01
    deg. Squint and side are not compared there: straight overhead they have no meaning.

  Nothing is exempt. The number of windows is printed.
- **A2 prediction (R2).** For each image of the two periods whose orbit is "precise", 333 of
  them, measured as §2.4 says. **With the 72 h elements, the timing error is under 2 s for 95%
  of the images with no manoeuvre by §2.4's rule.** An image with no element set of the right
  age is left out too. **At most one third of the 72 h set is left out**, for either
  cause; more fails. For each of the 24, 72 and 168 h sets, the median, the 95th percentile
  and the largest error, along and across, are printed for: the images counted, those left
  out, **all images**, and those from under 500 km. Every image left
  out is listed with its rise in metres and its timing error.
- **A3 real images (R3).** For each of the 276 Spot or Dwell images of those periods, with the
  24 h and again with the 72 h elements: at least 95% have their centre time inside a
  predicted opportunity for that satellite and place, on the correct side. **All of them count,
  manoeuvred or not**; one with no element set of the right age counts as a miss. Every miss is
  listed with its numbers, and with whether §2.4's rule found a manoeuvre. The place is the
  image's centre at its stated height.
- **A4 the checks can fail.** The same code must fail A1 with the sidereal angle growing 0.1%
  too fast from the start of the period, must fail A1 with left and right swapped, and must
  fail A3 with every image's time moved by 10 minutes. The manoeuvre rule, on a
  made-up series with a set every 6 h that falls 10 m a day, must find a lasting rise of 60 m,
  and must find nothing without it, nor with the set used, alone, 60 m too low.
- **A5 reasons and working.** A test for each reason of §2.7, with elements or a target
  built to cause it. A search that starts, and one that ends, in the middle of a known
  opportunity returns it cut and marked, the first also when its closest approach is past.
  Over all of A1's results: every opportunity's checks pass, every rejection has a failing
  check, incidence recomputed from the vectors carried equals the incidence carried, and no
  moment of the opportunity, sampled every 0.1 s within the quality range if it has one, has an
  absolute squint more than 0.1 deg below that of the moment shown.
- **A6 in a real browser**, driven by Playwright on the built page with the frozen list, a
  fixed clock and CelesTrak replaced by a stub: typing a target gives the same satellites,
  times and angles as the native engine; a click on the globe sets a target; clicking a row
  moves the clock; the sentence of §2.3 is visible with no target, with results and with no
  results; the whole credit line of §2.9 is visible, Space-Track included; and no request goes
  to any host but the page's own and the stub.
- **A7 orbit data.** With the stub: two loads within 6 h make one request; a load after 6 h
  makes one more; a 403 and a dropped connection each make no second request on reload and
  show the stored elements with their age; with nothing stored, the snapshot is used and
  named; with elements over 7 days old, no opportunity is listed and the page says why.
- **A8 native against WebAssembly.** PR5's comparison, in Node, on A1's inputs.
- **A9 size.** Tracked files total under 10 MB, with no image file from the open data.

Also: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, the TypeScript
check and the production build pass.

*M — by the owner, about 10 minutes, with live data:*

- **M1** — Open the page. Satellites are moving. Click a place you know. Read the first row
  and click it: the satellite is where the row says, on that side, and the line of sight
  reaches the target. Fails if any of these does not hold.
- **M2** — Pick one satellite with no opportunity, and read its reason. Fails if you cannot
  say, from the screen alone, what would have to change for it to have one.
- **M3** — Open the working of one opportunity and its model page. Fails if a number has no
  origin, or if you could not explain the incidence angle to someone else from that page.

**Close-out.** Seed `rules/` from the built code, one file per subsystem, with `sources`
that together cover `crates/` and `web/src/`; update the README, which says no code exists;
record each prediction's outcome and A2's figures in a dated note at the end of this spec
and on the model pages; state the commit plan in the phase's plan. Publishing is not part
of it.

## 5. Notes after acceptance

### 2026-12-30 — A3 takes the newest set up to the page's age limit

**Decided by the owner, before any prediction was run.** The past elements of OQ-1 had arrived.
Only their epochs had been read, to count which images have a set of which age. No prediction, error
or manoeuvre had been computed.

**What was found.** The archive has a hole: no set for any satellite from 2025-11-08 20:42 to
2025-11-10 10:13 UTC, and gaps of up to about 50 h for single satellites. One satellite, 64581, has no
set after 2025-11-20 in the first period. A3 as written takes a set less than 24 h older than the age
asked for, and counts an image without one as a miss. That is 49 of the 276 images at 24 h (17.8%) and
11 at 72 h (4.0%), where 5% may miss. A perfect engine would fail it.

**The new rule, for A3 only.** The set used is the newest that is at least 24 h, and in the second run
at least 72 h, older than the image, **whatever its age up to the page's limit of 168 h**. An image
with no set within 168 h is still a miss. All 276 have one: the oldest used are 85.4 h and 118.0 h. So
no image is left out, and those affected are tested with older elements, as a visitor would have
had. The 95% stays. A3 also prints how many images used a set more than 24 h older than asked for,
and how those did.

**A2 does not change.** Its 2 s belongs to sets 72 to 96 h old. 15 of its 333 images (4.5%) have
none. They count towards the cap of one third, as §2.4 says.

### 2026-12-30 — A2 failed; the phase may ship with it, on one condition

**Decided by the owner, AFTER the result was known.** The entry above was decided before. This one was
not, and is to be read that way.

**The result.** With sets 72 to 96 h old, 88.4% of the images counted are under 2 s (275 of 311), and
95% is needed. **A2 is failed, and stays failed.** 6.6% are left out, under the cap of one third.
Timing in seconds, across the path in km:

| Sets from | Images | n | Median | 95% | Largest | Across, 95% |
|---|---|---|---|---|---|---|
| 24 h | counted | 280 | 0.136 | 1.136 | 12.939 | 0.433 |
| | left out by the rule | 3 | 2.028 | 2.042 | 2.042 | 0.402 |
| | all with a set | 283 | 0.139 | 1.241 | 12.939 | 0.433 |
| | of these, under 500 km | 25 | 0.514 | 4.253 | 5.053 | 0.883 |
| **72 h** | **counted (the gate)** | 311 | 0.371 | **2.723** | 12.748 | 0.688 |
| | left out by the rule | 7 | 4.130 | 5.922 | 5.922 | 0.734 |
| | all with a set | 318 | 0.372 | 4.004 | 12.748 | 0.695 |
| | of these, under 500 km | 31 | 1.938 | 7.901 | 8.348 | 1.004 |
| 168 h | counted | 283 | 1.903 | 15.765 | 50.518 | 1.603 |
| | left out by the rule | 22 | 9.359 | 41.470 | 43.976 | 7.548 |
| | all with a set | 305 | 2.072 | 25.371 | 50.518 | 2.530 |
| | of these, under 500 km | 30 | 10.099 | 38.516 | 50.518 | 5.639 |

No set of the right age: 50, 15 and 28 of the 333 images.

**It is not the engine.** Two calculations that share no code with it, one by the build with Skyfield
and one by the owner with the official SGP4 and their own rotation and rule, give the same 311
images, 88.4% and median 0.37 s.

**The decision.** The 2 s, the 95%, the rule, its 20 m and the cap do not move. Phase 1 may ship with
A2 failed, **on one condition: the page tells the visitor how good its times are, from what A2
measured.** A page that shows seconds and hides this would claim more than is known.

**What that adds to the design:**
- A table of the 95% timing error over **all** images with a set, manoeuvred ones included, for sets
  from 24, 72 and 168 h, above and under 500 km, with the number of images. Its origin is "measured".
- Every opportunity shows its figure. The age of its set picks the next measured age that is not
  younger: up to 48 h the 24 h figure, up to 96 h the 72 h one, then the 168 h one.
- Under 390 km no image tests it (the lowest is at 392 km). There the page says "not measured, larger".
- A5 checks the choice at each boundary, A6 that every listed opportunity shows it, and a test works
  the table out again from the fixtures.

**The 36 misses: our reading, not proven.**
- 15 are from satellites under 500 km: X11, X25 and X35.
- 12 are from 7 to 9 November 2025, above 500 km, all 2.0 to 3.1 s ahead of the prediction. Denser air
  would do that. Kp, the index of magnetic storms (GFZ, CC BY 4.0), supports it in part: mean 3.9
  between set and image, peak 6.7, against 2.9 in the ten days before.
- 3 look like a lowering of 300 to 360 m: X61 twice, and X72. The rule cannot see one, as §2.4 warns.
- 3 may be rises of X49 too small for the rule (13 m or less).
- 3 are from 27 and 28 November 2025, 5.5 to 6.3 s behind the prediction. The cause is unknown. Kp had
  risen there too, with the opposite error, so the storm explanation is not to be trusted far.

### 2026-12-30 — Phase 1 as built: the predictions, and where the text was read closely

| Prediction | Outcome |
|---|---|
| PR1, every window passes A1 | **Held.** 1,622 reference windows, no failure. Largest incidence difference: 0.0056 deg at the starts and ends, 0.0071 deg at the closest approach; the limit is 0.01 for each |
| PR2, 95% under 0.5 s at 1 to 2 days, 2 s at 3 to 4 | **Missed at both ages:** 1.14 s and 2.72 s. Causes above |
| PR3, 95% of images inside an opportunity | **Held:** 276 of 276, at both ages. There were no misses to explain |
| PR4, a search under 1 s in the browser | **Held:** 130 to 536 ms over six runs at six places |
| PR5, native and WebAssembly agree to 1 ms and 1e-6 deg | **Held:** 0 s, and at most 3.6e-12 in any number |

A3's older sets: 49 of 49 images with a set over 48 h old were inside, and 11 of 11 with one over 96 h.

Five points that the text left open, as built:
- **Reason 1 has no numeric check.** The orbit model gives an error and no value. Every other reason
  carries its failing check.
- **A satellite placed below the ground counts as an orbit-model error.** The reference SGP4 program does
  this, and the crate does not.
- **An orbit-model error part way stops the search there**, as §2.7 says for sets that age out. What was
  found before is kept, and the page says where and why it stopped. Reason 1 is only for an error at the
  start.
- **The horizon at 0 deg is marked "assumed"**: no terrain, and no bending of the ray by the air.
- **The shared fixtures are in `fixtures/`**, with their sources beside them. The page's built-in
  snapshot is a separate file.

The reference of A1 had one flaw, found because it disagreed with the engine: its 1 s step missed dips
under 5 deg shorter than that. It now looks every 0.01 s near a limit. No tolerance changed.
