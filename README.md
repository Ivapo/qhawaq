# qhawaq

Pick a place on the globe and see which real satellite can image it next, when, and why the
others cannot.

**No code exists yet.** This repository holds the design. The first spec is
accepted: [qhw-001](specs/fleet_opportunities_spec.md).

## What it will do

qhawaq models a fleet of radar imaging satellites: the ICEYE satellites in
[CelesTrak](https://celestrak.org/)'s public list, 64 of them on 2026-12-30. The first
version will run in a browser and:

- show those satellites moving on a globe, from public orbit data;
- take a place you click, and list each satellite's next opportunity to image it, with the
  time, the side it looks to and the incidence angle;
- give a reason for every satellite that has no opportunity;
- show how each number was worked out, from the same values that produced it.

Later versions are planned to cover image quality, simulated radar images and operations.

## What it cannot tell you

The answers are geometry, worked out from public orbits. Whether a satellite is working,
busy or for sale is not public, and qhawaq does not know it. "Can image" means that the
satellite passes at a usable angle, not that an image will be taken.

## How it will be built

A Rust engine, compiled for native and WebAssembly, with a React and TypeScript front end
and a CesiumJS globe. It is also a way to learn the physics, so the geometry is written by
hand and checked against an established library and against real images.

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
- **Base map:** made with [Natural Earth](https://www.naturalearthdata.com/).

## The name

From Quechua *qhaway*, to watch: *qhawaq* is one who watches.

## License

[MIT](LICENSE), for the code and documents. The data above keeps its own terms.
