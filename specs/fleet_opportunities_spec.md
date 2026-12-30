---
id: qhw-001
title: fleet-opportunities
note: >
  The live ICEYE fleet on a globe in the browser; click a place and get each satellite's
  next opportunity to image it, or the reason it has none, with the working shown.
status: draft
last_updated: 2026-12-30

phases:
  - name: "Phase 1 — the live fleet and its imaging opportunities"
    reviewed: null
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

 NEXT OPPORTUNITIES (UTC)              look    incidence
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
  ellipsoid's vertical. The target is on the ellipsoid, height 0. A real height moves the
  answer; the model page states by how much.
- **Both ranges are shown, graded.** The glossary says that images outside the quality
  range "are not intended to meet the product specifications". So 5 to 45 decides whether
  there is an opportunity, and 20 to 40 decides its label. An opportunity is labelled
  "quality range" when any moment of it is inside 20 to 40.
- **Start and end** are the moments the first and last limit is crossed. One pass can hold
  two opportunities, when it is too steep in the middle.
- **The moment shown** is the one with the least squint, taken within the quality range if
  the opportunity has one. Incidence and side are those at that moment.
- **No minimum length.** The limits apply to the centre of an image, so a short window is
  still valid. Spot typically collects for 10 s (published); the length is shown so that a
  reader can judge.
- **Look side** is left or right of the direction of motion over the ground. The pages read
  do not say that both are possible. The open images do: of 728, 367 look left and 361
  right, and 28 of the 35 satellites in them have done both (checked).
- **Squint** is the angle, in the satellite's horizontal plane and with Earth-fixed
  velocity, between the line of sight and the broadside direction. **The definition is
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
shape. `checks/` runs it on one frozen copy of the fleet's elements for six targets over
72 h, and writes every opportunity to a file. It is an independent implementation, not an
independent orbit: it takes the same elements, so it cannot show that the elements are good.

**R2 — is the prediction right?** Reference: ICEYE's own orbit states. The metadata of each
open image holds 50 of them, marked "precise" for 715 of the 728 images (checked). For a
set of real images, take elements published **before** the image and predict forward to it,
then compare with where the satellite really was.

**R3 — does a real image fall inside an opportunity we would have shown?** The same images
and elements, asked the page's own question for that satellite and that place.

R3 is one-sided. It can show that qhawaq misses opportunities that were used. It cannot
show that every opportunity listed was usable, which is §2.3's limit.

