# qhawaq

Pick a place on the map and see which real satellite can image it next, when, and why the
others cannot.

**It is built and runs locally; there is no public site yet.** Its calculation agrees with an established
library. All 276 real images it was tried on fall inside an opportunity it would have shown. Its
times are less exact than was aimed for, so [that check failed](docs/models/orbit.md#the-prediction-gate-failed),
and a time that is chosen on the page says how good it is.
The design is in [qhw-001](specs/fleet_opportunities_spec.md).

## What it does

qhawaq models a fleet of radar imaging satellites: the ICEYE satellites in
[CelesTrak](https://celestrak.org/)'s public list, 64 of them on 2026-12-30. It runs in a
browser and:

- shows those satellites moving on a map with day and night, from public orbit data;
- takes a place by a click, a name or its coordinates, and lists every chance to image it in the
  next 24, 48 or 72 hours, by day or at night, with its quality;
- plays a chance: the satellite comes, and the place is lit while the satellite can see it;
- draws the ground that a satellite can image at any moment;
- gives a reason for every satellite that has no chance;
- says how far off its times can be, measured on real images;
- shows how each number was worked out, from the same values that produced it.

It works by keyboard, and in a dark and a light theme. It also has a layout for a phone. That
layout passes its automated tests, in a browser set to the size of a phone's screen, but nobody has
tried it on a real phone yet.

Later versions are planned to cover image quality, simulated radar images and operations.

## What it cannot tell you

Geometry from public orbits. Not known: whether a satellite is working, busy or for sale. That
is not public. "Can image" means that the satellite passes at a usable angle, not that an image
will be taken.

## Run it

You need Rust with the `wasm32-unknown-unknown` target, `wasm-pack` and Node 24.

```sh
npm --prefix web install      # once
npm --prefix web start        # builds the engine and the page, and opens it
npm --prefix web run phone    # the same, for a phone in your own network
```

The page asks CelesTrak for orbits at most once every 6 hours and keeps the answer in your browser.

## How it is built

A Rust engine, compiled for native and WebAssembly, with a React and TypeScript front end.
The map is drawn by hand on a canvas, without a map library. It is also a way to learn the physics, so the geometry is written by
hand and checked against an established library and against real images.

- `crates/engine`: the physics. Start at `src/lib.rs`, which says in which order to read it.
- `crates/wasm`: the binding for the browser.
- `web`: the page. `web/map-data`: its map, and the script that makes it.
- [`docs/models`](docs/models): each model with its equation, its limits and its check.
- `checks`: the scripts that make the reference data. `fixtures`: that data.

```sh
cargo test                                             # the engine, against its reference
node --test crates/wasm/tests/native_vs_wasm.mjs       # native against WebAssembly
npm --prefix web test                                  # the built page, in a browser
```

## Independent project

qhawaq is an independent project. It is not affiliated with, endorsed by or supported by
ICEYE. ICEYE is named as the operator of the fleet being modelled and as the source of
public data.

## Data and credits

- **Orbits:** general perturbations data from USSPACECOM, published on
  [Space-Track](https://www.space-track.org/) and distributed by
  [CelesTrak](https://celestrak.org/).
- **Image metadata**, used to check the geometry: ICEYE Open Data, © ICEYE,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), from the
  [AWS Registry of Open Data](https://registry.opendata.aws/iceye-opendata/).
- **Kp index**, quoted in one model page: [GFZ](https://kp.gfz.de/), CC BY 4.0.
- **Map:** made with [Natural Earth](https://www.naturalearthdata.com/).
- **Time zones:** borders from
  [timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder),
  © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors,
  [ODbL](https://opendatacommons.org/licenses/odbl/).
- **Typeface:** [B612](https://github.com/polarsys/b612), SIL Open Font License 1.1.

## The name

From Quechua *qhaway*, to watch: *qhawaq* is one who watches.

## License

[MIT](LICENSE), for the code and documents. The data above keeps its own terms.
