# Map data

`world.json` is the map of the page. `prepare.mjs` makes it, and has the address, the version and the
SHA-256 of each file it reads.

| Part | From | Kept |
|---|---|---|
| `land`, `lakes` | Natural Earth 5.1.2, 1:50m | closed outlines, in 0.01 deg; the smallest are left out |
| `borders` | the same | lines |
| `places` | Natural Earth 5.1.2, 1:10m, all 7,342 | name, country, longitude, latitude, rank, plain spelling, time zone |

[Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/) is in the public domain.

A place has a time zone here only where the page's own lookup, `@photostructure/tz-lookup`, gives a
wrong clock: 97 of them. Those zones come from [`geo-tz`](https://github.com/evansiroky/node-geo-tz) 8.1.10, whose borders are
[timezone-boundary-builder](https://github.com/evansiroky/timezone-boundary-builder)'s, © OpenStreetMap contributors,
[ODbL](https://opendatacommons.org/licenses/odbl/). The borders of the lookup are made from the same data.