**The data for R2 and R3.** Images from November 2025 (158, of which 147 Spot or Dwell, 35
of those squinted more than 5 deg) and from August and September 2026 (186, of which 129
Spot or Dwell). CelesTrak's current list cannot serve: it holds only today's elements. Its
[request form](https://celestrak.org/NORAD/archives/request.php) sends past ones by email,
for up to 100 satellites and 20,000 records a request. It asks for a name, an email address
and a CAPTCHA, so the owner submits it: two requests, one per period (OQ-1).

**Tolerances, and where each comes from:**

| Compared | Tolerance | Reason |
|---|---|---|
| R1, moment of closest approach | 0.1 s | §2.6's simple frame change is within 45 m of Skyfield over 72 h (checked, four satellites), about 0.006 s of motion. The rest is margin |
| R1, incidence at that moment | 0.01 deg | 45 m at 600 km is 0.004 deg |
| R1, start and end | 1 s, for windows of 3 s or more | When a pass only grazes a limit, small angles move the crossing a lot: 0.004 deg moves each end of a 3 s window by about 0.5 s, and of a shorter one by more (worked out, at 800 km) |
| R2, timing, elements 3 to 4 days old | 2 s for 95% | See below. 2 s is about 15 km along the orbit |
| R3, image centre inside the window | 2 s either side | Same as R2 |

A [2026 study](https://arxiv.org/abs/2611.29531) of ICEYE-X36's public elements gives a
95th-percentile error of 1.0 km after 1 day, 5.5 km after 3 and 32 km after 7. Those figures
come from a period with no manoeuvres (its Table 2), so they leave out what a manoeuvre
does to a prediction (OQ-8). It compares elements with later elements, not with a precise
orbit. R2 does the comparison it could not.

### 2.5 Orbit data

**Decision: the browser asks CelesTrak directly, at most once every 6 hours, and keeps the
answer.** No server, no key.

- URL: `https://celestrak.org/NORAD/elements/gp.php?NAME=ICEYE&FORMAT=json`. 27 KB for 64
  satellites, with `access-control-allow-origin: *` (checked). JSON rather than TLE, because
  new objects have six-digit catalogue numbers, which TLE cannot carry.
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
  of an opportunity.
- With a stale snapshot, every satellite reaches that limit. The page then says that its
  orbit data is too old and lists nothing.
- The fleet includes satellites much lower than X36, where drag makes elements age faster.
  One limit for all is **assumed** (OQ-7).

### 2.6 By hand, or from a crate

| Part | Choice | Reason |
|---|---|---|
| Orbit model (SGP4) | crate `sgp4` 2.4, MIT | A long published recipe that must match its reference exactly. Copying it teaches little |
| Time scales | by hand | UTC to Julian date to sidereal angle: small, and the root of every frame error |
| Frame change, TEME to Earth-fixed | by hand | One rotation by sidereal angle (IAU 1982) |
| Earth shape, WGS84 | by hand | Latitude and longitude to a vector, and the local vertical |
| Incidence, side, squint | by hand | The heart of the project |
| Search for opportunities | by hand | Find closest approaches, then the limit crossings around each |

**Two simplifications, measured.** UT1 is taken as UTC, and polar motion is ignored. Over
72 h the result stays within 45 m of Skyfield, which corrects UT1 (checked, four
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
| 4 | It passes, but always too far to the side | The pass that came nearest: time, incidence, and the 45 deg limit |
| 5 | It passes, but only too steeply | The same, with the 5 deg limit |
| 6 | It passes within the incidence limits, but only beyond the squint limit | The same, with the squint |

- If elements age out part way, the search stops there and the result says how far it went.
- For 4 to 6, the nearest pass is the one that missed its limit by the least, and its row
  decides between them.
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
- **Credit line:** "Made with Natural Earth. Orbits: CelesTrak." CesiumJS's own credit
  stays as it comes.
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

- **OQ-1** — Past orbit elements for R2 and R3. *(needs-input: the owner; **blocks gates A2
  and A3**)* Two parts:
  1. The owner submits two CelesTrak requests in JSON: November 2025 and August to
     September 2026, each starting 5 days early, for the satellites in the open images of
     that period:
     - 2025-10-27 to 2025-11-30, 15 satellites: 43800 48918 56963 58288 58302 59100 62384
       62389 62698 62707 63255 63258 64572 64574 64581.
     - 2026-07-27 to 2026-09-30, 20 satellites: 43800 46496 58288 58302 59100 62384 62389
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
  R2)* Its images do include low satellites: 34 of the 344 were taken from under 500 km
  (OQ-8).
- **OQ-8** — How does gate A2 treat satellites that manoeuvred, and low ones? *(design call:
  **the review settles it before any build**; A2 is unchanged until then)*
  - The 2 s limit rests on one satellite in a period without manoeuvres (§2.4). A2 counts
    every image with a precise orbit, so a satellite that manoeuvred between its elements
    and the image counts as a miss.
  - Drag is stronger lower down. 34 of the 344 images were taken from under 500 km: 19 of
    158 in November 2025 and 15 of 186 in August and September 2026 (checked, from the orbit
    states, minus a 6371 km radius). Among the 333 with a precise orbit, which are the ones
    A2 uses, it is 32.
  - The choices: A2 counts these images as it does now; or reports them apart; or detects
    manoeuvres by a rule fixed in advance.

## 4. Implementation phases

One phase is specified here. Work on image geometry and quality, a first simulated radar
image, operations, and real scenes is expected later, and is not designed here.

### Phase 1 — the live fleet and its imaging opportunities

*Produces the observable: yes, the whole of it.*

**Scope.** §2.1 to §2.9, and nothing from §1.1.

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
- `checks/reference.py`: writes R1's reference file. Its dependencies are pinned in the
  script.
- `docs/models/`: the four pages of §2.8.
- Fixtures: the frozen fleet list, R1's reference, and for R2 and R3 the image fields used
  (time, place, side, incidence, squint, orbit states) with ICEYE's credit beside them, and
  the elements used. Every file of elements, the built-in snapshot included, has
  Space-Track (USSPACECOM) and CelesTrak cited beside it. Under 10 MB in all.

**Predictions**, written before any build. Each is recorded as held or not at close-out.

- **PR1** — Every R1 opportunity matches, with none on one side only except windows shorter
  than 3 s.
- **PR2** — Against ICEYE's precise orbits, 95% of timing errors are under 0.5 s with
  elements 1 to 2 days old, and under 2 s with elements 3 to 4 days old.
- **PR3** — At least 95% of real Spot and Dwell images fall inside a predicted opportunity.
  Most of the misses are satellites that manoeuvred in between.
- **PR4** — A 72 h search of the whole fleet for one target takes under 1 s in the browser
  on the build machine.
- **PR5** — Native and WebAssembly results agree to 1 ms and 1e-6 deg.

**Exit gate.** All of A and M pass, and PR4's time is recorded. No automated test uses the
network.

*A — automated:*

- **A1 calculation (R1).** For the frozen list, six targets (Quito, Cape Town, Helsinki,
  Longyearbyen, Suva, the South Pole) and 72 h, the engine and the reference give the same
  opportunities, paired by satellite and time, with the same side, within §2.4's
  tolerances. An unpaired one fails. Windows under 3 s are exempt from both rules, and are
  counted and printed; more than 1% of them fails. Apart from those, the satellites with no
  opportunity are the same on both sides.
- **A2 prediction (R2).** For each image of the two periods whose orbit is "precise", with
  the newest elements at least 24 h older than the image and again with the newest at least
  72 h older: the timing error along the orbit is under 2 s for 95% in the 72 h set. Median,
  95th percentile and largest are printed for both sets, along and across the orbit.
- **A3 real images (R3).** For each Spot or Dwell image of those periods, with both element
  sets: at least 95% have their centre time inside a predicted opportunity for that
  satellite and place, widened by 2 s, on the right side. Images ICEYE lists outside 5 to
  45 deg are left out and counted. Every miss is listed with its numbers. The place is the
  image's centre at its stated height.
- **A4 the checks can fail.** The same code must fail A1 with the Earth's rotation rate
  changed by 0.1%, must fail A1 with left and right swapped, and must fail A3 with every
  image's time moved by 10 minutes.
- **A5 reasons and working.** A test for each reason of §2.7, with elements or a target
  built to cause it. Over all of A1's results: every opportunity's checks pass, every
  rejection has a failing check, and incidence recomputed from the vectors carried equals
  the incidence carried.
- **A6 in a real browser**, driven by Playwright on the built page with the frozen list, a
  fixed clock and CelesTrak replaced by a stub: typing a target gives the same satellites,
  times and angles as the native engine; a click on the globe sets a target; clicking a row
  moves the clock; the sentence of §2.3 is visible with no target, with results and with no
  results; the credit line is visible; and no request goes to any host but the page's own
  and the stub.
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
