---
id: qhw-001
title: fleet-opportunities
note: >
  The live ICEYE fleet on a map in the browser; pick a place and get the next chances to
  image it, or the reason a satellite has none, with the working shown; then the public site.
status: accepted
last_updated: 2027-01-02

phases:
  - name: "Phase 1 — the live fleet and its imaging opportunities"
    reviewed: 2026-12-30
    shipped: 2027-01-02
    cut: null
    by: null
  - name: "Phase 2 — the engine for the live map"
    reviewed: 2026-12-31
    shipped: 2026-12-31
    cut: null
    by: null
  - name: "Phase 3 — the live map"
    reviewed: 2026-12-31
    shipped: 2027-01-02
    cut: null
    by: null
  - name: "Phase 4 — the public site"
    reviewed: null
    shipped: null
    cut: null
    by: null
  - name: "Phase 5 — how old the orbits may be"
    reviewed: 2027-01-02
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

*Note, 2026-12-30: from Phase 3, "on the map" (§2.11). The globe comes back later, as a phase of
its own (§4).*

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

*Note, 2026-12-30: Phase 3 changes one of these, the timeline to scrub (§2.11). Phase 4 changes
another, publishing (§2.12). The rest stay non-goals.*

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
  the later ones. *(Note, 2026-12-30: from Phase 3 the page lists them all, §2.11.)*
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
  or for sale."** *(Note, 2026-12-31, by the owner: from Phase 3 the app has a line in its place, in
  sight with every answer, "Details and what is not known". It opens the same content as facts. The
  whole sentence stands on the landing page and in the README, §2.11, §2.12.)*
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
answer.** No server, no key. *(Note, 2026-12-30: Phase 4 replaces this with a copy served by the site,
§2.12. Phases 2 and 3 keep it.)*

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
*(Note, 2027-01-02: from Phase 5 the visitor chooses 2, 4 or 7 days, and it is 4 at first, §2.13.)*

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
| 2 | Its elements are too old for the whole 72 h | Age, and the 7-day limit *(from Phase 5 the chosen one, §2.13)* |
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

*Note, 2026-12-31: from Phase 3 the page has no globe and no CesiumJS (§2.11). A globe may come
back after Phase 4 (§4).*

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
separate yes from the owner (OQ-2). *(Note, 2026-12-30: that step is Phase 4, §2.12.)*

### 2.11 The live map (Phases 2 and 3)

Phase 2 builds what the engine must give, Phase 3 the page. What passes between them is under
"What the engine gives the page".

**The rule for everything here: calm.** The app is a tool, not a text about one. It explains
nothing by itself; explaining is the landing page's work (§2.12). What a visitor sees first is the
map, a field to type in and three places to try.

**What the visitor gets**

