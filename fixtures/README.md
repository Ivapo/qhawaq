# Fixtures

Frozen data that the tests read. None of it is fetched again.

| File | What it is | Source and terms |
|---|---|---|
| `iceye-2026-12-30.json` | Orbit elements of the 64 ICEYE satellites in CelesTrak's list, fetched on 2026-12-30 at 15:36:39 UTC. SHA-256 `00ca2ae618058ad572aacf0abcc1cd0db7bbfa85995347396732f3d6dc1e3b6d` | Orbits: USSPACECOM, from [Space-Track.org](https://www.space-track.org/), via [CelesTrak](https://celestrak.org/) |
| `r1-reference.json` | Windows worked out from that list with Skyfield, by `checks/reference.py`. The reference of gate A1 | Made by this project from the file above |
| `images.json` | Fields from the metadata of 344 open images: time, place, side, angles and one orbit state each, by `checks/images.py`. No pixels | ICEYE Open Data, © ICEYE, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Fields were chosen and renamed |
| `past-elements.json` | 3,952 sets of orbit elements around those images, for gates A2 and A3, by `checks/images.py elements` | Orbits: USSPACECOM, from Space-Track.org, via CelesTrak |
| `phase1-record.json` | What the engine of commit `ebdb1f6` answers to gate A1's questions, by `checks/record.py`. Gate B4 holds later engines to it | Made by this project from the list above |
| `sun-reference.json` | The Sun over 2,000 random places and moments, and the days of six places around each equinox and solstice of 2027, worked out with Skyfield and JPL's ephemeris DE421, by `checks/sun.py`. The reference of gate B1 | Made by this project. [DE421](https://ssd.jpl.nasa.gov/planets/eph_export.html): NASA/JPL |
| `ground-reference.json` | Points below the 64 satellites at 32 random moments each, by Skyfield, and the way between 200 pairs of places, by GeographicLib, from `checks/ground.py`. For gates B2 and B13 | Made by this project from the list above |

Space-Track gives blanket approval to pass its elements on, on condition that it is cited.
