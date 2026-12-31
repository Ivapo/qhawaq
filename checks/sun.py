# /// script
# requires-python = ">=3.12"
# dependencies = ["skyfield==1.55", "sgp4==2.27", "numpy==2.6.0", "jplephem==2.24", "certifi==2026.11.20"]
# ///
"""Writes the reference of gate B1, the Sun, with Skyfield and JPL's ephemeris DE421.

    uv run checks/sun.py

DE421 holds the true motion of the planets, fitted to radar and spacecraft. Skyfield adds what an
observer sees: the time that light takes, and the change of direction by the Earth's own motion.
The engine has six short lines in place of all this. The air's bending is left out on both sides.

DE421 is 17 MB. It is fetched once into data/, which git ignores, and looked for there first.
"""

import datetime as dt
import json
import pathlib

import numpy as np
from skyfield.api import Loader, wgs84

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "fixtures" / "sun-reference.json"
SEED = 20261231
CASES = 2_000
DAY = 86_400
HOURS = 72
STEP = 20  # seconds; bisection does the rest
LIMIT = -0.8333
D_LIMIT = 0.02

# Equinoxes and solstices of 2027, UTC.
MOMENTS = [(2027, 3, 20, 20, 25), (2027, 6, 21, 14, 11), (2027, 9, 23, 6, 2), (2027, 12, 22, 2, 42)]
EPOCH = dt.datetime(1970, 1, 1, tzinfo=dt.timezone.utc)

load = Loader(ROOT / "data")
ts = load.timescale(builtin=True)
planets = load("de421.bsp")
EARTH, SUN = planets["earth"], planets["sun"]


def moments(start, seconds):
    """Skyfield times, `seconds` after `start`.

    Counted from that day, and not from 1970. Skyfield knows of the leap seconds in between and
    the clock of the engine, like every computer's, does not: counting from 1970 is 27 s off.
    """
    return ts.utc(start.year, start.month, start.day, start.hour, start.minute, seconds)


def elevation(latitude, longitude, t):
    """The elevation of the Sun's centre, seen from the ground, with no bending by the air."""
    place = EARTH + wgs84.latlon(latitude, longitude)
    return place.at(t).observe(SUN).apparent().altaz()[0].degrees


def random_cases():
    rng = np.random.default_rng(SEED)
    first, last = dt.date(2026, 1, 1).toordinal(), dt.date(2036, 1, 1).toordinal()
    rows = []
    for _ in range(CASES):
        day = dt.datetime.fromordinal(int(rng.integers(first, last))).replace(tzinfo=dt.timezone.utc)
        second = round(float(rng.uniform(0, DAY)), 3)
        # Even over the ground: as many places for each square kilometre.
        latitude = round(float(np.degrees(np.arcsin(rng.uniform(-1, 1)))), 4)
        longitude = round(float(rng.uniform(-180, 180)), 4)
        utc = (day - EPOCH).total_seconds() + second
        seen = float(elevation(latitude, longitude, moments(day, second)))
        rows.append([round(utc, 3), latitude, longitude, round(seen, 6)])
    return rows


def days(place, start, limit, grid, seen):
    """The stretches with the Sun above `limit`, in seconds after `start`."""
    up = seen >= limit
    i = np.nonzero(up[:-1] != up[1:])[0]
    lo, hi = grid[i].astype(float), grid[i + 1].astype(float)
    for _ in range(26):
        if not len(lo):
            break
        middle = (lo + hi) / 2
        same = (elevation(*place, moments(start, middle)) >= limit) == up[i]
        lo, hi = np.where(same, middle, lo), np.where(same, hi, middle)
    cuts = [0.0, *((lo + hi) / 2), float(HOURS * 3600)]
    first = 0 if up[0] else 1
    return [[round(a, 4), round(b, 4)] for a, b in list(zip(cuts[:-1], cuts[1:]))[first::2]]


def main():
    places = json.loads((ROOT / "fixtures" / "r1-reference.json").read_text())["targets"]
    grid = np.arange(0, HOURS * 3600 + 1, STEP)
    periods = []
    for m in MOMENTS:
        start = dt.datetime(*m, tzinfo=dt.timezone.utc)
        t = moments(start, grid)
        for p in places:
            place = (p["latitude"], p["longitude"])
            seen = elevation(*place, t)
            periods.append(
                {
                    "start": (start - EPOCH).total_seconds(),
                    "place": p["name"],
                    "latitude": place[0],
                    "longitude": place[1],
                    "days": days(place, start, LIMIT, grid, seen),
                    "raised": days(place, start, LIMIT + D_LIMIT, grid, seen),
                    "lowered": days(place, start, LIMIT - D_LIMIT, grid, seen),
                }
            )
    head = {
        "about": "The Sun, for gate B1, by checks/sun.py with Skyfield 1.55 and JPL's DE421. A case "
        "is UTC in seconds since 1970, latitude, longitude, elevation. Days are in seconds after "
        "start: with the limit, with it raised by 0.02 deg, and with it lowered by as much.",
        "limit_deg": LIMIT,
        "tolerance_deg": D_LIMIT,
        "hours": HOURS,
    }
    row = lambda r: json.dumps(r, separators=(",", ":"))
    OUT.write_text(
        json.dumps(head, indent=1)[:-2]
        + ',\n "cases": [\n' + ",\n".join(map(row, random_cases()))
        + '\n],\n "periods": [\n' + ",\n".join(map(row, periods)) + "\n]}\n"
    )
    print(CASES, "cases,", len(periods), "periods ->", OUT.relative_to(ROOT), OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