1. **The map is the page.** It fills the window above a footer of one line. It has every satellite
   at its present position, with its last 7 minutes of path as a fading trail (110 s zoomed in, "How
   the map moves"), and shade where it is night. Coastlines, lakes and borders are drawn as lines
   over a faint grid of 30 deg, and listed cities are small lights at night; no picture of the Earth
   is loaded. City names are off at first (point 12).
2. **One small card floats at the top left.** It holds the search field and, under it, three
   example places, each with the time to its next chance. There is no heading and no sentence. A
   place is chosen by a click on the map, a name, or typed coordinates ("60.17, 24.94" or "60.17 N
   24.94 E"). The field finds satellites by name too, so that one can be followed without a mouse. It
   offers up to six, each city with its country, since 188 names occur more than once. **The
   examples are Helsinki (60.17, 24.94), Tenerife (28.24, -16.67) and the South Pole (-90, 0)**, for
   24 h. They are searched again when one of their chances ends, and every 10 minutes.
3. **A chosen place turns the card into a list.** Its head has the name, a small clock with the time
   there and the difference from the visitor's, as in "04:54 +1 h", and a cross that brings the
   examples back. Where the two clocks agree there is no difference to show. A long name puts the
   clock under it; no name is cut short, because a name cut off can be that of another place. Under
   the head is every chance of the period in one list, which scrolls inside the card. The card ends
   above the time controls. How a row reads is below.
4. **Time floats at the bottom:** Pause, Live, 60x, 300x and the clock, from the start. When a
   place is chosen the strip joins them, with "Next chance" and the period: 24 hours, or 48 or 72.
   The strip carries the place's day and night, a mark for each chance, the hours under it, and a
   handle with its time at the moment on the map, which can be dragged. A click on a mark plays that
   chance; a click elsewhere sets the time.
5. **A chosen chance is played.** Its satellite is followed as in point 6, without the panel. The
   radar's area moves across the ground, and **the place is lit from the chance's start to its end:
   its ring is filled, and a line runs from the satellite to it.** At other times it is an open ring
   and there is no line. The play starts 2 minutes before, at 40 times real speed, goes at 9 times
   while the chance is open, runs on for 100 s after its end, and pauses. Its row in the list shows
   how good its time is, and says "on its way", "now" or "passed".
6. **A click on a satellite follows it.** The map draws its name, its path from 15 minutes ago to 100
   minutes ahead, and its present area, and a panel gives its facts. Under the pointer any satellite
   shows its name.
7. **One line stands under the list: "Details and what is not known".** It opens a panel of facts
   (below). It does not scroll away. *(Now "Details": changed on 2027-01-01, see §5.)*
8. **Times are the visitor's own,** in the list and on the strip. The place's clock is in the
   card's head.
9. **A small live sphere sits at the bottom left,** beside the time controls. The point in the
   middle of the map is in its middle, at any latitude. On it are the shade of night, the satellites
   and the chosen place. **It is a picture and not a control** (below).
10. **It works on a phone,** from 390 px wide. The card is at the top, time at the bottom, the map
    between. There is no sphere.
11. **The footer holds five things:** the number of satellites on the left; on the right the
    position under the pointer, the switch for city names, the one between dark and light, and the
    name "Qhawaq". On a phone there is no pointer and no position. **The name opens a panel** with
    the sources and the checks.
12. **Two themes, dark first, and city names on request.** Both choices are kept in the browser, so
    that nobody makes them twice, and are set before the first picture. Night is darker than day in
    both themes. The chosen place always has its name.

On a trackpad two fingers move the map and a pinch zooms. A mouse wheel zooms, dragging moves, and
there are buttons for zooming in, zooming out and the whole world.

**The period always starts now** (decision, recorded). "Next chance in 7 min" is only true on the
visitor's own clock. So choosing a place, changing the period and the cross all set time back to
Live, wherever it had been moved to. While time is live and no chance is chosen, the page searches
again when the first chance ends, and every 10 minutes. Without a place, 60x and 300x run up to 72
h ahead and stop there; with one, to the end of the period.

**What moves time, and what it does to a chosen chance:**

| Control | Time | The chosen chance |
|---|---|---|
| Live | back to now, with a new search | let go, and so is a satellite that is followed, with its panel |
| 60x, 300x | from the moment on the map | stays chosen |
| Drag, or a click on the strip | to that moment, paused | stays chosen |
| Pause, pressed again | on: the play, if its chance has not ended; else 60x | stays chosen |
| Next chance | to a play | the first that has not ended; with one chosen, the one after it, and after the last the first |

**Times are cut off, never rounded** (decision, recorded): to the minute in the list, to the second
on the clock. So a row, the clock and the word "now" cannot contradict each other, and "in 7 min"
never promises more time than there is. Lengths of time are cut the same way; `format.ts` follows.

While time is not live nothing is searched again. A first row whose chance has ended on the
visitor's clock then says "passed", until Live brings a new search.

#### How the map moves (decision, recorded)

As in the sketch. The scale is in pixels to a degree of longitude.

- **The first view** fills the window: the scale is the larger of its width / 360 and its height /
  264, centred on 12 E and as near to 14 N as the map's edges allow. The button for the whole
  world gives that scale again. The smallest scale is width / 360, the largest 120.
- **A place by name, by coordinates or from the examples** is brought to the middle of what the card
  and the time controls leave free, at twice the smallest scale or the present one if that is
  larger. **A click on the map moves nothing.**
- **A satellite found by its name** is brought there too, once, at the present scale. This holds near
  a pole as well, where the map's edge then stands inside the window. The map does not follow it
  after that, and **a click on a satellite moves nothing**. (Added on 2027-01-01, see §5.)
- **A chance that is played** brings its place there too, at a scale of w x 111 x c / 3,300: w is the
  window's width or 1.35 times the map's height, whichever is smaller, and c the cosine of the
  latitude, at least 0.12. So about 3,300 km fit across w: 19.7 for Helsinki at 1440 x 900.
- **A press on a zoom button** makes the scale 1.6 times larger or smaller, about the window's middle.
- A move takes 1.1 s. With reduced motion the map is there at once.
- **Beyond 3 times the smallest scale** a trail is 110 s long and not 7 minutes, which would cross the
  whole window.

#### A row of the list (decision, recorded)

| Part | What it shows |
|---|---|
| Band, at the left edge | light by day, dark at night |
| Time | the start, to the minute |
| Quality | a tall bar and "good", or a short one and "lower" |
| Right end, first row | how long from now: "in 7 min"; "in a moment" under a minute; "now" if it is open |
| Right end, later rows | how long after the start of the row above: "+16 min" |

- **The gaps are for the rhythm, and they add up.** Each is the difference between two times as
  they are shown, not of the exact ones rounded: from 04:52 to 04:55 is "+3 min" at any seconds.
  Two starts in one minute give "+0 min". Only a night on which the visitor's clock changes breaks
  the sum.
- **A gap is not the longest wait.** A gap runs from start to start, between chances. The wait
  runs from end to start and counts both ends of the period. The wait is a fact in the panel.
- **The first row counts from the visitor's own clock,** also while the map shows another moment.
- **Day turns to night on a thin line of its own,** with a small sun or moon and the time. The
  line of the rows now on top stays in sight while they scroll. Without it a long night would show
  a dark band alone, which in the dark theme has 1.3 to 1 against the card (worked out).
- **A new date gets a thin line too,** "Fri 1 Jan". Times repeat after 24 h, and where the Sun
  neither rises nor sets nothing else would tell the days apart.
- **A screen reader hears each row whole:** time, quality, "by day" or "at night", and the gap
  with what it is measured from.
- **The chosen row** adds the measured error of its time, "±1.2 s", or "not measured". At its
  right end the state (point 5) stands in place of the gap.
- **The line with the date or the sun is not a row.** On such a line at the top of the list no time
  stands, since that day or night began before the period.
- When the page searches again, the list stays where the reader had scrolled it.
- With no chance at all the list says "No chance in 24 h", and nothing else.

#### The panels: facts only (decision, recorded)

*("Details" has other words, two pages behind it and nothing that unfolds; the zoom buttons stand in a
row: changed on 2027-01-01, see §5. What is said here of the other two panels holds.)*

**Three things open a panel:** the line under the list, a satellite, and the name in the footer.
All three use one place, at the right edge, half way up, between the zoom buttons and the time
controls. **One is open at a time, and nothing on the page lies over anything else.** A panel too
long for its place scrolls inside. On a phone it stands where the card was, and the card is back
when it closes. Escape closes it, and so does its cross.

**A fact is a short name and a short value.** No sentences.

The words, with invented values. What stands in brackets is there only when there is any:

| Panel, part | Facts, in this order |
|---|---|
| Details: "06:00, ICEYE-X63" | Distance: 270 km, to its left. In reach: 78 s. Angle: 26.1°. Allowed: 5° to 45°. Good: 20° to 40°. Time error: ±1.2 s, from 258 images (or "not measured"). Orbit data: 24 h old. **All values**, which opens Phase 1's working, whole |
| Details: "Next 24 hours" | Chances: 69, 42 good. Longest wait: 2 h 55 min. Satellites: 42 of 64. Orbits: public, 10 h old. [Marked ~: 12, over 30 s or not measured. Stopped early: 61] |
| Details: "Cannot" | [Too far: 15. Never side-on: 7. Never rises: 3. Old orbit: 3. Orbit unusable: 1. Unreadable: 1] |
| Details: "Not known" | Working: not public. Busy: not public. For sale: not public |
| A satellite, by its name | Height: 610 km. Reach: 50 to 530 km, each side. [Area: not drawn, over a pole (or "not drawn, orbit over 7 days old")]. With a place, Next here: 08:34, or "none in 24 h". Colours: good quality, lower quality, each with its colour |
| Qhawaq: "Checked against real images" | Inside a chance: 276 of 276. Within 2 s: 88%, target 95%: missed. Orbit data: 3 days old in that test. Images: ICEYE, CC BY 4.0, times and places used |
| Qhawaq: "Sources" | Orbits: USSPACECOM, from Space-Track.org, via CelesTrak. Fetched: 30 Dec 16:00, from CelesTrak (or "stored here", or "built in"). [Last try: error 403, next 22:00]. Map: Natural Earth. Time zones: timezone-boundary-builder, © OpenStreetMap contributors, ODbL. Place clocks ~: about an hour off near a border. Typeface: B612, OFL. ICEYE: not affiliated |

- **A number under "Cannot" and the one of "Stopped early" open** with one click: each satellite with
  the numbers of §2.7, or with the moment its search ended. A satellite's name opens Phase 1's
  working for it. "Unreadable" counts the records that the engine could not read (`unreadable`).
- **The longest wait has four special forms.** "At least 5 h" when it is cut by the end of the period
  (§2.11, "All physics in the engine"). **"None" when its length is 0,** because a chance is always
  open. "Under a minute" below one. **"2 h 55 min or less" when any search stopped early:** what
  those satellites do later is not known, and a chance of theirs can only shorten it. This form goes
  before "at least". *(Note, 2027-01-02: from Phase 5 the forms are those of §2.13.)*
- **When every satellite's elements are too old** "Details" has its age, "Orbits: public, 7.4 days old,
  limit 7", the reasons and "Not known", and neither chances nor a wait.
- **A failed fetch is a fact too,** in "Last try": "error 403", "not reached", "no list", "broken
  off" or "not made, nothing stored here", with the time of the next.
- **Without a chosen chance the first part is absent,** and the panel starts with the period.
- **The names of the reasons:** "Too far", "Never side-on", "Never rises", "Old orbit", "Orbit
  unusable". The second is §2.7's reason 5. The sketch calls it "Overhead", which §2.7 rules out,
  because it is not true of every case.
- **Distance and angle are those at the moment shown** (§2.2), as in the working.
- Closing the satellite's panel stops following it. The cross on the card closes "Details". A
  satellite or a chance chosen anew changes what is open and adds nothing.

#### The small sphere, and the globe that is not here (decision, recorded)

**There is no globe in the live map,** by the owner's decision. It gets its own later, once the
site is public (§4). The sphere holds its place until then.

- **Drawn by hand** on a plain canvas, from the map's own land. No library.
- **It shows nothing that the map does not know:** the same points for the satellites, and its
  night from the engine too, asked for the points of the sphere (`sun_elevations_at`, one for each
  pixel of the page). A table of latitudes and longitudes does not fit a round picture. So it adds
  no physics to the page.
- **It must not look like a button.** The pointer stays an arrow, nothing lights up under it, the
  keyboard passes it by, and a screen reader is not told of it. A click on it does nothing, and
  above all does not choose the place on the map behind it, as it would in the sketch.

**What happens to Phase 1's page.** It is not in the built site, and neither is `@cesium/engine`.
Once the new page stands nothing uses either, so both are deleted, with the files and settings
that served them (§4). They stay in the history, at `ebdb1f6`. A later globe need not use
CesiumJS.

#### City names

A name covers map, and most visitors need few of them. With names off, **a listed city under the
pointer shows its name, and a click there takes that city.** Only cities of a rank that is named
at the present zoom count, so more of them do as one zooms in. Without that limit, 12 pixels on
the whole map are about 3 deg, and nearly every click on land would jump to some town. Whoever has
no pointer, on a phone or with a keyboard, uses the search field.

| Scale, pixels to a degree | Named, by Natural Earth's rank |
|---|---|
| under 1.7 times the smallest | none |
| under 8 | 0 and 1 |
| from 8 | up to 2 |
| from 14 | up to 3 |
| from 30 | up to 7 |

The ranks are the sketch's. A name that would lie on another is left out. **Near** is 12 pixels for a
city and 13 for a satellite, and a satellite goes first. A city is a light from the Sun 5 deg below
the horizon, up to rank 7, and beyond 10 pixels to a degree every one.

#### What changes in the sections above

Phase 1's text stays as the record.

| Section | It said | From Phase 3 |
|---|---|---|
| 1, observable | pick a place on the globe | pick a place **on the map** |
| 1.1 | no timeline to scrub | the time strip |
| 2.2 | one row per satellite, its next opportunity | every chance of every satellite, in order of start |
| 2.3 | its sentence above the results in every state | "Details and what is not known" with every answer (below) |
| 2.5 | source, time and any failure of the orbits always shown | their age one click away, and in sight from 24 h on; the rest behind the name |
| 2.5, 2.7 | 72 h | 24 h, or 48 or 72 h by choice. A reason holds for the period shown, and says which |
| 2.8 | every value on screen links to its model page | every value in the working does, behind "All values" |
| 2.9 | the globe is the view, on Natural Earth II tiles | the map is; there is no globe |
| 2.9, A6 | the credit line is in sight | behind the name, one click away (below) |
| 5, the condition on A2 | every opportunity shows how good its time is | shown when a chance is chosen (below) |

**Words.** "Chance" on screen is the "opportunity" of §2.2, no more and no less. "Good" is its
quality range and "lower" the rest; both speak of the angle only, and the working says so.
"Image", never "photograph". The words that §2.3 rules out stay ruled out. A place with no chance
reads "not in 24 h", not "never today": the period is not the day.

#### All physics in the engine (decision, recorded)

A drawing that works out its own Sun or its own reach can disagree with the list beside it. So the
engine gives both, and the page only turns degrees into pixels and colours.

- **The Sun**, by hand, in `sun.rs`: the low-precision formula of the [US Naval
  Observatory](https://aa.usno.navy.mil/faq/sun_approx), published as good to about 1 arcminute
  (0.017 deg) within two centuries of 2000. The sidereal angle and the vertical are those the
  engine has. A trial against the IAU's own routines, at 200,000 random moments and places from
  2026 to 2035, was never more than 0.0086 deg off (measured). Against B1's own reference it was
  0.0104 at most, in 2,000 cases (measured in review).
- **Day at a place:** the Sun's centre is above -0.8333 deg, no bending added. Published: [US
  Naval Observatory](https://aa.usno.navy.mil/faq/RST_defs), 16 arcminutes for the Sun's radius
  and 34 for the air. It is a `Check`, so each chance carries the Sun's elevation and the limit.
  It is taken at the chance's start, the time that the row and the strip show, so that a row is on
  the right side of the line for sunrise. The shade on the map begins at the same limit, so that
  picture and word agree; how fast it darkens below that is a choice of drawing.
- **The area a satellite can reach**, in `reach.rs`: on each side, the outline of 5 to 45 deg of
  incidence and up to 45 deg of squint, and inside it that of 20 to 40 deg. A corner is found by
  turning a line of sight away from straight down, at a fixed squint, until it meets the ellipsoid
  at the wanted incidence. The angles are those of §2.2, from the same function. **Two neighbouring
  corners differ by at most 2.5 deg of squint along an edge of one incidence, and by at most 1.25
  deg of incidence along an edge of one squint.** Joined by straight lines on the map, the edge is
  then at most 0.02 deg of incidence and 0.03 deg of squint off (measured, 150 random satellites and
  times, both sides). With 2.5 deg on both kinds of edge the squint is up to 0.09 deg off near 87 deg
  of latitude, too close to the 0.1 that B2 does not judge. An area that holds a pole cannot be drawn
  on this map. None did in 12,000 outlines, the highest edge being at 87.2 deg (measured); if one
  does, the engine says so and the page says that it is not drawn.
- **The longest wait**, in `search.rs`: the longest stretch of the period with no chance open for
  any satellite. **The stretches before the first chance and after the last count**, because a
  visitor waits through them. One that is cut by the end of the period is marked, and reads "at
  least". With no chance the wait is the whole period. If the search of any satellite stopped
  early (§2.7), the page says so beside it. It is measured from the end of one chance to the start
  of the next, not from start to start as the list's gaps are. For Helsinki it is 2 h 37 min in
  the first 24 h of A1's period, with 72 chances (from A1's reference).
- **Where a satellite is on the map:** latitude, longitude and height above the ellipsoid come
  from the engine too. So does the distance that the panel gives, from the point under the
  satellite to the place along the ground, on a round Earth of 6,371 km: up to about 0.6% off
  (assumed; B2 checks it), and shown to 10 km.
- **Search in a worker** (decision, recorded). A 72 h search takes up to 536 ms on the build
  machine (PR4) and more on a phone. In the page's own thread it would freeze a moving map, so it
  runs in a Web Worker with its own copy of the engine.

Model pages: `sunlight.md` and `reach.md` are new; the longest wait is a section of
`opportunity-search.md`, and the distance along the ground one of `viewing-geometry.md`.

#### What the engine gives the page (decision, recorded)

**This is what passes from Phase 2 to Phase 3, and Phase 3 is planned from it, not from the
code.** If Phase 2's build has to depart from it, a dated note here says so before Phase 3 is
planned.

Everything that Phase 1's binding gives stays, by the same names: `Engine`, `names`, `positions`,
`search`, `page_constants`. New calls on `Engine`; every angle is in degrees, every moment in
seconds since 1970, UTC:

| Call | Gives |
|---|---|
| `ground_points(utc)` | `Float64Array`: latitude, longitude and height in km, three numbers for each satellite in the order of `names`; NaN where it has no position |
| `ground_track(satellite, from, step_s, count)` | `Float64Array`: the same three numbers for one satellite, at `count` moments |
| `sun_elevations(utc, latitudes, longitudes)` | `Float64Array`: for each latitude in turn, the Sun's elevation at every longitude. The table for the map's shade |
| `sun_elevations_at(utc, points)` | `Float64Array`: the Sun's elevation at each point. `points` is latitude, longitude, latitude, longitude, and so on |
| `day_and_night(latitude, longitude, from, hours)` | `DayAndNight`, as JSON text |
| `reach(satellite, utc)` | `Reach` as JSON text, or `null` where the satellite has no position. `satellite` is its place in `names` |

A latitude or a longitude out of range, or a satellite that is not in the list, is an error, as in
`search`. The shapes, in the terms of `web/src/engine.ts`, where `Edge`, `Check`, `Sourced` and
`Utc` are Phase 1's:

```ts
interface DayAndNight {
  limit: Sourced;                 // -0.8333 deg
  periods: { day: boolean; start: Edge; end: Edge }[];
                                  // in order, no gap; the first start and the last end are cut
}

type Corner = [latitude: number, longitude: number];

interface Reach {
  time: Utc;
  elements_age: Check;            // at `time`, against the 7 days
  height_km: number;
  nearest_km: number;             // from the point below the satellite to 5 deg of incidence,
                                  // straight out to the right, along the ground on `radius`
  farthest_km: number;            // the same, at 45 deg
  radius: Sourced;                // 6,371 km, assumed
  limits: {                       // what the outlines were drawn from
    allowed: [Sourced, Sourced];  // 5 and 45 deg
    good: [Sourced, Sourced];     // 20 and 40 deg
    squint: Sourced;              // 45 deg
  };
  allowed: Area;                  // 5 to 45 deg
  good: Area;                     // 20 to 40 deg
}
interface Area {
  left: Corner[] | null;          // closed: the last corner joins the first
  right: Corner[] | null;         // null when it holds a pole and cannot be drawn, and when
                                  // `elements_age` fails
}

// added to Opportunity
  daylight: Check;                // the Sun's elevation at `start`; passed means by day
  ground: {                       // at the moment shown
    latitude_deg: number; longitude_deg: number; height_km: number;  // below the satellite
    distance_km: number;          // from there to the place, along the ground
    radius: Sourced;              // 6,371 km, assumed
  };
  less_sure: boolean;             // the mark "~"

// added to FleetResult
  longest_wait: { start: Edge; end: Edge; length_s: number } | null;  // null if all_too_old

// added to PageConstants
  daylight_limit: Sourced;
  periods: Sourced[];             // 24, 48 and 72 h
  less_sure_over: Sourced;        // 30 s
  orbits_old_after: Sourced;      // 24 h
```

- **No area for old elements.** Past 7 days the search gives no chance (§2.5), so an area would
  promise what the list denies. Its outlines are then `null`, `elements_age` says why, and the
  height and the two distances stay.
- **"To each side" is worked out to the right.** To the left it differs by at most 0.4 km
  (measured), and the panel shows 10 km.
- **Longitudes of an area run on from the satellite's own,** without a jump at 180 deg, so they
  can pass it. The page shifts the whole by 360.
- **An `Edge` that is cut** lies at an end of the period. The longest wait reads "at least" when
  its `end` is cut.
- **`less_sure` is worked out from `timing`,** as `in_quality_range` is from `quality`, and is not
  stored beside it (§2.8).
- **`sun_elevations_at` and `ground_track` are there for speed and for truth.** Without the first
  the page would ask 9,000 points one by one, or read them out of a coarse table. Without the
  second a followed satellite's path, 231 points in the sketch, would work out all 64 satellites at
  each: 14,784 positions for 231.
- **The page makes the rest,** and none of it is physics: counts, the gaps of the list, the first
  row's "in 7 min", which searches stopped early (`stopped_by`), and the age of the orbits against
  its limit.
- **The map's projection is written twice,** in B2's test and in the page: across, the longitude
  in radians; up, 1.25 ln tan(45 deg + 0.4 x latitude). B6's first point catches a page that has
  another.

**Where each thing on the page comes from.** Phase 3 may not change the engine, so nothing that it
draws or says may be missing here:

| On the page | From |
|---|---|
| Satellites on the map and the sphere, and which one a click means | `ground_points` |
| The number of satellites, their names, and finding one by name | `names` |
| Their trails | `ground_points`, at earlier moments |
| The followed satellite's path | `ground_track` |
| Night on the map | `sun_elevations`, `daylight_limit` |
| Night on the sphere; the lights of cities; the Sun under a satellite, a place or a name, for its colour | `sun_elevations_at`; from what elevation the colour changes is a choice of drawing ("Colours") |
| A satellite's areas, and "not drawn" | `reach`: `allowed`, `good`, `elements_age` |
| A satellite's panel: height, reach, what green and amber mean | `reach`: `height_km`, `nearest_km`, `farthest_km`, `limits` |
| Its next chance at the place; the examples' times; the list and its order; the strip's marks; when the place is lit; "now" and "passed" | `search`: `start`, `end` |
| Good or lower | `in_quality_range` |
| A row's band, and a mark by day or night | `daylight` |
| The lines for sunrise and sunset, and the strip's day and night, in its two colours | `day_and_night` |
| "~"; the chosen row's "±1.2 s" and its number of images | `less_sure`; `timing` |
| The chosen chance: distance, side, in reach, angle, allowed, good, age | `ground.distance_km`, `shown.side`, `length_s`, `shown.incidence_deg`, `limits`, `quality`, `shown.elements_age_days` |
| A chosen chance held still, with reduced motion | `shown.time` |
| The period: chances, good ones, satellites, longest wait, stopped early | counts over `search`; `longest_wait`; `stopped_by` |
| "Cannot" | `outcome.reason` |
| "All values" | the whole answer of `search` |
| "Orbits too old" and the limit | `all_too_old`, `elements_age_max` |
| The age of the orbits | the middle one of all `elements_age_days` (below, "What stays in sight") |
| The line from the satellite to the place | both ends: `ground_points` and the place |
| "Stopped early", "Unreadable" | `stopped_by`, `searched_to`; `unreadable` |
| The choice of 24, 48 or 72 h; when the age comes into sight | `periods`, `orbits_old_after` |

**Not from the engine, and not physics:** both projections, and so the point under a pixel or under
the pointer; land, borders and cities; clocks and time zones; when the orbits were fetched
(`orbits.ts`); and the figures under "checks", which are fixed text, taken from `orbit.md`.

#### How good the times are (the condition on A2)

The condition stays: a page must not show more precision than is known. The examples and the list
give times **to the minute**. Seconds, and the length of a chance, appear only for the chosen one,
and there the measured figure stands beside them, or that there is none: in its row, and with the
number of images in the panel. **A time whose figure is over 30 s, or not measured, has "~" before
it in the list, "~04:52"**, because there a minute is already too fine. A screen reader hears
"about". The panel says what the mark means and how many have it. In the 2026-12-30 list 3 of the
64 satellites are under 390 km, where nothing was measured.

#### What stays in sight, and the credits

- **With every answer: the line "Details and what is not known"** (OQ-9), whole, under the list. *(Now
  "Details": changed on 2027-01-01, see §5.)*
  It names the gap in what the page knows, and one click gives its content: every part of §2.3's
  sentence, as facts.
- **Old orbits are said without a click.** The age of the orbits is a fact in the panel. Over 24 h
  the line itself begins with it: "Orbits 35 h old. Details and what is not known". Otherwise a
  visitor could read a list of poor times and never know. Under 2 days it is in hours.
- **The age of the orbits is the middle one of the satellites' own ages** at the visitor's now, from
  `elements_age_days`; of an even number, the older of the two in the middle (decision, recorded).
  Not the time since the fetch, because what is fetched is already some hours old. Not the oldest:
  in the list of 2026-12-30, 24 minutes after its fetch, the middle one was 10.5 h old and the oldest
  29.1 h, so one late satellite would put the warning on fresh orbits.
- **The examples do not carry the line** (decision, recorded). "Helsinki, in 7 min" names no
  satellite and offers nothing to act on. Whoever wants more clicks, and meets the line with the
  answer. When every satellite's elements are too old, the examples say "orbits too old" in place
  of a time, and the list of a chosen place says "Orbits too old: 7.4 days, limit 7".
- **The credits and "not affiliated" are behind the name "Qhawaq"**, which is always in sight. To
  a screen reader the button is called "Qhawaq: sources and checks". Checked against what the
  sources ask:

| Source | Asks for | Here |
|---|---|---|
| Orbits, Space-Track | to be cited (OQ-1); no place on the page is named | behind the name |
| Natural Earth | nothing: "Crediting the authors is unnecessary" ([terms](https://www.naturalearthdata.com/about/terms-of-use/)) | behind the name, as a courtesy |
| Open image metadata, CC BY 4.0 | credit, license and changes, in any reasonable manner | behind the name, beside the figures from it |
| Time zone borders, ODbL | a notice that the data is from it (OQ-12) | behind the name |
| B612, OFL 1.1 | its copyright and license go with the font files | a text file beside them, linked from behind the name |

§2.9 gives the credit's wording and never said that it must always be in sight; only gate A6 did.

#### Colours

Satellites are small points in cyan with a soft glow and a trail as thin as a hair. The followed
one is white with a ring, or, by day in the light theme, dark cyan with a ring. The chosen place
is pink. **Green and amber mean good and lower, and nothing else.** The card, the panels, the time
controls and the buttons are glass: the map shows through a little.

| | Dark | Light |
|---|---|---|
| Sea, land | `#142744`, `#33496a` | `#cfdfe9`, `#f3f5f1` |
| Night, laid over at 86% | `#040810` | `#142042` |
| Strip: day, night | `#52709c`, `#0a1222` | `#d6e5ee`, `#1b284e` |
| The list's band: day, night | `#8fb1e0`, `#1b2a45` | `#a9c6da`, `#1b284e` |
| Text, quiet text | `#d8e0f0`, `#8a9bbd` | `#0f172a`, `#526174` |
| Card (opacity), footer | `#0b1324` (88%), `#070e1a` | `#ffffff` (92%), `#ffffff` |
| Links and the pressed row | `#22d3ee` | `#0c6b86` |
| Satellites | `#3fe0f5` | `#0c6b86` by day, `#3fe0f5` over night |
| Good, lower | `#34d399`, `#fbbf24`; on the strip's day `#5ff0bb`, `#ffd35c` | `#087a5c`, `#a86400` by day, as in dark over night |
| Place, its line, the strip's handle and chosen mark | `#ff8abb` | `#c2246c` by day and on the strip, `#ff8abb` over night |
| An area's fill | 42% of good or lower | 50% by day, 42% over night |
| On the pressed row, text and bars | `#04202a` on `#22d3ee` | `#ffffff` on `#0c6b86` |
| Names on the map, and their halo | `#c4d0e4`, `#050b16` at 69% | `#0f172a`, `#f8fbfc` at 88% by day, as in dark over night |

**Where these differ from the sketch.** Its light theme missed B8's limits, worked out from its
colours over the worst ground they can lie on: green as text had 3.4 to 1, where 4.5 is needed;
amber 2.2 and pink at night 1.9, where 3 is needed. The values here give 4.6, 3.4 and 4.8 (worked
out the same way). Five things are changed or added for the same reason:

- **a dark outline, `#040810`, one pixel wide,** round the place and the areas' edges in both themes,
  and round the satellites in the light one. At dusk the ground passes through every shade between
  day and night, and on some of them no single colour has 3 to 1: without it a satellite has 1.2, the
  place 1.0 and an edge 1.0. **Counted is the better of colour and outline.** With it the worst are 3.5,
  3.0 and 3.2, over every shade of sea and land, with and without an area under them (worked out);
- the place is a lighter pink than the sketch's `#ff6aa9`, which would leave 2.7 on some of these
  shades;
- the radar's areas have an edge in the full colour, since the fill alone, half clear, has 1.5 to
  2.9 to 1;
- the strip's handle, and the mark of the chosen chance on it, have a thin dark outline in the dark
  theme and a white one in the light. Without it pink has 2.3 on the dark theme's day and 2.6 on the
  light one's night;
- the good part of an area has its own edge, so that good and lower do not differ by colour alone.

"Over night" starts where the Sun is 4 deg below the horizon, as in the sketch. The shade is still
light there, and a colour changed at sunset would stand on full day.

**The strip has no dusk,** unlike the sketch: its two colours meet at sunrise and sunset. A mark just
after sunset, in its night colour, would have as little as 1.3 to 1 on a ground still half day.
**"Lower" marks are drawn over "good" ones:** they are the short ones, and two chances can start within
a pixel of each other.

The switch for city names changes its picture between on and off, not only its colour.

**Text on the map that a visitor points at or has chosen is ordinary text** laid over it: the names
of the chosen place, the followed satellite, and the city or satellite under the pointer. So are
the hours of the strip and its handle's time. The names that the switch turns on are drawn.

#### Drawing and data

- **A plain canvas and no map library** (decision, recorded). A throwaway sketch drew a whole
  frame, with 64 satellites, their glow and trails, in 2.6 and 4.0 ms in two runs on the build
  machine, each the average of 20 frames. A library would bring tiles, a style language and more
  weight, and this map needs none of them.
- **Miller's projection.** It shows both poles, fills a wide window, and stretches the north less
  than Mercator. Areas are not true: Greenland looks too large. The model page `reach.md` says
  that an area looks larger near the poles than it is.
- **Map data: Natural Earth**, in the public domain. Coastlines, lakes and borders are its 1:50m
  set; the places are its 1:10m list, version 5.1.2, all 7,342 of them. Coordinates are rounded to
  0.01 deg, about 1 km. As prepared for the sketch: land 568 KB, lakes 104, borders 179, places
  302, in all 1.15 MB, or 379 KB compressed (measured). Of a place, its name, plain spelling,
  country, position and rank are kept.
- **The place's time: `@photostructure/tz-lookup` 11.8.0**, 73 KB, CC0. It trades accuracy for
  size, and it matters. Compared with the exact borders of `geo-tz` 8.1.10, on two dates of 2027,
  its clock is wrong for **97 of the 7,342 places (1.3%)**, Pago Pago, Dili and Jayapura among
  them, for 2.8% of random points on land and 24% at sea (measured). So:
  - the script that prepares the map stores the right zone for those places, found with `geo-tz`
    8.1.10. **It is 75 MB, and is never tracked, shipped or named in `package.json`:** the script
    installs that version into a temporary folder and deletes it at its end. Only the 97 zones stay,
    in the prepared file, so a build and a test never need it;
  - for any other point the place's clock has the same "~" before it, and the panel behind the
    name says that near a border it can be an hour or more off.
- **Typeface: B612**, regular and bold, Latin, from `@fontsource/b612` 6.0.0: 34 KB, served by the
  page itself. It was drawn for aircraft screens: figures stay apart at small sizes.
- **The build works from any sub-folder of a site.** Every address is relative.

**Left out:** cloud cover, any radar image or its resolution, satellites under other names (OQ-6),
and ordering an image. Publishing is Phase 4.

### 2.12 The public site (Phase 4)

**Two pages from one build.** A landing page at the site's root, and the app in `app/` beside it.
**The app explains nothing, so the landing page does.** First what it is, in a sentence or two, a
picture of the map, and the way into the app. Then five short parts, in this order:

1. **What the page answers:** when can a satellite image this place next, which one, and why can
   another not.
2. **What "can image" means:** the satellite passes at an angle its radar can use. Not that an
   image will be taken, or can be bought. Good and lower quality, by the angle alone.
3. **Why a radar looks to the side.** It sorts echoes by how long they take. Straight down, two
   points as far to the left as to the right answer at the same moment, and it cannot tell them
   apart
   ([source](https://doc.esri.com/en/arcgis-pro/latest/help/analysis/image-analyst/introduction-to-synthetic-aperture-radar.html)).
   So a satellite right overhead cannot image the place below it, and one far to the side is too
   low in the sky. This is the part that visitors do not expect, and two of the reasons under
   "Cannot" rest on it. It also says why day or night does not matter to a radar, though the app
   shows it.
4. **How it was checked:** against another calculation, and against real images. The failed gate
   stands as large as the passed one, with ICEYE's credit for the images' data.
5. **What is not known:** §2.3's sentence, whole; how good the times are, and that they get worse
   as orbits age; that the limits come from a public document and some of their use is assumed.

Then a link to the code, the credits, and "independent project, not affiliated with ICEYE" in
plain sight. The five parts have **at most 400 words** in all. The picture is a still of the real
app in the dark theme, made by a script and dated (OQ-14). In the app, the panel behind the name
leads here.

**One workflow, `site.yml`, builds, tests and publishes** (decision, recorded). It is also this
repository's first automatic test run.

- On a pull request: build and test. Nothing is published.
- On a push to `main`: build and test, then publish if both pass.
- On a schedule: fetch the orbits, then the same.
- **The step that publishes runs only if the repository variable `PUBLISH` is `yes`.** The owner
  sets it, and turns Pages on, after CM1. Until then the workflow can be merged, publishes
  nothing, and its schedule does nothing, so CelesTrak is not asked for a site that does not
  exist. Pages is off today (checked, 2026-12-30).

**Orbits: the workflow fetches them, every 6 hours, and the site serves that copy** (decision,
recorded). A visitor never calls CelesTrak.

- **Why 6 h:** the reasons of §2.5. CelesTrak looks for new data every 2 h, and the source updates
  2 to 3 times a day, so 4 fetches a day miss little and are far fewer than its checks. One
  request serves every visitor.
- At 23 minutes past the hour. GitHub warns that scheduled runs can be late or dropped, most of
  all at the start of an hour
  ([checked](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#schedule)).
- **Only the schedule fetches**, and a run started by hand, if the live copy is over 6 h old or
  there is none. A push, a pull request and a repeated run take the copy that the site serves now,
  or the built-in snapshot if there is none. So many pushes in a day ask CelesTrak nothing.
- **One request, never repeated.** Any answer but a 200 with a readable list ends the run as
  failed. Nothing is published, so the site keeps the copy it had.
- The copy is one file, `orbits.json`: the list as it came, its fetch time and its source, with
  Space-Track and CelesTrak cited in it.
- **The page's own request to CelesTrak (§2.5) is removed,** with its storage in the browser. The
  page reads the copy beside it, else the snapshot. For a local run the same script fetches when
  it is called by hand, and refuses within 6 h of its last attempt.

**What the page says about age.** The age is a fact in "Details", and the fetch time is behind the
name (§2.11). Over **24 h**, four fetches missed, the line under the list begins with the age.
*(Note, 2026-12-31: from Phase 3's review the age is that of the elements and not of the fetch, §2.11.
A list is about 10 h old when it is fetched, so the line shows after about 14 h, two fetches missed.
C6's cases come out as written.)*
Each chance's own figure grows with the age of its elements in any case. Past 7 days the satellite
has no chances, and when all are past it the page lists nothing and says why (§2.5).
*(Note, 2027-01-02: from Phase 5 this comes at the limit that the visitor chose, 4 days at first. The
page then offers the next one that helps, §2.13. The age is then said where the list would be, and the line
under it is only "Details".)*

GitHub turns a schedule off after 60 days without activity in a public repository (checked, same
page). That line is what shows it; the owner turns it on again.

### 2.13 How old the orbits may be (Phase 5)

**Decision: a visitor chooses how old orbit data may be: 4 days at first, 7 or 2 by choice**
(owner, 2027-01-02, OQ-7). It takes the place of the one limit of 7 days. "Old" is the age at the
moment of the chance, not the days ahead. So one search can hold chances of a satellite up to an hour,
and none after it.

**What was measured for each choice.** 95% of the times were within (§5, 2026-12-30):

| Choice | Above 500 km | Under 500 km |
|---|---|---|
| 2 days | 1.2 s | 4.3 s |
| **4 days**, at first | 3.1 s | 7.9 s |
| 7 days | 15 s | 39 s |

- **Why these three.** They are the ages up to which each of the three measured figures is used (48, 96
  and 168 h, `limits.rs:TIMING`). With any other choice the worst figure in the list would be that of the
  next older group.
- **Why 4 at first.** The step from 4 to 7 days makes the error five times larger, that from 2 to 4 less
  than three. With 2 days a fresh list does not last 48 h (below). With 4, a list 10 h old lasts 72 h for
  62 of 64 satellites.
- **What the page shows of this: nothing new.** Each chosen chance has its own error beside it, and that
  follows its age. Six numbers beside the switch would be a table to read. The table stands on the model
  page, where "Used up to" leads. What changes unasked: with 2 or 4 days no measured figure in the list
  is over 7.9 s, so "~" then marks only what was not measured.

**The switch** stands in "Details", right under "Orbits": **"Age limit: 2 4 7 days"**, three buttons
that look and work like those of the period.

- **Why not "Use up to":** it is one word more, and B7 has room for six and not for seven (Phase 5).
- **It follows:** the list, the strip, "Details" and both pages behind it, a satellite's area and its
  "Next here", and the three examples.
- **It asks the same question again:** the same place, period and start. The moment on the map and a
  chosen chance stay, so that what changes is what the limit changes. The chosen one is found again by its satellite and its **start**: the limit can move its end, by which
  `search` in `live.ts` finds it today. A chosen chance that is no longer in
  the list is let go, and time goes back to Live, as when the period changes.
- **The browser remembers it,** as it does the theme. A stored value that is none of the three counts as
  none. Where nothing can be stored it holds until the page is closed.

**What was not searched must not look like an hour without a chance.** In the list of 2026-12-30,
24 minutes after its fetch, and with 2 days, every satellite stops early in a search of 48 or 72 h: the
first after 18.9 h, the last after 39.9, on average after 36.6 (worked out from the epochs). As the page
is now, it would say "34 h 46 min or less" for the longest wait at Helsinki, and nearly all of that is time in
which nobody looked. So two moments get a name, and the engine gives both:

- **complete until:** the first moment at which a search that had begun stops early. Until then every
  one of them was looked at;
- **searched until:** the last such moment, when no search reaches the end of the period. After it there is
  nothing.

| Where | Between the two | After the second |
|---|---|---|
| List | a thin line at its place among the rows: "Fewer satellites from 11:53" | the last line: "Not searched from 08:54", after the line of its date if that day is new |
| Strip | day and night as ever, with hatching along the top edge, above the marks | no day, no night: hatching over the whole height, and "not searched" where there is room |
| "Chances" | "107+, 65 good": there may be more | the same |
| "Longest wait" | worked out up to "complete until", and no farther: "at least 2 h 36 min" | never counted |
| A satellite's "Next here" | its next chance, by the visitor's clock as now. If none is to come: "none until Fri 09:12", the moment where its own search stopped. Once that has passed, or if it was left out from the start: "not searched" | the same |
| No chance at all | see below | the same |

- **Both lines of the list begin with a small piece of the hatching,** so that the list explains the strip.
- **Where no chance was found at all,** though some search began, there is no list. The card then has one sentence and under it the same two
  thin lines. A moment 24 h or more after the start of the search has its day, here, in the wait and in "Next here", as
  `facts.ts:moment` has it: "Fewer satellites from Fri 08:54". With nobody missing at any time all
  is as now.

  | Who was not looked at | The card | An example | "Chances" |
  |---|---|---|---|
  | some from a later moment on | "No chance in 18 h", the time until "complete until" | "not in 18 h" | "none found" |
  | some from the start | "None found in 24 h", the same time, which is the whole period if no other stops | "none found in 24 h" | "none found" |

  The time is cut to whole hours, under an hour to minutes ("None found in 6 min"), and under a minute it is left out:
  "None found", "none found".
- **The engine's wait ends where the first search stops.** After that each gap is at most as long as it looks, and
  after "searched until" nothing is known. One number for all three would be wrong or say nothing.
- **"Stopped early: 61" leaves the first page.** The list says from when on satellites are missing, and that is what
  a visitor can use. The number and every satellite's moment stay in "Why not".
- **A satellite that is left out from the start** was not searched in any hour: its orbit is too old, it cannot be
  used, or its record cannot be read. The list then begins with "Fewer satellites", with no time, the strip has its
  hatching from the left edge, and "Chances" has its "+".

**What "Longest wait" says,** in each case (owner, 2027-01-02, for the second row):

| The searches | The words | Why it is true |
|---|---|---|
| All go to the end of the period | as now: "2 h 36 min", "under a minute", "none", and "at least 24 h" when the end of the period cuts it | every satellite was looked at all the time |
| Some stop early, none is left out from the start | **"at least 2 h 36 min"** | every satellite was looked at in that gap, so it is a real wait. Later ones can be longer. The moment stands in the list |
| The same, and the longest gap is under a minute | "until 11:53: under a minute", or "until 11:53: none" | "at least" would say nothing here, and "none" alone would be false: a wait can come later |
| Some are left out from the start, all others go to the end | "2 h 37 min or less"; "under a minute" and "none" as they are | a chance of one that was left out can only shorten it. The period is that of the heading, "Next 24 hours" |
| Some are left out from the start, and others stop early | **"until 11:53: 2 h 37 min or less"**; "until 11:53: none" | both: shorter is possible before that moment, and longer after it. "Until 11:53: under a minute" as in the third row |
| No search began | no such fact | nobody looked |

- **The moment comes first where it is needed.** "2 h 36 min, until 11:53" can be read as a wait that lasts until
  11:53. "Until 11:53: ..." cannot, and has the same number of words. With a day, "until Sat 11:53: ...".
- **After "or less" stands the next whole minute, not the last.** Times are cut off everywhere else (§2.11). But a wait
  of 2 h 36 min 41 s is not "2 h 36 min or less". A wait of whole minutes stays as it is. With "at least" cutting off
  is right.
- **Close to the limit the wait says little.** In B7's longest state 3 satellites are left out and the first search
  stops after 6 minutes: "until 21:42: 7 min or less". The list goes on with fewer satellites.
- **In "Why not",** satellites that stopped early stand in order of time, and where the period is longer than
  24 h the day has a line of its own, "Fri". A weekday in each entry would be a third word, and B7 allows two.

**A chance that the limit cuts in two** is listed, and ends at the limit. It carries the mark "cut"
there, as at the end of the period (§2.2). Its moment shown is the best one *before* the limit, so its
angle and its quality can differ from those with 7 days. "In reach" then says "24+ s", also for one cut by
the start or the end of the period.

**When every orbit is too old for the choice,** most often data between 4 and 7 days old with the 4 of the
start:

- The card says why, in the words it has now, and gives the way out under it: **"Orbits too old: 5.0 days,
  limit 4"**, and a button, **"Use up to 7 days"**. **The line at the bottom is then only "Details"** (owner,
  2027-01-02): the age stands above it already. With any other answer it begins with the age over 24 h, as now. One click, and the list is there. It is the same as
  pressing 7 in "Details", so it is remembered too.
- The button names the smallest choice under which at least one satellite can be searched: 4 for data 3 days
  old with a choice of 2. Where none helps, over 7 days, there is no button.
- "Details" has the age and the switch. ", limit 4" goes there, because the switch stands right under it.
- The whole strip is hatched, "not searched". The examples say "orbits too old", as now.
- **It is this state when no search began and at least one orbit is too old.** One satellite whose orbit cannot be
  used, or whose record cannot be read, does not change it. If no orbit at all can be used, the card says "No usable
  orbits", with no button, an example "none found", and the line at the bottom is as with any answer.
- It is not done unasked. A list whose times are 15 or 39 s off is another list than the one that the
  visitor was shown before, and nobody would know.

**What "assumed" means now.** The limit is the visitor's, and the 4 at first is this project's choice. **The
number keeps the word "assumed" wherever it has it today,** on both pages behind "Details". The word says
that no source and no measurement sets this number, and that holds whoever picks it. That one limit does for
every satellite stays assumed too. What is measured is the error at that age, and it has its own line. The
switch has no such word, like the buttons of the period, whose 24, 48 and 72 h are assumed in the same way.
The model page `orbit.md` says who chooses what.

**In the engine the limit becomes an argument.** It is a `Sourced` and not a number, so nobody can search
with a limit that has no origin.

- `limits.rs`: `ELEMENTS_AGE_MAX` gives way to the three choices and to which one is first, each assumed,
  with the reason above. `PageConstants` gives both in the place of `elements_age_max`.
- `search.rs`: `search_fleet`, `search_satellite` and `search` take it, for the age at the start and for the
  moment where a search stops. `orbit.rs:age_check` takes it, and so does `reach.rs:of_satellite`, through
  which the area on the map follows.
- `FleetResult` gains `complete_until` and `searched_until`. Where no search stops early both are the end of the
  period; where none began both are `null`, and so is `longest_wait`. `all_too_old` keeps its meaning. And **`longest_wait` is worked out up to
  `complete_until`.** Where no search stops early nothing changes. **Where
  one does, this is the one answer of the engine that changes with 7 days too,** and on purpose. (So it does where
  no search began, though not every orbit is too old: the whole period before, `null` now.)
- The binding: `search` and `reach` get the days as one more number. One that is not among the choices is an
  error, like a latitude of 91.
- On the page `List.tsx` and `Details.tsx` read the limit from the constants today. They read the chosen one.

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
  **2026-12-30:** the owner wants a public demo. Phase 4 plans it: a scheduled job whose copy the site
  serves (§2.12), and the separate yes as gate CM1. The yes itself is still open.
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
- **OQ-7** — ~~Should low satellites have a shorter age limit than 7 days?~~ **RESOLVED 2027-01-02, by the
  owner: the visitor chooses, for all satellites alike.** 4 days at first, 7 or 2 by choice, counted to
  the moment of the chance (§2.13). It is built as Phase 5, **before** Phase 4: the public site starts
  when Phase 5 is merged. What the question said: *(answerable by
  R2's 168 h set, down to about 390 km; does not block)* 34 of the 344 images were taken from
  under 500 km (OQ-8). The satellites now near 300 km have no images in it.
  **Evidence, 2026-12-30 (gate A2, sets 168 to 192 h old, all images with a set):** under 500 km, 30
  images, median 10.1 s, 95% within 38.5 s, largest 50.5 s. Above it, 275 images, 1.8 s, 15.4 s and 44.0
  s. By the owner's decision the limit does not change in Phase 1; it is the next change to this
  spec.
  **2026-12-30:** Phase 2 leaves the limit alone, because its gate B4 needs the search unchanged; a low
  satellite's chances are marked as less sure from Phase 3 on (§2.11).
  **2026-12-31, by the owner:** so it is not the next change to this spec after all. It is settled after
  Phase 3 and before anything is published, and it blocks Phase 4.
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
- **OQ-9** — ~~Does the sentence of §2.3 stay in sight in every state?~~ **RESOLVED 2026-12-31, by
  the owner:** as one quiet line in the card, whenever an answer is in sight (§2.3's note, §2.11).
  Whether the examples need it was left to this spec: they do not, for the reason in §2.11.
  **Later on 2026-12-31, by the owner:** the line is now "Details and what is not known", and what
  it said is one click behind it. It stays in sight with every answer.
- **OQ-10** — ~~How does Phase 1 ship?~~ **RESOLVED 2026-12-31, by the owner:** M1 to M3 are asked
  again on Phase 3's page, as BM4, with "the first row" read as the first chance. When that
  passes, Phase 1 gets its `shipped` date with Phase 3. Phase 2 does not wait for that: it gets
  its own when its gate passes.
- **OQ-11** — ~~Do the speed buttons come before a place is chosen, and is there a box "only good
  quality"?~~ **RESOLVED 2026-12-31, by the owner:** Live, 60x and 300x are there from the start,
  because watching the satellites move is part of the first view; the strip comes with a place.
  There is no such box.
- **OQ-12** — ~~What do the time zone borders ask for?~~ **RESOLVED 2026-12-31, by the owner:
  follow the ODbL.** The package says CC0, but its borders are made from
  [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder), whose data
  is under the ODbL (checked, both READMEs) and draws on OpenStreetMap. The stricter one holds:
  "Time zones: timezone-boundary-builder, © OpenStreetMap contributors, ODbL" stands behind the
  name and in the README. No lawyer has checked whether that is all it asks.
- **OQ-13** — Does CelesTrak answer a GitHub runner? *(needs-input: the first fetch from one;
  blocks publishing, not the build)* Runners share addresses with other people's jobs, and
  CelesTrak refuses addresses that ask too often. **Decided 2026-12-31, by the owner:** one fetch
  run by hand after the merge and before CM1. If it is refused, the build stops and asks the
  owner; nothing is tried again. The answer itself is still open.
- **OQ-14** — ~~A still picture of the map on the landing page, or the live one?~~ **RESOLVED
  2026-12-31, by the owner: a still.**
- **OQ-15** — ~~Is Phase 2 cut in two?~~ **RESOLVED 2026-12-31, by the owner: yes, after B5.** The
  engine is Phase 2 and the page Phase 3, and the public site moves to Phase 4. As one phase it
  was more than one plan could hold well.
- **OQ-16** — ~~Is Phase 3 built in one go or cut in two?~~ **RESOLVED 2026-12-31, by the owner: one
  phase and one plan, with one stop after step 2 of its order.** The owner looks at the page there,
  before the panels are built. Until step 3 the line under the list may open nothing. Nothing is
  pushed at the stop, and no gate moves. What the question said:
  - It is at the upper edge of one plan. The natural seam is after step 2 of its order: map, card, list
    and strip, seen by the owner before the panels are built. The first half would still need a small
    "Details" with "Not known", because §2.3 wants it with every answer. A third way is one phase
    that stops after step 2 to be looked at.

## 4. Implementation phases

*Note, 2026-12-30: four are specified now. They are strictly sequential.*

*Note, 2027-01-02: five now. **The order is 1, 2, 3, 5, 4.** Phase 5 was added after Phase 4 had its number,
and no number is given twice. Phase 4, the public site, starts when Phase 5 is merged.*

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

### Phase 2 — the engine for the live map

*Produces the observable: no. Nobody sees anything new at its end.* **Why it is worth doing
alone:** every picture and number of Phase 3 rests on it, and each part has an outside reference
or a second calculation to hold it to. A page built first would be judged by how it looks, and a
wrong Sun or area looks like a right one. With this done, Phase 3 is planned on a fixed ground.

**Scope.** Of §2.11: "All physics in the engine" and "What the engine gives the page". **Phase 1's
page stays as it is, and works.** Nothing in it uses the new calls yet.

**Built in order.** First B4's record of the engine as it is, before any change. Then `sun.rs` and
B1; the points on the ground, `reach.rs` and B2; the longest wait and B3; B4, B5 and B13; then the
binding, A8 and B12.

- `crates/engine/src/`: `sun.rs` (the Sun's direction, its elevation at a place, the periods of day
  and night); `reach.rs` (outlines, height, nearest and farthest reach to the side), from one state
  and not from a satellite, so that a test can hand it a made-up one; `lib.rs` (both, in its reading
  order); `earth.rs` (a point back to latitude, longitude and height, and a distance along the
  ground); `limits.rs` (the daylight limit, published; the periods of 24, 48 and 72 h, the 24 h
  after which the age is in sight and the 30 s of the mark "~", assumed); `search.rs` (`Opportunity`
  and `FleetResult` gain what is listed above; nothing else in them changes).
- `crates/engine/tests/`: one test file for each of B1 to B4 and B13, with B5's faults beside them.
- `crates/engine/examples/live.rs`: the native answers of the new calls, as JSON. A8 needs them now
  and B6 in Phase 3, which may not add them. `results.rs` keeps its form, because A6 reads it.
- `crates/wasm/src/lib.rs`: the six new calls. `crates/wasm/tests/native_vs_wasm.mjs`: the same
  comparison for them. `crates/wasm/tests/speed.mjs`: B12.
- `web/src/engine.ts`: the new shapes and calls, and no other file of the page.
- **References, each a small file in `fixtures/`, committed, with a row in its README.** The tests
  read these and nothing else: **no test needs Python, DE421 or the network.**

  | File | Written by | For |
  |---|---|---|
  | `sun-reference.json` | `checks/sun.py`, Skyfield and JPL's DE421 | B1 |
  | `ground-reference.json` | `checks/ground.py`, Skyfield and GeographicLib | B2's distances, B13's points |
  | `phase1-record.json` | `checks/record.py`, from the output of `results.rs` at `ebdb1f6` | B4 |

  DE421 is 17 MB. `checks/sun.py` fetches it once into `data/`, which git ignores, and looks for it
  there first. Under 1 MB for the three files. Versions are pinned in each script, as in Phase 1.
- `docs/models/`: the pages and sections named in §2.11.
- No new dependency.

**Predictions**, written before any build.

- **PR6** — The Sun's elevation is within 0.01 deg of the reference everywhere B1 looks.
- **PR7** — The area and the search disagree at no moment that B2 judges.
- **PR8** — The longest wait is within 1 s of the second calculation in all 18 cases, and none
  needs the tightened or loosened windows.
- **PR17** — B12's heaviest frame takes 2 to 3.5 ms. *This one can miss:* it is put together from a
  stand-in in JavaScript and from PR4, not from the engine.

**Exit gate.** B1 to B5, B12 and B13 pass. (B6 to B11 are Phase 3's.) **Phase 1's automated gates
end as they did:** A2 failed, all others passed, and among them A6 and A7 on Phase 1's page,
unchanged, and A8 with the new calls in it, at its own tolerances. The numbers of B1 to B5 were
fixed on 2026-12-30, and that of B2's distance on 2026-12-31, before any code and any review. The
review of 2026-12-31 added B12, B13 and B2's third set and made B2 stricter (§5), also before any
code. No automated test uses the network. A failed gate stops the build and goes to the owner; no
number moves.

- **B1 the Sun.** Against Skyfield with DE421, apparent position, no bending: 2,000 random moments
  from 2026 to 2035, each at a random place, **elevation within 0.02 deg**. And for A1's six
  targets, 72 h from each equinox and solstice of 2027 (20 March 20:25, 21 June 14:11, 23 September
  06:02 and 22 December 02:42 UTC): every reference day with the limit raised by 0.02 deg lies
  inside an engine day, and every engine day inside one with it lowered by as much. *A failure
  means* that the Sun's place, the sidereal angle or the vertical is wrong, and no "by day" can be
  trusted.
- **B2 the area agrees with the search.** **The place is inside the left outline exactly when the
  search has a chance open to the left, and inside the right one exactly when it has one to the
  right.** The outline is joined by straight lines on Miller's map, as the page draws it. For the
  inner outlines the search has no answer of its own, since its label is for a whole chance: there
  the place is inside exactly when `geometry.rs:view` gives that side, 20 to 40 deg of incidence and
  at most 45 deg of squint at that moment. Three sets:
  1. for each of A1's windows, 20 moments from 60 s before its start to 60 s after its end;
  2. 20,000 random cases of a satellite, a time in A1's period and a place within 10 deg of the
     point below it. Only about one in ten of these is inside;
  3. **the edges.** For each outline, outer and inner, for each of its three limits (the lower
     incidence, the upper one, and squint), and just inside and just outside: **at least 400 cases**
     within 0.5 deg of incidence, or 1 deg of squint, of that limit, with the other limits met. Of
     each 400, **at least 100 above 70 deg of latitude**, north or south, and **at least 40 whose
     outline crosses 180 deg**. How the places are found is free; what a case counts as is decided by
     `view`, never by the outline.

  A case is not judged when incidence is within 0.05 deg of a limit or squint within 0.1 deg of its
  own, about 1 km on the ground. **At most 1% may go unjudged in the first set, and at most 1% in
  the second**; in the third every case is a judged one. The number judged, inside and near each edge
  is printed. **And the distance that the panel gives** is within 1% of the ellipsoid's own for 200
  random pairs of places up to 3,000 km apart, by GeographicLib, which is not shipped. *A failure
  means* that the picture and the list tell a visitor different things.
- **B3 the longest wait.** For A1's six targets and 24, 48 and 72 h, against a count of every
  second made from A1's reference windows, which are Skyfield's: **not longer than with the
  tightened windows, not shorter than with the loosened ones, within 1 s**. Both cuts are compared
  too. The South Pole must give the whole period. This is the number in the panel; the gaps in the
  list are another one, made by the page, and B6's point 3 tests them. *A failure means* that
  chances are joined or cut wrongly, and the number on screen is false.
- **B4 the same chances as Phase 1.** Before any change, the engine of `ebdb1f6` writes, for A1's
  inputs, each chance (start, end, moment shown, incidence, squint, side) and each reason, with its
  numbers. The new engine gives the same number, order and reasons, **within 1 ms and 1e-6 deg**. A1
  to A5 and A8 are run again, and end as they did: A2 failed, the others passed. *A failure means*
  that this phase changed the search, which it must not.
- **B5 the checks can fail.** B1 must fail with the Sun 0.1 deg too far along its path; B2 with
  left and right swapped, and with the outer limit at 44 deg; B3 with the chance at the end of the
  longest wait left out; B13 with the latitude measured from the Earth's centre, 0.18 deg off at
  most.
- **B12 speed of the new calls.** In the WebAssembly as the page gets it, in Node on the build
  machine, with nothing else running. 600 rounds after 60 to warm up. Each call is timed as Phase 3
  will use it, with reading its JSON counted, and its median and 95% are printed:

  | Call | As the page uses it | How often |
  |---|---|---|
  | `ground_points` | 64 satellites | every frame; 12 more when the trails are made anew |
  | `reach` | one satellite | every frame |
  | `sun_elevations` | 176 x 240, the map's shade | once a minute of the map's time |
  | `sun_elevations_at` | 7,342 cities, 64 satellites, one place | with the shade |
  | `sun_elevations_at` | 9,000 points of the sphere | 5 times a second |
  | `ground_track` | 231 moments | every 10 minutes of the map's time |

  **All of them together, 13 times `ground_points` and once each of the others, take under 4 ms in
  95% of rounds.** No frame asks the engine for more. B9 allows 10 ms with drawing, and the
  sketch drew in 4.0 ms in its slower run, so 6 ms leave half as much again. At phone size B9 allows
  33 ms with the processor slowed 4 times, which is 8.25 ms not slowed; there 4.25 are left, and no
  sphere is drawn. `day_and_night` and `search` for 72 h run in the worker and are printed only. *A
  failure means* that the page cannot be smooth, found while the engine is still open.
- **B13 what is handed over is right.** What B1 to B3 do not touch:
  1. **the point below a satellite:** for each of the 64 satellites at 32 random moments of A1's
     period, against Skyfield, **within 0.1 km on the ground and 0.1 km in height**. The frame alone
     allows 45 m (§2.6). `ground_track` gives the same as `ground_points`, to the last digit;
  2. **the reach:** at zero squint, `view` finds 5 and 45 deg at the two places, within 0.001 deg;
     and `nearest_km` and `farthest_km` are **within 1% of the triangle on a round Earth**, R (i -
     asin(R sin i / (R + h))), for the same 2,048 cases;
  3. **in every chance of A1's results,** `ground` is what `ground_points` gives at the moment shown,
     and its distance the one from there to the place; `daylight` holds the elevation at `start`, and
     its verdict is that of the period of `day_and_night` in which `start` lies; `less_sure` is true
     when the timing is over 30 s or not measured, and only then. One made-up case for each of 15.4 s,
     38.5 s and not measured;
  4. `sun_elevations_at` gives what the table gives at the same points, to the last digit;
  5. **what cannot be given:** an area made to hold a pole is `null`, and one that ends 1 deg short
     of it is not; a satellite with elements over 7 days old has a height and no outline; one with no
     position gives NaN and `null`; a latitude of 91, a longitude of 181, a satellite not in the list
     and points of an odd length are errors.

  *A failure means* that the page would draw a satellite, a colour or a number in the wrong place,
  and no gate of Phase 3 could tell, because those compare the page with this engine.

**Close-out.** `rules/`: `physics.md` (with `sun.rs` and `reach.rs` among its sources), `search.md`
(with `live.rs`) and `binding.md` corrected; `page.md` needs nothing, and neither does the README,
which links to the model pages as a whole. B12's times and the outcome of PR6 to PR8 and PR17 go
into a dated note in §5. When the exit gate passes, this phase gets its own `shipped` date.

### Phase 3 — the live map

*Produces the observable: yes, the whole of it, in the form that a visitor can use.*

**Scope.** §2.11, all but what Phase 2 built. It depends on "What the engine gives the page", and
on Phase 1's working, which stays.

**Built in order,** each step with its part of the gate before the next begins:

1. the map's data, the worker, the map, its themes and the footer: B6's points 1 and 12;
2. the card, the list, time and the strip: points 2 to 5 and 8;
3. the panels, the sphere, the phone: points 6, 7 and 9 to 11, and that nothing overlaps;
4. the old page goes; then B7 to B11, A7 and the owner's gates.

Two parts wait for what they need: in point 1 the satellite's panel, for step 3; in point 12 the
chosen place's name, the click that chooses a city and the list's band, for step 2. After step 3 the whole of B6 passes together.

It is one build, with one stop after step 2, where the owner looks at the page (OQ-16).

- `web/src/`: the map and its projection, the sphere, the two themes, the strip, the clock (live,
  60x, 300x, paused, playing), the worker, the card (search, examples, list), the one place for
  panels and its three contents, the footer. `Working.tsx` stays, fitted to the panel, and loses
  its words about the globe; its styles stay in `style.css`.
- **Files of Phase 1 that change a little:**
  - `orbits.ts`: `Orbits` also gives the `text` of the list, from which the worker makes its own
    engine, so that map and list can never have different orbits. `failure` becomes the short words
    of "Last try" and the time of the next one. **When CelesTrak is asked, and what is stored, does
    not change.**
  - `engine.ts`: `search` takes the hours, which are fixed at 72 now. The compiled WebAssembly is
    kept, and handed to the worker, so that it is loaded and compiled once.
  - `format.ts`: the visitor's zone and the place's, and times cut off. `main.tsx`: its message no
    longer asks for WebGL. `vite.config.ts`: the model pages say "Back to the map".
  - `web/tests/setup.ts`: choosing a place on the new page, and any period for `native`.
    `web/playwright.config.ts`: motion on where a test plays, a second address two folders deep
    (B11), and B9 apart, alone and in a shown window.
- **Deleted:** `globe.ts`, `Results.tsx`, the old `App.tsx` and its styles, `a6-page.spec.ts`,
  `@cesium/engine` in `package.json`, and in `vite.config.ts` the part that copies its files and
  `CESIUM_BASE_URL`.
- `web/map-data/`: the script that prepares the map, with the address, version and SHA-256 of each
  Natural Earth file, and its result, about 1.2 MB. What it downloads goes to `data/`, which git
  ignores; `geo-tz` to a temporary folder (§2.11).
- `package.json` gets `npm run phone`: it serves the built page to the local network and prints the
  address, for BM3.
- `crates/`: nothing changes. If something must, the build stops and asks the owner.
- New dependencies: `@photostructure/tz-lookup` and `@fontsource/b612`, argued for in §2.11. No
  other.

**Predictions**, written before any build.

- **PR9** — A frame takes under 8 ms for 95% of frames on the build machine, and under 30 ms on
  the slowed phone size. *This one can miss:* the sketch's 2.6 and 4.0 ms were averages without a
  satellite followed, city names or the sphere, and its area did not come from the engine. *(Kept in
  review, 2026-12-31, after Phase 2: the engine takes 1.6 ms of the heaviest frame and not the 2 to
  3.5 expected. The drawing is what is not known, and it is the larger part.)*
- **PR10** — The page loads 620 to 700 KB, compressed. Phase 1 loads 1,231 KB of script and engine
  alone (measured).
- **PR11** — A 72 h search takes under 2.5 s at the slowed phone size, and the map does not stop.
- **PR12** — If a gate of the owner's fails at the first try, it is BM1's third part: what is not
  known is one click away, behind a line that a visitor in a hurry does not open.
- **PR15** — The first thing that B8 finds is on the phone: the controls of the sketch are 26 to
  36 px high, and 44 is asked.
- **PR16** — Glass costs more than drawing: if B9 fails, it is the count of frames shown and not
  the drawing time, and the blur behind the card, the panel and the time controls is what has to
  go.

**Exit gate.** B6 to B11 and BM1 to BM4 pass, and the gates of Phase 2 end as they did, but for
A6, whose page is gone. These numbers were fixed on 2026-12-30, and those of B6 to B10 again on
2026-12-31 after two changes of design, before any code and any review. The review of 2026-12-31 made
several stricter and loosened none (§5), also before any code. No automated test uses the
network. A failed gate stops the build and goes to the owner; no number moves.

*B — automated, continued:*

**How a test sees a canvas.** The map, the strip's ground and marks, and the sphere cannot be read
like text. **A test looks at them in a picture of the window as the browser shows it**
(`page.screenshot`), decoded in an empty page of the same browser, so that no new package is needed.
Where to look is worked out in the test, with its own copy of the projection, from the native
engine's numbers and the view that "How the map moves" gives. A colour is found when a pixel is
within 12 of 255 of it in each channel; pictures are taken at 2 pixels to the point, so that a thin
line has whole ones. **The page offers tests no word about itself:** no hook, no
state to read, no `data-` attribute that says what was drawn. Everything else is read as text, by
role and name.

**How a test sets time.** With Playwright's clock (`install`, `pauseAt`, `runFor`), which also drives
the page's frames. The moment on the map is read from the clock that the visitor sees. Nobody
has tried this together with the pictures yet, so step 1 begins with it.

- **B6 the page, point by point.** Playwright on the built page, with the frozen list, a fixed
  clock and a stub, in three windows, **1440 x 900, 1280 x 640 and 390 x 844**, in the dark theme.
  One test or more for each numbered point of §2.11:
  1. the map covers the window down to the footer, with map colours in all four corners. A click
     where the native engine puts a satellite opens the panel with its name, for five of them, and
     its colour is within 3 pixels of that point. **Night is where the native engine has it:** of 40
     points at sea, 20 with the Sun above the horizon and 20 with it 12 deg below or lower, on both
     sides of the map, every one of the second is darker than every one of the first, by the middle value
     of the 9 x 9 pixels round it. (One point
     against its opposite proves nothing: land is lighter than sea without any night.) No image file
     is asked for;
  2. the card has the field and the three examples of §2.11, whose times are the native engine's, and
     no other text; a click, a city's name and typed coordinates in both forms each choose the place;
     a satellite's name follows it, and the map goes there once and no farther (added on
     2027-01-01, see §5); the cross brings the examples back;
  3. for A1's six targets and 24, 48 and 72 h, the list has every chance of the native engine and
     no other, in order, each with the right quality, the right day or night and the right side of
     the line for sunrise or sunset. **Every gap equals the difference of the two times as they
     are written, and all gaps together the last time less the first.** The test must fail with
     gaps rounded from the exact times. The first row is right for a chance 7 minutes away, one 30
     seconds away and one that is open. The place's clock and its difference are right for a zone
     ahead, one behind, one 45 minutes off the hour and the visitor's own, which shows none. With
     72 h a line marks each new date. With the list scrolled to its middle, the sun or moon of the
     rows in sight is there. **The strip agrees, by pixels:** at Helsinki for 24 h, the colour of its
     quality stands at the start of each native chance, within 1 pixel, and nowhere farther than 3
     pixels from one; the ground changes at the native sunrise and sunset, within 1 pixel;
  4. Pause, Live, 60x and 300x are there before a place and do what they say; the strip is not,
     and is there after; dragging sets the time to within 2 pixels; "Next chance" goes to the
     first that has not ended, and pressed again to the one after it; each control does to a chosen
     chance what §2.11's table says; choosing a place with time moved ahead gives the same answer
     as with time live;
  5. a chosen chance plays, for one to the left and one to the right. The play is stepped frame by
     frame round both ends. **In every frame whose clock shows a second wholly inside the chance the
     place is lit and its row says "now", and in none whose second lies wholly outside.** Lit, by
     pixels: the middle of its mark has the place's colour, and so has a pixel within 3 of each of
     three points on the line to where the native engine puts the satellite; not lit, none has. 10 s after the start,
     of the native outlines of `reach`, five points inside the good part, five inside the lower and
     five outside have that part's colour laid over the ground, or none; all are 10 pixels or more
     from an edge. The row has its timing figure, or "not measured". After 100 s the play pauses;
  6. following a satellite shows the engine's height and reach; closing its panel ends it;
  7. *(changed on 2027-01-01, see §5)* **the line under the list is whole and in sight with every answer,** at the three sizes, with
     the list scrolled to either end, a chance open and no chance at all; the one exception is a
     phone with a panel open. "Details" gives the engine's count, good ones, longest wait and
     satellites, and has the parts of §2.11 in their order; every satellite with no chance is
     under its reason, with M2's numbers, two clicks from the list; "All values" gives the whole
     of Phase 1's working, and every value in it leads to a section of a model page that exists, as
     A6 tested; "~" is on exactly the rows that §2.11 names. **The forms of the longest wait, and
     what goes with them:**

     | Case | What makes it | The page |
     |---|---|---|
     | a chance is always open | a made-up list: 100 satellites on one circular orbit, 87 deg, 15 turns a day, 3.6 deg apart; the North Pole. Each is in reach for about 95 s of every turn, and one comes every 58 s (worked out) | "Longest wait: none"; the first row "now" |
     | searches stop early | the frozen list with the clock at 2027-01-05 21:36 UTC: 61 satellites pass 7 days within the next 24 h, 3 have passed them (counted); Helsinki | "or less"; "Stopped early: 61"; each with when |
     | cut by the end | the South Pole | "at least 24 h"; "No chance in 24 h" |
     | all too old | the frozen list, 8 days on | no wait and no count; the age and the limit |

     The native engine gives the same length, cut and count for each, and the first case must have a
     length of 0 there, or the case is not the case;
  8. with the browser set to another time zone the list and the strip are in its time; Pago Pago
     has its own clock in the head;
  9. the sphere is there at the two larger sizes and not at 390 px. With the chosen place dragged to
     the middle of the map, the middle of its mark, by pixels, is within 2 pixels of the sphere's
     middle, for Quito, Cape Town, Helsinki, Suva and Longyearbyen; with the map turned half round
     no pixel of the sphere has its colour. With one view and two clocks 12 h apart, the sphere's
     middle is darker by night than by day. A click on it changes nothing, not even the place; the
     pointer over it is an arrow (the style of whatever the browser finds there); and neither the Tab
     key nor the accessibility tree meets it;
  10. at 390 px nothing scrolls sideways, and an open panel stands in the card's place, with the
      card not there until it closes;
  11. the footer holds its five things, four on a phone, and no other word; the name opens the
      sources and the checks, with "276 of 276" and "88%, target 95%: missed" in sight together in
      the same size, at every size of window;
  12. a first visit is dark and without city names. Each switch does what it says, and its choice is
      still there after a reload, with no other picture before it: **of the frames that the browser
      itself records during the reload** (`Page.startScreencast`), none has the other theme's colour
      in the footer. With names off the chosen place has its name, five cities show theirs under the
      pointer as text, and a click there chooses the city named. With names on, ten cities of rank 0
      or 1, none within 120 pixels of another listed there, have pixels of the names' colour beside
      them that are not there with names off. In both themes the sea at night has a contrast of at
      least 1.25 to 1 with the sea by day, and is the darker one, by pixels. The two colours of the
      list's band differ by at least 3 to 1.

  **Nothing overlaps.** *(Its panels and A7's words changed on 2027-01-01, see §5.)* The card, the panel, the time controls, the zoom buttons, the sphere and
  the footer are each whole inside the window and never touch each other, at the three sizes and
  in every state: the start, search results open, an answer, a chance open, each of the three
  panels with all its parts opened, city names on, 72 h at Longyearbyen, and orbits over 24 h old.
  Opening one panel closes the other. **The name in the footer is in sight in every state.** No
  request goes to another host. These tests take the place of A6's; A7 stays, with a place chosen
  and "Details" open where it reads the age, and its words changed.
- **B7 calm.** *(Its limits changed on 2027-01-01, see §5.)* A word is anything between two spaces with a letter or a digit in it. What stands
  on the map, the strip and the sphere, drawn or as text, is not counted; the field's own hint, the buttons, the
  clock and the footer are. Checked at A1's six places, by name and by coordinates.

  | Where | Usual: counted, at most | Longest: counted, at most |
  |---|---|---|
  | Before a place, outside the examples | 21, 25 | the same |
  | With an answer, outside the list, chance open or not | 39, 43 | 48, 52 |
  | One example, or one row of the list, chosen or not | 4, 9 | 7, 9 |
  | A thin line in the list | 1, 5 | 3, 5 |
  | "Details", its parts closed | 78, 86 | 102, 110 |
  | A satellite's panel | 19, 30 | 30, 30 |
  | The panel behind the name | 72, 80 | 78, 80 |
  | One value in a panel | 3, 9 | 8, 9 |

  **The longest is made, not hoped for:** the browser in UTC, 27.70 N 85.30 E typed in, whose clock is
  5 h 45 min ahead, the pointer on the map, a chance marked "~" open, and the frozen list with the
  clock at 2027-01-05 21:36 UTC, after a 403. So old orbits, stopped searches and a failed fetch are
  there at once. Exactly one chance has "~" there, about 7.9 h after the start (worked out in review,
  not by the engine). In the usual state the six places are also chosen by name, but for the South
  Pole, which is an example.

  No heading before a place, and **no sentence** in any state but in Phase 1's working. For the test, a
  sentence is a run of text that ends in a full stop or has more than 9 words. The one exception is
  the line under the list when it begins with the age. *A failure means* that something belongs
  behind a click.
- **B8 for everyone.** *(Its panels changed on 2027-01-01, see §5.)* By keyboard alone: find a city, choose a chance, move time, follow a
  satellite, open every panel and every part of it, switch the theme and the city names, and come
  back to the examples. **The list is one stop for the Tab key:** arrows, Home and End move in it,
  Enter plays, and one more Tab reaches the line under it, also with 300 rows. **A panel that opens
  takes the focus, and gives it back to what opened it when it closes,** by Escape or its cross; if
  that is gone, to the search field. A panel that changes because a chance was chosen takes nothing.
  Focus is always visible. A screen reader gets each row as §2.11 says, "by day" or "at night" in
  every one, as the browser's accessibility tree gives it. With reduced motion nothing plays or
  flies: a chosen chance shows its moment, held still. **In both themes** text has a contrast of at
  least 4.5 to 1, and satellites, the place, the areas' edges, the list's bars and the strip's marks
  and handle 3 to 1. It is worked out from the page's own colour table, **against the worst ground
  each can lie on**: glass over the lightest and the darkest map; names on the map with their halo;
  and satellites, the place and the areas' edges over sea and land **at every depth of dusk, in
  steps of 0.1 deg of the Sun's elevation**, the last two also over an area's good and lower fill.
  Where §2.11 gives a mark an outline, the better of the two counts. Coastlines, borders, the grid,
  trails, glow, the line to the place and the sphere are not counted: nothing is told by them alone.
  At phone size every control answers to a finger over at least 44 px of height, the rows of the
  list and the footer's switches too. Quality, day or night, and on or off are never told by colour
  alone.
- **B9 speed**, on the build machine, with glow, trails, glass, city names on, the sphere, a chance
  chosen from the 72 h list of Longyearbyen, so that its satellite is followed, "Details" open and
  time at 300x, 600 frames, in the slower theme. Drawing with all engine calls: **95% of frames
  under 10 ms** at 1440 x 900 with 2 pixels to the point; **under 33 ms** at 390 x 844 with 3, and the
  processor slowed 4 times, where there is no sphere. The sphere may be drawn less often than the
  map, but at least 5 times a second, and **the frames that draw it must meet the 10 ms when
  counted alone**, so that they cannot hide among the others. Glass is drawn by the browser after
  that, so what is shown is counted too: **at 1440 x 900 at most 5% of frames come more than 25 ms
  after the one before**. No task over 100 ms while a 72 h search runs, not slowed. *A failure
  means* that motion is not smooth, and something must be drawn less often or not at all.

  **How it is measured:**
  - in the Chromium that Playwright pins, **in a shown window in front**, on the graphics chip. The
    test reads the name of the chip from the browser and stops if it is a software one. The browser's
    slowing of covered windows is switched off;
  - **on a screen at 60 Hz,** which the build machine has. There one missed picture is 33 ms and
    counts. At 120 Hz two missed ones would come at 25 ms and not count, so on a screen that an
    empty page does not find at 60 Hz, within 1, nothing is measured;
  - by the test and not by the page: it wraps `requestAnimationFrame` before the page loads, and takes
    the time from the call of a frame to its return, and between the starts of two. A frame that
    draws the sphere is known by a call on the sphere's canvas, which it wraps too;
  - **with nothing else running,** one test at a time. **A disturbed run does not count, whether it
    passes or fails.** What tells is not its result: an empty page is measured for 600 frames just
    before and just after, and if more than 1% of its frames come over 25 ms apart in either, the run
    was disturbed and is made again. Every run is printed, those too. After three disturbed ones the
    build waits and asks the owner.
- **B10 weight.** The page asks for **at most 750 KB compressed (gzip)** in all, and every file of
  the built site together, asked for or not, is **at most 2.5 MB not compressed**. Counted with an
  empty cache, with a place chosen, from the first request to the worker's first answer; a file asked
  for twice counts twice. A9 holds:
  tracked files under 10 MB in all. *A failure means* that something came along that no one needs.
- **B11 sub-folder.** B6 and A7 run with the built page served from a folder two levels deep, not
  from the root.

*BM — by the owner, about 10 minutes, with live data and no notes:*

- **BM1** — Open the page. Choose a place you know. Say three things: the time of the next chance,
  how often chances come, and what the page does not know. Fails if you had to ask, guess, or read
  a manual, if you did not know what to do first, or if the first view looked dead.
- **BM2** — Play one chance. Say when the satellite could see the place and when not. Fails if the
  picture does not tell you.
- **BM3** *(postponed on 2027-01-01, see §5)* — The first two questions of BM1, on your own phone. Fails as BM1 does. *The way there,
  with nothing public:* `npm run phone` on the build machine, the phone in the same home network, and
  the address that it prints. It ends when the command is stopped. The phone asks CelesTrak once, as
  any browser does (§2.5).
- **BM4** — M1 to M3 of Phase 1 (OQ-10). For M1 the first row is the first chance; its satellite is
  the one named on the map when it plays, its side stands under "Distance" in "Details", and the line
  of sight is the line to the place. M2 is where you say why one satellite cannot.

**Close-out.** `rules/`: `page.md` is written anew, and a rule for the map, its data and its colours
added. `orbit-data.md` says that the source and the last failure are always shown, and `binding.md`
that no page uses the new calls: both are corrected. In `reach.md`, how Miller's map stretches an
area near the poles. In the README: what it does, "on the map" for "on the globe", how it is built,
§2.3's sentence, and the new credits, with CesiumJS out. **In `CLAUDE.md`, in the first paragraph
and the observable, "on the globe" becomes "on the map"**, not before: until this phase is built the
page is a globe. The outcome of PR9 to PR12, PR15 and PR16 goes into a dated note in §5. When BM4
passes, Phase 1 gets its `shipped` date with this phase (OQ-10).

### Phase 4 — the public site

*Produces the observable: yes, for people other than the owner.*

**Scope.** §2.12. It starts when Phases 1 to 3 are merged and OQ-7 is settled: GitHub runs a
schedule only from the default branch. *(Note, 2027-01-02: OQ-7 is settled by Phase 5, so **this phase
starts after Phase 5 is merged**. Its gates are read with §2.13: in C6, 8 days is too old for every choice,
and a copy 5 days old is added, for which the page says why and offers 7 days. At 5 and at 8 days the age stands
where the list would be, and the line under it is only "Details". C1 counts Phase 5's gates
among those that run on GitHub.)*

- `.github/workflows/site.yml`: build, test, fetch, publish, as in §2.12. Actions are pinned to a
  commit. Only the publishing job may write to Pages.
- `web/orbits.mjs`: the one script that asks CelesTrak. `web/src/orbits.ts`: reads the copy, else
  the snapshot.
- `web/landing/`: the landing page, its picture and the script that makes the picture.
- `web/playwright.config.ts`: runs without a graphics card, as GitHub's machines need. B9 measures
  time, so it stays on the build machine.

**Predictions.**

- **PR13** — The first test run on GitHub fails, for a reason that is not the engine: the
  browser's graphics or a missing tool. A1 to A5, B1 to B4 and B13 pass there unchanged.
- **PR14** — CelesTrak answers the runner's first request with a 200. *This one can miss* (OQ-13).

**Exit gate.** C1 to C7 pass, then the owner says yes at CM1, then C8 passes on the live site.
Numbers fixed on 2026-12-30. No test asks CelesTrak.

- **C1 automatic run.** On the pull request, every automated gate of Phases 1 to 3 that still
  stands, but B9 and B12, which measure time, ends on GitHub as it does on the build machine. The
  publishing step is skipped without `PUBLISH`, shown by that run. *A failure means* that the result
  depends on one computer.
- **C2 links and content.** The five parts of §2.12 are there in that order, in at most 400 words,
  and the failed gate is in the same type size as the passed one. Served from `/qhawaq/`, every
  link inside the site leads to a page and a section that exist. Links to other sites are listed,
  and opened once by hand.
- **C3 weight.** The landing page: **at most 300 KB compressed**, picture and typeface included.
  The app: B10's limits, with `orbits.json` counted and the landing page not.
- **C4 phone.** At 390 x 844 the landing page does not scroll sideways, and what this is, the
  picture and the way into the app are in the first screen.
- **C5 no other site.** From the landing page through the app, a place, a chance and every panel,
  **no request goes to another host**, CelesTrak included.
- **C6 age on screen.** With a copy 1 h, 25 h and 8 days old, and with none, and a place chosen:
  the age is in "Details" in all four, and in the line under the list from 25 h on and not at 1 h;
  at 8 days no chance is listed and the page says why; with none the snapshot is used, and named
  behind the name.
- **C7 the fetch.** Against a stub: a 200 writes the file; a 403, a dropped connection, a text
  that is no list, and an empty list each make exactly one request, write nothing and end as
  failed. A push, a pull request and a repeated run make none. A second call by hand within 6 h
  makes none.
- **CM1 the owner's yes.** *(BM3 is asked before it: 2027-01-01, §5.)* **Nothing is published before it.** The owner opens the built site
  locally, with a phone too, reads the landing page to its end, and says yes or no. Before that
  the owner says, from the page alone, what "can image" means and why a satellite right overhead
  cannot. A no is an answer: the phase waits, and nothing is public. It fails if the owner cannot,
  if any sentence claims more than §2.3 allows, if the failed gate is harder to find than the
  passed one, or if the site could be taken for ICEYE's.
- **C8 after the yes.** The public address opens on a computer and a phone, C5 holds there, and
  **one day later the copy is at most 12 h old**. If not, the schedule does not work, and the
  phase has not shipped.

**Close-out.** `rules/orbit-data.md` is written anew and a rule for the site and its workflow
added. The README gets the address, and its paragraph on CelesTrak changes. §2.5 and §2.10 get a
dated note. OQ-2, OQ-12 and OQ-13 are closed.

### Phase 5 — how old the orbits may be

*Produces the observable: yes. Which chances are listed, and the reason why a satellite has none, follow
the visitor's choice.*

**Scope.** §2.13, and two leftovers of Phase 3 (below). **It is built before Phase 4,** which starts when
this one is merged. The owner looks at pictures of it before its review.

**Built in order.** First D1's second record, by the engine as it is. Then the limit as an argument, and
D1 to D3; the binding and A8; then the page, D4 to D7, B6 to B11 and A7; then B9 and B12, and DM1.

- `crates/engine/`: §2.13. `examples/results.rs` and `examples/live.rs` take the days too. `tests/`: one file
  for each of D1 to D3. `common/images.rs` takes the 7 days of A3 from the choices.
- `checks/record.py`: writes D1's second record too, at the commit before this phase.
- `crates/wasm/`: §2.13, and the days in both of its tests.
- `web/src/`: `live.ts` (the choice), `ask.ts` and `worker.ts` (one number more), `engine.ts`, `chances.ts` and
  `List.tsx` (the two lines, the button), `strip.ts`, `Time.tsx` ("not searched" on the strip), `facts.ts`, `Details.tsx`, `Panels.tsx`, `Card.tsx`,
  `theme.ts` (where the choice is kept; the hatching: `#d8e0f0` in the dark theme, `#757b8a` in the light),
  `page.css`. `web/tests/`: the days in `setup.ts`, and a file for D4 to D7.
- `web/package.json` gets `npm run old`. It opens the built page in a window of the test browser, whose clock
  is set so that the list of 2026-12-30 is 5 days old, with the stub in place of CelesTrak. It is for DM1:
  nobody has such a page at hand when it is asked.
- No new dependency.

**The two leftovers.**

1. **"How it is worked out" has 98 words for a chance that was open when the search began,** and its limit
   is 94. The fact "Cut: where the search began" goes, and "In reach" says it: **"before 17:00:00 to
   17:00:41"**, and at the other end "08:59:27 to after 08:59:51". It is one word more, in place of five. And
   "Marked ~: 1 of 71 chances" becomes "1 of 71". So the most is 93, and 94 when both ends are cut. B7 gets
   the case.
2. **The comment at the top of `crates/engine/examples/results.rs`** names A6, which is gone. It names A8 and
   the page's gates.

**Predictions**, written before anything of this phase is built. A throwaway engine, with the limit as its
only change, was tried for the pictures; what it showed is marked as measured in the gates, and is not
predicted here.

- **PR18** — D1 finds no difference at all: 0 s and 0 deg.
- **PR19** — D3's waits need none of the tightened or loosened windows, as PR8 said of B3's.
- **PR20** — The first gate of the page to fail is one of B6's that holds the list against the engine: a test
  that asks the engine with another limit than the page.
- **PR21** — B9's slowest run at 1440 x 900 stays under 5.5 ms at 95% (4.7 now). *This one can miss:* the strip
  is drawn anew in every frame at 300x, and the hatching is many short lines.
- **PR22** — If DM1 fails at the first try, it is in its first question, and the words are "Fewer satellites".

**Exit gate.** D1 to D7 and DM1 pass, and the gates named below end as they did. Numbers fixed on 2027-01-02,
before any code and any review. No automated test uses the network. A failed gate stops the build and goes to
the owner; no number moves.

*D — automated:*

- **D1 with 7 days nothing changes.** By the method of B4, against two records made before the change: **within
  1 ms and 1e-6 deg, the same number, order, reasons and cuts.**
  1. B4's own, by the engine of `ebdb1f6`: 1,621 chances, 128 reasons. No search stops early there.
  2. A new one, `fixtures/limit-record.json`, by the engine before this phase: A1's six targets, 24 h from
     2027-01-05 21:36 UTC, where 61 satellites pass 7 days and 3 have passed them. Here `searched_to` and
     `stopped_by` are compared too. **The longest wait is not:** it changes on purpose (§2.13), and D3 judges it.

  *A failure means* that making the limit an argument changed the search.
- **D2 with 2 and 4 days: the same list, shorter.** A1's six targets, 72 h, and 24 h from a start at
  which most satellites pass the limit: D1's second moment less 5 days for 2, and less 3 days for 4. For each
  satellite:
  - **no chance has a moment older than the limit;**
  - every chance that with 7 days ends before the limit is listed, **the same within 1 ms and 1e-6 deg**;
    none that begins after the limit is, and none that 7 days does not have;
  - one that is open at the limit has the same start, ends at the limit within 1 ms, is marked as cut there,
    and its moment shown is not after the limit and passes every check;
  - a reason holds for the part searched: each has its failing check, and **no moment in it is after the limit**. (50 of
    the 128 reasons of B4's record rest on a moment that 2 days rule out.)

  Measured with the throwaway engine, from A1's start: with 2 days 805 of 1,621 chances, one of them cut
  (ICEYE-X57 over Quito, 14.3 s of 54.1); with 4 days 1,620, none cut. One case in nature proves little, so
  **for each of A1's targets that has a chance, 20 chances are also cut on purpose,** by a limit that ends
  inside them. *The gate must fail* with the limit one hour too late, and with the mark "cut" left out. *A
  failure means* that the list shows what the visitor ruled out, or hides what they did not.
- **D3 complete until.** Six targets, 24, 48 and 72 h, with 2 and with 4 days, 36 cases; and 6 more with 2 days and
  24 h from 2026-12-31 21:36 UTC, where 3 satellites are left out from the start and 61 stop early. (Many of the 36 have the same wait: with 2 days all three periods are
  complete until the same moment, and with 4 days nobody stops within 48 h. 18 waits are new.) Both moments are those
  worked out from the epochs, within 1 ms. **The longest wait, by the method of B3:** the windows in A1's reference, which
  are Skyfield's, of every satellite whose search began, are counted second by second up to "complete until"; not longer than
  with the tightened windows, not shorter than with the loosened ones, within 1 s. *It must fail* when the wait
  is worked out to the end of the period. That "at least" and "or less" are true follows from it:
  more hours can only make the longest wait longer, and more satellites only shorter. *A failure means* that time in which nobody looked is given as a wait.
- **D4 every part follows.** On the built page, at 1440 x 900, for Helsinki, Quito and Longyearbyen, 72 h and
  each of the three choices: the list is the native engine's with that limit, no row more or less; the strip has
  its marks, by pixels; "Details" has its counts and its wait; "Why not" its reasons, each with that limit; the
  examples their times. For one satellite, at a moment when its orbit is 5 days old, its area is drawn with 7
  and not with 4, and its panel says "orbit over 4 days old". A chosen chance stays chosen when it is in both
  lists, with the same moment on the map, and is let go when it is not. One that is cut is among them: ICEYE-X57 over Quito,
  chosen with 4 days, stays with 2.
- **D5 what was not searched is never empty.** Nine cases, each first asserted to be the case with the native engine:

  | Case | "Longest wait" |
  |---|---|
  | 2 days, 72 h, Helsinki: both lines | "at least ..." |
  | 4 days, 72 h, Helsinki: the first line alone | "at least ..." |
  | 2 days, 24 h, the South Pole: "No chance in 18 h" | "at least 18 h 53 min" |
  | 7 days, 24 h, the South Pole at B6's moment: "None found in 6 min" | "until ...: 7 min or less" |
  | 7 days, 24 h, Helsinki at B6's moment: 61 stop early, 3 are left out from the start | "until ...: ... or less" |
  | 4 days, 24 h, Helsinki, one record of the list with its epoch 10 days earlier: one is left out, none stops | "... or less" |
  | the same with one record that cannot be read in its place | "... or less" |
  | 4 days, 24 h, the North Pole, B6's 100 satellites and one more whose orbit passes 4 days after 6 h | "until ...: none" |
  | all too old | no such fact |

  In each (but the last has neither lines nor "Chances"):
  - the lines of the list are there, at the engine's moments, between the right rows or under the sentence, and nowhere else;
  - **by pixels: the hatching begins within 1 pixel of each moment, or at the left edge where some were left out from
    the start. Before it begins no pixel has its colour. After "searched until" no pixel of the strip has the colour of day
    in the dark theme, nor of night in the light one;** both themes are looked at. (The other two cannot be told apart by
    colour: dark glass is as dark as the strip's night, and an edge of the light theme's hatching is as light as its day.)
    The handle and the text are left out of the picture;
  - "Chances" has its "+" or is "none found", and the count is the engine's. **The wait has the form above and no other,** and its length is
    the engine's: cut off after "at least", and the next whole minute before "or less";
  - no text gives a time without a chance that is longer than the time searched: the card's sentence, the three examples,
    and "Next here" of three satellites: one that was left out from the start, one with no chance to come that stops
    early, before the visitor's clock has passed its moment, and the same one after it. (The time to a chance that was found, as "in 20 h", is no
    such text.)

  With 4 days and 24 h and the list as it is none of it is there, and the wait is as now. *It must fail* with the
  strip's ground drawn to the end of the period, with the "+" left out, and with the wait in its words of today. *A
  failure means* that a visitor plans around a gap that is none.
- **D6 orbits between 4 and 7 days old.** With the list 5 days old and nothing stored: no chance, the age, "limit
  4" and the button are in sight in the card without scrolling, at the three sizes of B6. **The card gives the age
  once, and its line at the bottom is exactly "Details".** **One click on it, and
  the list is the native engine's with 7 days;** the focus is in the card. With 3 days old and a choice of 2 the
  button says 4. With 8 days old there is none, for each of the three choices.
- **D7 by keyboard, and kept.** By keyboard alone: from the list to the switch, each of its three buttons, and the
  button of D6; the focus stays on the button of the switch that was pressed. After D6's, which is gone with the press, it is in the
  card. After a reload the choice is there, and the first
  list is its own. **Where the browser refuses to store anything** (`setItem` throws, and `getItem` too), the
  switch works, no error is thrown, and a reload starts with 4. Stored values that are none of the three, "5",
  "" and "x", start with 4.

**The gates of earlier phases that run again:**

| Gate | How |
|---|---|
| A1, A3, A4, A5, A8 | with 7 days: they search |
| B2, B3, B4, B5, B13 | with 7 days: they search, or ask for an area |
| A2, B1 | unchanged; neither knows the limit. `cargo test` runs them anyway. **A2 ends failed, as it did** |
| B6, A7 | on the built page, which starts with 4 days. The cases that were made for 7 choose 7 (below) |
| B7, B8 | with the switch, and the new cases below |
| B9 | yes: the strip has more to draw. Its state is the heaviest as before, 72 h at Longyearbyen, and with the 4 days of the start it has hatching along its last 5 h. **Measured once more with 2 days, at the same limits:** fewer marks, and 32 h hatched over the whole height |
| B10 | yes: it costs nothing |
| B11 | yes: it is B6, D4 to D7 and A7 again, in the sub-folder |
| B12 | yes: `reach` is called in every frame and has one more argument |
| BM1, BM2, BM4 | not asked again. DM1 takes their place for what is new. BM3 stays postponed |

**What changes in the text of earlier gates.** None gets easier:

| Gate | Before | Now |
|---|---|---|
| B6, all | the native engine's answer | the same, asked with the limit of the page |
| B6, 6 | "not drawn, orbit over 7 days old" | the same, with the chosen limit |
| B6, 7, "Details" | "Stopped early: 61" on the first page, and each with when behind it | the number and each with when, in "Why not"; **the first of these moments at the head of the card's list or among its rows**, and in the wait where §2.13 puts it |
| B6, 7, forms of the wait: searches stop early | "or less" | "until 22:42: ... or less", since 3 are left out from the start, **with the next whole minute**. With 7 days chosen. "At least" is in D5 |
| B6, 7, all too old, 8 days on | the age and "limit 7" in the card and in "Details" | the same in the card, with the chosen limit, for 7 and for 4; in "Details" the age, and the switch on that limit; the line at the bottom of the card is exactly "Details" |
| B6, 7, the line over 24 h | begins with the age | the same, but when every orbit is too old: the card then has the age in place of the list |
| B6, 7, a record that cannot be read, and an orbit that cannot be used | counted and named in "Why not" | the same, and "Chances" has its "+"; **the wait is "until ...: ... or less", with the moment where the orbit model failed** |
| B6, 7, the working | "Used up to: 7 days"; the fact "Cut"; "1 of 71 chances" | the chosen limit; "before" or "after" in "In reach"; "1 of 71" |
| B6, 7, "In reach" | the last time less the first | the same, with "+" where the chance is cut |
| B6, nothing overlaps | its states | and two more: 2 days and 72 h, and all too old with the button, each at the three sizes; the switch in each panel that has it |
| B7 | its longest state, with the one limit | the same state with 7 days chosen, since with 4 it lists nothing; and four new cases (below) |
| B8 | its parts | and the switch; the hatching 3 to 1 on day, on night and on the glass; 44 px on the phone for the switch and the button |
| A7, 8 days old | "8.2 days old, limit 7" in "Details" | the age there, and the switch on the limit; "limit 7" in the card, with 7 chosen; the line at the bottom exactly "Details", where it was "Orbits 8.2 days old. Details" |

**B7's limits do not go up.** Counted on the page as built, with the new parts drawn over it:

| Where | Usual: counted, at most | Longest: counted, at most |
|---|---|---|
| "Details", its first page | 66, 66 | 68, 71 |
| "How it is worked out" | 92, 94 | 92, 94 |
| the same, for a chance that is cut; new | 93, 94 | 94 with both ends cut, 94 |
| "Why not", without its satellites | as it was, 27 | 54, 59 |
| When every orbit is too old, in place of the list; new | 12, **13** | not in this state |
| The same state, with an answer, outside the list; new | 34, **37** | not in this state |

- **"Details" is then exactly full.** The switch has six words: 60 and 6 are 66. In the longest state 3 go with
  "Stopped early: 61" and 2 come with "until 21:42". The 68 have a wait of "7 min or less"; one of hours and minutes
  makes it 70, and one with a day, "until Sat 11:53: 2 h 37 min or less", 71. That one has 9 words, which is the limit
  of a value. "At least 2 h 36 min" has 6, as many as the form that it replaces. "Use up to 2 4 7 days" would be one over, in both.
- **The 71 and not the 66 holds as soon as a search stops early,** as in B7's text so far. With the 4 days of the start
  that is so at 72 h on a fresh list: 68 with a chance chosen, for "at least". At 24 and 48 h it is 66.
- "How it is worked out" has one word less than now, by "1 of 71". The three numbers for it are worked out from
  93 and 98 on the page as it is.
- "None found in 24 h" and "Fewer satellites from Fri 08:54" have 5 words, the limit of a line. "Next here: not
  searched" has 2, where "none in 24 h" has 4.
- **New cases:** a chance open when the search began (35 N 100 W, the first one, 98 words now); 2 days and 72 h at
  Helsinki, judged by the longest limits, since searches stop there (43 in "Details" with no chance chosen, 35 in
  "Why not"); 4 days and 72 h at Helsinki, a chance chosen, by
  the same limits; and all too old with the button, at Helsinki, chosen by name. The 13 and the 37 are the count and 10%, as
  for the other limits. Before, this state had no case here, and the 37 is lower than the 40 for any other answer: the
  card had 38 words outside the list while it gave the age twice. The 13 hold for the text and the button together, in
  place of the 5 for a thin line, which "Orbits too old: 8.2 days, limit 7" has never met and nobody had counted.
- A line of the list has 4 words among the rows, and 5 under the sentence, where it can need a day. 5 are allowed.

*DM — by the owner, about 5 minutes, with no notes:*

- **DM1** — Two questions, answered on the page.
  1. Choose a place you know, 72 h and an age limit of 2 days. **Until when does the page know every chance, and
     what does it know about the last day?** The list has both answers. Fails if you answer that the last day has no chance, or if you had to
     ask or guess.
  2. Open `npm run old` and choose a place. **Why is there no list, and can you get one?** Fails if you cannot say
     why, or if the list is more than one click away.

**Close-out.** `rules/`: `search.md` (the limit, where a search stops, the two moments, the wait), `physics.md` (the
age check, `PAGE_CONSTANTS`), `binding.md` (the two calls) and `page.md` (the switch, the lines, what is stored)
corrected; `map.md` for the area; `orbit-data.md` needs nothing. `docs/models/orbit.md`: "Age of the elements"
says who chooses, and its table gets the choices. `docs/models/opportunity-search.md`: how far ahead, the
longest wait, reason 2 and a cut chance. The README: one line for the choice. The outcome of PR18 to PR22, and
the numbers of D1 to D3, B7 and B9, go into a dated note in §5. When the exit gate passes, this phase gets its own
`shipped` date, and Phase 4 may start once it is merged.

### Later — the globe

*Not a phase yet: no plan, no gates, nothing to review. It comes after Phase 4, and gets its
number and its place in the list above when it is specified.*

A click on the sphere makes it large: the globe fills the window and the map goes to the sphere's
place. A click there swaps them back. **The globe stays in the middle of the window. It turns, and
is never pushed to a side.** Moment, place and chosen chance are the same in both. How it is drawn
is open, and so is its weight, which needs a limit of its own beside B10. Until then the sphere is
a picture (§2.11).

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

### 2026-12-30 — How Phase 1's page was received: the manual gate did not pass

*Phases are numbered here as before the cut: Phase 2 is now 2 and 3.*

**The owner did gate M on 2026-12-30. It did not pass:**

- **Motion was too slow to see.** The page has real time only. The globe was also hard to move
  with a trackpad.
- **The marks on the globe did not explain themselves.** To the owner, the page was one that needs
  a manual.
- **The picture of the Earth was coarse.**

**What this means.** Phase 1 keeps `shipped: null`. Its engine, its checks and their results
stand, and so does A2's failure with its condition. What failed is the page: it gave right answers
in a form that could not be read. None of the automated gates could see that; A6 checked that the
right things were there, not that they said anything.

**What follows.** Phase 2 (§2.11, §4) replaces the page and keeps the engine. The owner wants it
before anything is merged, so both phases merge together. How Phase 1 then ships is OQ-10.

### 2026-12-30 — Phases 2 and 3 added

*Phases are numbered here as before the cut: Phase 2 is now 2 and 3, and Phase 3 is now 4.*

Both were added after acceptance and neither has been reviewed. The text of Phase 1 is unchanged,
except for dated notes beside sentences that the new phases change. The measurements marked as
such in §2.11 used throwaway scripts that are not in the repository; the gates repeat those that
matter.

### 2026-12-31 — Phase 2's design changed before its review

*Phases are numbered here as before the cut: Phase 2 is now 2 and 3, and Phase 3 is now 4.*

**Decided by the owner, before any code and before any review.** The first draft of §2.11 put the
answer in a panel at the side, with a heading and sentences. The owner judged that panel to be a
text to read, and an app is there to be used.

**What changed.** The map fills the window, and a small card and the time controls float over it.
A thin footer holds the name, which opens the credits. There are two themes. The explaining moves
to Phase 3's landing page. OQ-9 to OQ-12 and OQ-14 are answered; for OQ-7 and OQ-13 the way is
settled and the answer is open. In the engine only the distance on the card is new, with a check
in B2. B1, B3 to B5, B10 and B11 do not change.

**Numbers that moved,** all in Phases 2 and 3, none of Phase 1:

| Gate | First draft | Now | Why |
|---|---|---|---|
| B7 | 80 words before a place, 120 after | 40 and 105, footer and buttons counted, and 135 with a chance open | a usual case needs 35, 92 and 114 |
| B8 | contrast in one theme | in both, over the worst ground | text now lies on glass over the map |
| B9 | drawing time | drawing time as before, and at most 5% of frames later than 25 ms | the blur behind glass is not part of drawing time |
| B6 | night darker, by eye | sea at least 1.25 to 1 | the dark theme's day and night are close: 1.31 (worked out) |
| B2 | the area | and the distance on the card, within 1% | the card now gives one |
| C2 | links | and five parts in at most 400 words | the landing page explains |

### 2026-12-31 — Phase 2 changed again before its review: a list, facts, no globe

*Phases are numbered here as before the cut: Phase 2 is now 2 and 3, and Phase 3 is now 4.*

**Decided by the owner, before any code and before any review.** §2.11 and the gates are written
for it. The entry above stands as the record of the step before.

**What changed.** The globe leaves Phase 2 and is left for later, after the site; a small sphere
holds its place. The card is one list of every chance, with the gaps between them. One line under
it opens a panel of facts, which holds what the card said in sentences, the reasons and the
working. City names are off at first. CesiumJS and Phase 1's page are deleted.

**Numbers that moved,** all in Phases 2 and 3:

| Gate | Before | Now | Why |
|---|---|---|---|
| B6 | two sizes of window | three, with 1280 x 640 | a low window is where the card, the panel and the time controls meet first |
| B6 | the wait and the count | and every gap in the list | gap and wait are two numbers; the wait stays in B3, against its reference |
| B6 | three boxes never overlap | six, in every state listed | there are panels and a sphere now |
| B7 | 40 words before a place, 105 with an answer, 135 with a chance open | 25, 52 and 52 outside the list and the examples; 9 a row; limits for the panels | a list grows with its chances, so its rows are counted one by one. The old limits had one word to spare at most; these have 2 to 4, and the panels 8 |
| B9 | without city names, panel or sphere | with them; 10 ms, 33 ms and 5% stay | it must be the heaviest picture that the page can show |
| B10 | 800 KB before the globe is opened | 750 KB in all | the globe was never in the 800, so its leaving saves nothing there. The parts measured or estimated come to about 650 KB, and 750 leaves 15% |
| B10 | 2.5 MB before the globe is opened | 2.5 MB for every file of the site | with CesiumJS the built folder is 13 MB (measured); nothing may stay behind unseen |
| BM1 | the next satellite, its time, one reason | the next chance, how often, what is not known | the owner's words. The reason is in BM4, by M2 |
| C5, C6 | with the globe; age in sight | without; age in the panel, in sight from 24 h on | follow §2.11 |

B1 to B5, B8 and B11 keep their numbers. B8 gains the list, the switches and where the focus goes.

### 2026-12-31 — Phase 2 cut in two before its review

**Decided by the owner** (OQ-15), before any code and before any review.

| Phase | What | Gates | Predictions |
|---|---|---|---|
| 2 | the engine for the live map, its binding and references | B1 to B5 | PR6 to PR8 |
| 3 | the page | B6 to B11, BM1 to BM4 | PR9 to PR12, PR15, PR16 |
| 4 | the public site | C1 to C8, CM1 | PR13, PR14 |

**No number of any gate moved,** and gates and predictions keep their names. New are the list of
what passes from Phase 2 to Phase 3 (§2.11), and that Phase 2 ends with Phase 1's gates as they
were. Phase 1's page and CesiumJS are deleted in Phase 3. Notes and answers in §1 to §4 that named
a phase by its old number have the new one; the entries above keep the old, and say so.

### 2026-12-31 — Phase 2's review: what changed in the gates and the handover

Changed in review, before any code. The rounds are in the review record.

| Gate | Before | Now | Why |
|---|---|---|---|
| B2 | inside "the outline" when a chance is open | each side on its own | with one outline for both, B5's swap of left and right could not fail |
| B2 | A1's windows and 20,000 random cases | and at least 4,800 cases close to an edge, on both sides of it, some far north or south and some across 180 deg | nine in ten of the random cases are far outside and agree wherever the edge is |
| B2 | at most 2% unjudged, all together | at most 1% in each of the first two sets | 0.4 to 0.7% was measured, so 2% would hide a fault in the selection |
| B2, inner outline | the search | `view`, at that moment | the search labels a whole chance and has no answer for one moment |
| B12, new | the engine's speed seen first in B9 | under 4 ms for one frame's calls, in this phase | in Phase 3 the engine is closed |
| B13, new | no gate for the point below a satellite, the reach, `ground`, `daylight`, `less_sure` | each against a reference or a second way | a latitude from the Earth's centre, 20 km off, would have passed everything |
| C1 | all but B9 | all but B9 and B12 | both measure time, on the build machine |

B1, B3 and B4 keep their numbers. B1 now names its four moments and B4 its record's file.

**The handover gained** `ground_track` and `sun_elevations_at`, the working of `Reach` (its moment,
limits, radius and the age of the elements), and the table of where each thing on the page comes
from. **Corrected:** the squint error of an area's edge was given as 0.04 deg and is 0.09 with
corners 2.5 deg apart; the edges of one squint now have twice as many.

### 2026-12-31 — Phase 2 as built: the numbers, the predictions, and where the text was read closely

**The exit gate passes:** B1 to B5, B12 and B13. Phase 1's automated gates end as they did before the first
change: A2 failed with the same 88.4%, all others passed, A6 and A7 on the unchanged page among them.

| Prediction | Outcome |
|---|---|
| PR6, the Sun within 0.01 deg everywhere B1 looks | **Missed,** by one case of 2,000: 0.0110 deg. The rest are under 0.01. The formula itself is published as good to 0.017, and B1 allows 0.02. The review had found 0.0104 |
| PR7, area and search disagree nowhere | **Held.** 57,240 cases, none wrong on either side or either outline |
| PR8, the longest wait within 1 s, without need of the tightened or loosened windows | **Held.** 18 of 18, at most 0.57 s from the nominal count |
| PR17, a frame of 2 to 3.5 ms | **Missed, on the good side:** 1.5 ms at the median, 1.58 at 95%. The estimate came from a stand-in in JavaScript and from a search in the browser. Both probably overstate what the engine's sines and SGP4 cost |

**B2, by set:**

| Set | Cases | Not judged, outer and inner | Inside, outer: left, right | Inside, inner: left, right |
|---|---|---|---|---|
| A1's windows | 32,440 | 0.60%, 0.67% | 5,829, 3,797 | 3,081, 2,089 |
| Random places | 20,000 | 0.43%, 0.36% | 991, 989 | 571, 578 |
| Edges | 4,800, 400 for each of 12 kinds | none | half of the cases, by design | the same |

Of each 400 at the edges, 132 to 158 are above 70 deg of latitude and 48 to 58 have an outline across 180 deg. The
distance along the ground is within 0.560% of GeographicLib's.

**B13:** the point below a satellite is within 0.041 km of Skyfield's on the ground, 2,048 cases. The reach is within
0.411% of the triangle. Of A1's 1,621 chances, 373 are by day and 43 carry "~".

**B12,** in ms, 600 rounds, in Node 24.12 on an Apple M3, nothing else running:

| Call | Times a frame | Median | 95% | Largest |
|---|---|---|---|---|
| `ground_points`, 64 satellites | 13, together | 0.388 | 0.403 | 0.510 |
| `reach`, one satellite, its JSON read | 1 | 0.233 | 0.259 | 0.326 |
| `sun_elevations`, 176 x 240 | 1 | 0.232 | 0.244 | 0.256 |
| `sun_elevations_at`, 7,407 points | 1 | 0.250 | 0.260 | 0.346 |
| `sun_elevations_at`, 9,000 points | 1 | 0.305 | 0.315 | 1.437 |
| `ground_track`, 231 moments | 1 | 0.104 | 0.108 | 0.116 |
| **The whole frame**, 4 allowed | | 1.515 | **1.577** | 2.676 |
| `day_and_night`, 72 h, in the worker | | 0.160 | 0.172 | 0.181 |
| `search`, Helsinki, 72 h, in the worker | | 169 | 171 | 171 |

**A corner of the reach** comes from the triangle on a round Earth, corrected with `view` and the triangle's own slope.
Three or four looks are enough, where bisection needs over 20.

**Where the text was read closely:**

- **"Not judged" in B2** is taken literally: near a limit of incidence **or** of squint, whatever the other
  is. Each outline is counted against its own limits, and the 1% holds for each.
- **A change from day to night** is one moment, the first of the period that begins there. So two periods share it, and
  there is no gap.
- **The longest wait where a chance is always open** has a length of 0. It is not `null`.
- **More files changed than the scope names.** `bisect` and `Edge` moved from `search.rs` to `time.rs`,
  because the Sun uses both. The points on the ground are in `orbit.rs`, and `angle_between` is in `vector.rs`. B4
  finds the same chances after it as before.
- **What the engine gives the page** is as §2.11 says, with no departure.

### 2026-12-31 — Phase 3's review: what changed in the gates and the text

Changed in review, before any code. The rounds are in the review record. **No limit was loosened.**

| Gate | Before | Now | Why |
|---|---|---|---|
| B6, all | how a test sees a canvas was not said | by pixels of a picture of the window; the page tells tests nothing | a page that reports its own belief proves nothing about what is drawn |
| B6, 1 | darker opposite the Sun than below it | 40 points at sea, every night one darker than every day one | with the Sun over land and its opposite at sea, a map with no night at all would pass |
| B6, 3 | the strip not checked | its marks and its sunrise and sunset, by pixels | it is one of two places where a chance is shown |
| B6, 5 | lit at 1 s inside, not at 1 s outside | every frame, by the second on the clock; the line and the area too | the strip has 69 s to a pixel, so no test could set those moments |
| B6, 7 | one form of the longest wait | four, each with a case that makes it | Phase 2 found that it can be 0, or too long |
| B6, 9 | five places | named, one at 78 deg | the sketch's sphere stops at 70 |
| B6, 12 | no other picture before it | none in the browser's own recording | there was no way to see it |
| B7 | 52 and 110 in every state; the longest state not made | also 43 and 86 in the usual state; the longest is made; "sentence" defined; a satellite's panel at most 30 | an ordinary page could have grown by 13 or 32 words unseen, which is a paragraph |
| B8 | day and night | every depth of dusk, and an area under the place | at dusk the colours as written had 1.0 to 1, and the gate's list of grounds did not see it. The same count found the chosen mark on the strip at 2.3 |
| B9 | 10 ms, 33 ms, 25 ms | the same, with the window, the chip, 60 Hz, nothing else running and what a disturbed run is | without them the same page could pass or fail |
| B10 | 750 KB | the same; a file asked for twice counts twice | the worker needs the engine too |

**The text gained** what only the sketch had: the three places, the first view, how the map moves,
the speeds of the play, the ranks of the names, what each control does to a chosen chance, the line
of sight, the grid and the short trails. It also gained the words of every panel, the age of the
orbits as the middle one, and times cut off and not rounded. **The colours gained** a dark outline,
and the place is a lighter pink. **Open:** whether the phase is cut in two (OQ-16).

### 2027-01-01 — The map goes to a satellite that is found by name

**Decided by the owner at Phase 3's stop.** The text said how the map moves for a place and for a
chance, and nothing for a satellite. As built up to the stop the map stayed where it was, so a
satellite outside the window was followed and nothing could be seen of it, most often on a phone.

Now the map moves once, to the middle of what the card and the time controls leave free, at the
present scale, in 1.1 s, and at once with reduced motion. It does not keep following. A click on a
satellite still moves nothing. "How the map moves" and B6's point 2 say so.

**Two things follow from it.** Most of these satellites spend part of every turn near a pole, and at
the scale of the first view the map's edge would keep them from the middle; on a phone they would stay
behind their own panel. So for a satellite the edge gives way, and it stays so until the map is moved
back. And with time at 60x or 300x the map goes to where the satellite will be when it arrives.

### 2027-01-01 — Phase 3 as built: the numbers, the predictions, and the departures

**The automated gates pass:** B6 to B11 and A7 on the built page, and the engine's gates end as they did:
A2 fails with the same 88.4%, all others pass. A6 went with its page. BM1 to BM4 are the owner's and still open.

| Prediction | Outcome |
|---|---|
| PR9, a frame under 8 ms on the build machine and 30 ms on the slowed phone | **Held:** 4.6 and 6.4 ms at 95%, in the slower theme. Frames with the sphere: 6.0 ms |
| PR10, 620 to 700 KB | **Held:** 683.8 KB, of which the map's data is 384 |
| PR11, a 72 h search under 2.5 s on the slowed phone, and the map does not stop | **Held, with one part worked out.** 0.35 s measured, but the browser slows only the page and not the worker that searches. With the worker 4 times slower too it is at most 1.1 s. The longest gap between two frames was 107 ms, when the list came |
| PR12, BM1's third part fails first | Waits for the owner's gate |
| PR15, B8 first finds the phone's controls, 26 to 36 px high | **Half.** The first fault was on the phone and about the 44 px, but it was two links of 43 px. The controls had been made 44 px high before B8 first ran. B8 then found that a row lost the keyboard's focus when it was chosen |
| PR16, glass costs more than drawing, if B9 fails | **Not tested.** B9 did not fail. With glass, none of 600 frames came later than 25 ms |

**B9**, every run. None was disturbed, so each was made once. Apple M3, 60 Hz, 600 frames, in ms:

| Run | Median | 95% | Largest | With the sphere, 95% | Later than 25 ms |
|---|---|---|---|---|---|
| 1440 x 900, dark | 1.6 | 3.5 | 5.8 | 4.6, 5.5 a second | 0.0% |
| 1440 x 900, light | 2.3 | **4.6** | 6.6 | **6.0**, 5.5 a second | 0.0% |
| 390 x 844, 4 times slower, dark | 3.0 | 6.3 | 8.6 | none | 0.2% |
| 390 x 844, 4 times slower, light | 3.0 | **6.4** | 8.3 | none | 0.2% |
| A 72 h search, 263 ms | | | no task over 50 | | |

The screen was set to more points for it: the window is 1442 x 980 with the browser's bars, and what lies outside
the screen is not drawn. The test does not measure unless the window fits. B12 on the same day: 1.55 ms at 95%.

**The others:** B6 passes at its three sizes, and the sea by day is 1.30 times as bright as by night in the dark
theme and 8.23 times in the light one. B7's longest state counts 48 of 52 and 97 of 110, and has one "~" chance,
7.87 h after the start, as the review worked out. The least contrast of B8 is the place's: 3.03 to 1. The built
site is 1.96 MB. 97 listed places get a corrected time zone.

**Where the page is not as the text or the sketch has it:**

- **An area over a pole** may have one side without an outline and one with. The panel then says "one side not
  drawn, over a pole". It has not been seen: for this fleet no area holds a pole.
- **The panel is 292 px wide,** not the sketch's 280: "Details" then fits at 1440 x 900 without scrolling.
- **"Next here"** names the weekday when that is more than a day ahead.
- **When the orbit model fails,** the list of satellites shows the age of the orbit, and the engine's own words are in
  the working behind the name: they are a sentence.
- **The sphere's land** is read from a flat picture of half a degree to the point, and not from outlines. An
  outline that goes around the far side cannot be filled.
- **The dotted path** has a colour for the night, so that it can be seen there in the light theme. By the owner, at
  the stop.

**About the tests:** an action that finds no control fails after 10 s, and not after the test's whole time. At night
on a phone the card covers one side of the map, so B6's point 1 zooms out to the whole world there.

### 2027-01-01 — The owner's gate did not pass at the first try: "Details" is made simpler

**What happened.** The owner looked at the finished page, in "Details" above all. In the owner's words: not sure what
I am looking at; too much; I cannot see what is open. So the phase has not passed its manual gate.

**PR12 came out half.** It said that if one of the owner's gates fails at the first try, it is BM1's third part,
because what is not known stands behind a line that a visitor in a hurry does not open.

- **Right:** a gate of the owner's did fail at the first try, and the fault is behind that line.
- **Wrong:** the reason. The line was opened. What stood behind it was too much to read, and that held for the
  whole panel and not for what is not known.

**Decided by the owner:**

- **The line under the list reads "Details".** Over 24 h of age it still begins with the age: "Orbits 35 h old.
  Details".
- **The zoom buttons stand in a row,** which gives the panel 64 px of height. The panel is 340 px wide.
- **Nothing unfolds.** "Details" has two pages behind it, each with an arrow back.
- **The phone:** no more work for now. What is built stays, and its automated tests go on running. **BM3 is
  postponed.** It is not passed, it does not hold up this phase, and it is asked again before the site is public.
- **BM1, BM2 and BM4 are asked again** on the new panel. BM1's third part stays: what the page does not know must
  be found in "Details".

**The words,** with invented values. They take the place of §2.11's four rows for "Details". What stands in brackets
is there only when there is any. **A value marked ᵃ has the word "assumed" beside it:** always when the engine
says that it, or a part of it, is assumed.

| Page, part | Facts, in this order |
|---|---|
| Details: "08:59, ICEYE-X48", with a chance chosen | Quality: good, at 20.8° (or "lower, at ..."). Distance: 200 km, to its right. In reach: 57 s. Time error: ±1.2 s (or "not measured"). Then the way to **"How it is worked out"** |
| Details: "Next 24 hours" | Chances: 71, 44 good. Longest wait: 2 h 54 min. Satellites: 42 of 64. Orbits: 23 h old. [Stopped early: 61]. Then the way to **"Why not the other 22"**, or "Why none of the 64" |
| Details, its last line | "Not known: if working, busy or for sale" |
| How it is worked out: "The angle, at 08:59:55" | From overhead: 20.82°. Allowed: 5° to 45°ᵃ. Good: 20° to 40°ᵃ. Off side-on: 0.00°, up to 45°ᵃ. Limits from: ICEYE specification, a link to the source |
| How it is worked out: "The time" | In reach: 08:59:27 to 09:00:24. [Cut: where the search began, or where it stopped]. Error: ±1.2 s, 258 images. For orbits: above 500 kmᵃ (or "Error: not measured. Lowest tested: 390 km"). [Marked ~: 1 of 71 chances. ~ means: time error over 30 s, or not knownᵃ] |
| How it is worked out: "The positions" | Orbit data: 43 h old. Used up to: 7 daysᵃ. Satellite height: 570 km. Place's height: 0 mᵃ. Earth's radius: 6,371 kmᵃ |
| Why not: a part for each reason that there is | The reason and how many, then what was measured and its limit, then each satellite with its own number: "Too far to the side: 15. Least angle from overhead, limit 45°ᵃ. X5 57.1°" |

| Reason | What was measured, and the limit |
|---|---|
| Too far to the side | Least angle from overhead, limit 45°ᵃ |
| Never side-on | Least angle off side-on, limit 45°ᵃ |
| Never rises | Highest above the horizon, limit 0°ᵃ |
| Old orbit | Age in days, limit 7ᵃ |
| Orbit unusable | No position from its orbit data. No number |
| Unreadable | Not read at all. No number |
| Stopped early, last, though it is no reason | Searched until, orbit limit 7 daysᵃ: the moment for each. If the orbit model failed on the way: "Searched until, then no position" |

- **Plain words for two angles.** "From overhead" is incidence and "off side-on" is the size of the squint. The
  model pages use the proper names, and the words lead there.
- **Each name on the two pages behind leads to its section of a model page.** What explains a value stands there and no
  longer on screen. What those pages do not say yet is added to them.
- **"In reach" is the difference of its two times as they are shown,** as the gaps of the list are: 08:59:27 to
  09:00:24 is 57 s, though the engine's own length is 56.86. Cut off by itself it read 56.
- **The limits are published, and that they hold for every satellite is assumed.** So they have a source and the word
  "assumed" at once. The sections behind "Allowed", "Good" and "Off side-on" say so in their first lines.
- **Where a satellite was never at an allowed angle from overhead** in the part searched, there is no angle off side-on.
  It then has a dash in place of the number.
- **Another chance changes what "How it is worked out" shows.** A page with nothing left to show gives way to the
  first. Escape and the cross close the panel from any page.
- **When every orbit is too old** "Details" has "Orbits: 7.4 days old, limit 7", the way to the reasons and the last
  line.

**What is no longer on screen:** positions, velocity and directions as x, y, z; the closest approach; the working of a
satellite without a chance, with the time of its nearest pass and the tilt of its orbit; the engine's own words for an
orbit that fails or a record that cannot be read; the reasons for what is assumed. The engine still gives all of
it with each answer. **What "~" means is said only once a chance is chosen;** a screen reader hears "about" in the list.

**The gates whose text changes.** No limit gets easier. Where a gate checks less, it is because the page shows less.

| Gate | Before | Now |
|---|---|---|
| B6, 7, the line | "Details and what is not known" | "Details", and nothing else but the age over 24 h |
| B6, 7, "Details" | the engine's count, good ones, longest wait and satellites, and the parts of §2.11 in their order | the same, with the parts above in their order, and the last line word for word and in sight without scrolling at 1440 x 900 |
| B6, 7, the reasons | every satellite with no chance under its reason, with M2's numbers, two clicks from the list | the same, with the number that missed its limit, and **with the limit beside every reason that has one** |
| B6, 7, the working | "All values" gives the whole of Phase 1's working; every value leads to a section of a model page that exists | "How it is worked out" gives every fact above, each as the native engine has it; every name on both pages leads to a section that exists; **"assumed" stands beside every value that the engine marks as assumed, wholly or in part, and beside no other** |
| B6, 7, "In reach" | the engine's length, cut to whole seconds | the last time less the first, as both are shown in "How it is worked out", **for every chance of Helsinki's 24 h**, and both times are the engine's |
| B6, 7, "~" | on exactly the rows that §2.11 names | the same, and their number in "How it is worked out" |
| B6, 7, forms of the longest wait | "Stopped early: 61", each with when | the same, each with when in "Why not" |
| B6, 10 | a panel stands in the card's place | the same, on each page of it |
| B6, nothing overlaps | each of the three panels with all its parts opened | each of the three panels on each of its pages |
| B8, keyboard | open every panel and every part of it | open every panel and every page of it, and come back with the arrow. **A page that opens takes the focus, and the arrow gives it back to what opened it** |
| B8, contrast | text at 4.5 to 1 | the same, with "assumed" and the new grounds counted |
| A7 | the age is read in "Details", a satellite's own there too | the fleet's in "Details", "8.2 days old, limit 7"; a satellite's own in "How it is worked out" |

**B7's limits:** the new count and 10% more, cut to a whole word. The counts are of the words above, made from the
native engine's answers for B7's own places and moments, before any code. "How it is worked out" had 86 words when
its limit was set. Then the owner asked for plainer words for "~", and the limit stayed.

| Where | Usual: before | Usual: now | Longest: before | Longest: now |
|---|---|---|---|---|
| With an answer, outside the list | 39, 43 | 37, **40** | 48, 52 | 43, **47** |
| "Details", its first page | 78, 86 | 60, **66** | 102, 110 | 65, **71** |
| "How it is worked out" | no limit | 93, **94** | no limit | 93, **94** |
| "Why not", without its satellites | no limit | 25, **27** | no limit | 54, **59** |
| One satellite in "Why not" | no limit | 2, **2** | no limit | 2, **2** |

The other limits of B7 stay. So do B9, B10 and B11, which run again: the panel's glass is larger now.

### 2027-01-01 — The new panel as built, and the owner's gate passes

**BM1, BM2 and BM4 pass.** The owner tried the new panel on the computer. In the owner's words: "its good, lets
continue". **BM3, the phone, stays postponed:** it is not passed, and it is asked again before CM1.

**The automated gates on the new panel,** all passed:

| Gate | Result |
|---|---|
| B6 | passes at 1440 x 900, 1280 x 640 and 390 x 844 |
| B6, 7, "In reach" | all 72 chances of Helsinki's 24 h agree with their two times. Cut by itself the length differed for 42 of them |
| B7 | the counts of the table above, word for word |
| B8 | the least contrast of text is 5.31 in the dark theme and 4.79 in the light one |
| B10 | 682.5 KB to the first answer, 1.96 MB in all |
| B11 | B6 and A7 again, two folders deep |
| A7 | passes |

On the phone four tests of B6 are skipped: two of the sphere, which is not there, and two in which the list must be
in sight beside the panel. B8's test by keyboard failed once, because the "›" counted as part of a name. It is now only
drawn.

**What is not in the note above:**

- **The last line of "Details" does not scroll.** It is in sight at every size.
- **If every satellite has a chance but some search stopped early,** the second way reads "What was left out".
- **A chance that was open when the search began** has one more fact, "Cut: where the search began", and then "How it is
  worked out" has about 98 words. None of B7's places has such a chance, so B7 does not see it.
- **The other two panels** have the new width and its larger letters. On the phone the zoom buttons stay in a column.
- **The port of the tests can be set** (`TEST_PORT`), since another program may have the usual one.

### 2027-01-02 — B9 and B12 on the new panel, and Phases 1 and 3 ship

**B9 passes,** every run. None was disturbed, so each was made once. Same machine, window and 600 frames as before, with
the larger panel open, after 5 minutes without load, without another measurement and without a hand on the
computer. In ms:

| | In the middle | At 95% | At most | With the sphere, at 95% | Later than 25 ms |
|---|---|---|---|---|---|
| 1440 x 900, dark | 2.30 | **4.70**, limit 10 | 6.80 | **6.10**, limit 10, 5.4 a second | 0.0%, limit 5% |
| 1440 x 900, light | 2.40 | **4.70**, limit 10 | 6.90 | **5.00**, limit 10, 5.4 a second | 0.0%, limit 5% |
| 390 x 844, 4 times slower, dark | 2.80 | **5.90**, limit 33 | 8.50 | no sphere | 0.2%, no limit |
| 390 x 844, 4 times slower, light | 2.80 | **6.30**, limit 33 | 10.10 | no sphere | 0.2%, no limit |

- **While 72 h are searched:** 274 ms, and no task of the page over 50 ms, limit 100.
- **The same on the slowed phone page, for the record:** 366 ms. The worker is not slowed by that, so this is not the
  time of a real phone.
- The empty page before and after each run: 59.9 Hz, no picture late.

**B12 passes:** 1.55 ms at 95% for the whole frame, limit 4.

**Phases 1 and 3 ship on this day.** BM4 has passed, and that is what Phase 1 waited for (OQ-10). Two things stay as they
are and are not hidden by it: **A2 failed,** with 88.4% where 95% was the target, and the page says so. **BM3 is not
passed:** the owner has postponed it, and it is asked before CM1.

### 2027-01-02 — OQ-7 is settled, and Phase 5 added

**Decided by the owner:** how old orbit data may be is the visitor's choice, 4 days at first, 7 or 2 by choice. It is
the age at the moment of the chance. The switch is in "Details", under "Orbits". The list, the strip, the reasons and
the areas follow it, and the browser remembers it. It is a small phase of its own, built before the public site.

**What was written for it:** §2.13 and Phase 5, both new and not reviewed. Nothing of Phases 1 to 3 changed but notes
that point there. **Phase 4 keeps its number and waits for Phase 5.**

**Two things found while writing:**

- **Time that nobody searched was already counted as a wait.** With the one limit of 7 days this shows only
  when orbits are 4 days old or more, and "or less" made it true but of no use. With 2 days it would be
  there from the first hour. The engine's longest wait therefore ends where the first search does (§2.13).
- **The third figure is used up to 168 h but was measured from there on,** with sets 168 to 192 h old. So for 7 days
  it is on the careful side. The other two were measured at 24 to 48 and at 72 to 96 h, and their choices are the ends
  of those.

### 2027-01-02 — The owner has seen the pictures: five answers and two changes, before the review

**Answered by the owner:**

1. The words of the switch are "Age limit: 2 4 7 days".
2. The longest wait ends where the first search stops. Its words change, see A.
3. "Stopped early: 61" moves from the first page of "Details" to "Why not".
4. "Assumed" stays beside the limit.
5. A click on "Use up to 7 days" is remembered, as one on the switch is.

**Changed by the owner:**

- **A. "At least 2 h 36 min" in place of "2 h 36 min, until 11:53",** which can be read as a wait that lasts until
  11:53. Every satellite was looked at in that gap, so it is a real wait, and later ones can be longer. The list has the
  11:53. The engine's number stays as designed. Where a satellite was left out from the start "at least" is not true, and
  "or less" stays.
- **B. When every orbit is too old the card gives the age once,** in "Orbits too old: 5.0 days, limit 4". The line at the
  bottom is then only "Details".

**Found while writing that down,** and now in §2.13:

- With "or less", the moment goes first: "until 11:53: 2 h 37 min or less". Behind the length it could be misread in the
  same way.
- "Or less" needs the next whole minute. The page cuts lengths off, and "2 h 36 min or less" was not true of 2 h 36 min
  41 s. This is so on the page of Phase 3 too.
- "None" and "under a minute" are not true of the whole period once a search stops early. They get the moment in front.
- A record that cannot be read is a satellite that nobody looked at. It now counts as left out from the start.

### 2027-01-02 — Phase 5's review: what changed in the gates and the text

Two rounds with a fresh reviewer, in `specs/reviews/qhw-001.md`. Nothing that the owner decided changed, and no limit.

- **D5, pixels:** "no day" is judged in the dark theme and "no night" in the light one. As it stood, a correct page
  would have failed, because dark glass has the colour of the strip's night.
- **D5, cases:** two were added to the draft's five for a satellite that is left out while all others go to the end, one
  for a wait of "none", and one for a place with no chance at B6's late moment. The texts that it reads are named.
- **D2:** no moment in a reason may be after the limit. **D3:** six cases more, where satellites are left out.
- **D4:** a chosen chance that the limit cuts stays chosen. **B9:** measured once more with 2 days. **B6:** the record that
  cannot be read checks the form of the wait too.
- **The text** now says what stands where no chance was found at all, and what "Next here" says of a satellite that
  nobody looked at.
