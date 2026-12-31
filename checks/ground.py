# /// script
# requires-python = ">=3.12"
# dependencies = ["skyfield==1.55", "sgp4==2.27", "numpy==2.6.0", "jplephem==2.24", "certifi==2026.11.20", "geographiclib==2.2.1"]
# ///
"""Writes the reference of gates B2 and B13: points below satellites, and distances on the ground.

    uv run checks/ground.py

- Skyfield says over which latitude and longitude each satellite of the frozen list stands, and how
  high, at 32 random moments each. It has its own orbit code, time, frames and Earth shape.
- GeographicLib gives the shortest way over the ellipsoid between two places, good to a few
  nanometres. The engine's way is over a round Earth.
"""

import datetime as dt
import json
import pathlib

import numpy as np
from geographiclib.geodesic import Geodesic
from skyfield.api import EarthSatellite, load, wgs84

ROOT = pathlib.Path(__file__).resolve().parent.parent
ELEMENTS = ROOT / "fixtures" / "iceye-2026-12-30.json"
OUT = ROOT / "fixtures" / "ground-reference.json"
SEED = 20261231
START = dt.datetime(2026, 12, 30, 16, tzinfo=dt.timezone.utc)
HOURS = 72
MOMENTS = 32
PAIRS = 200
FARTHEST_KM = 3_000

ts = load.timescale(builtin=True)


def points(rng):
    """Satellite, seconds after the start, latitude, longitude, height in km."""
    rows = []
    for record in json.loads(ELEMENTS.read_text()):
        satellite = EarthSatellite.from_omm(ts, record)
        seconds = np.sort(np.round(rng.uniform(0, HOURS * 3600, MOMENTS), 3))
        # No leap second lies in or near the period.
        t = ts.utc(START.year, START.month, START.day, START.hour, START.minute, seconds)
        below = wgs84.geographic_position_of(satellite.at(t))
        for s, la, lo, h in zip(
            seconds, below.latitude.degrees, below.longitude.degrees, below.elevation.km
        ):
            rows.append(
                [record["NORAD_CAT_ID"], float(s), round(float(la), 7), round(float(lo), 7), round(float(h), 6)]
            )
    return rows


def distances(rng):
    """Latitude and longitude of two places, and the way between them in km."""
    rows = []
    for _ in range(PAIRS):
        latitude = float(np.degrees(np.arcsin(rng.uniform(-1, 1))))
        longitude = float(rng.uniform(-180, 180))
        heading, way = float(rng.uniform(0, 360)), float(rng.uniform(1, FARTHEST_KM))
        there = Geodesic.WGS84.Direct(latitude, longitude, heading, way * 1000)
        pair = [round(x, 6) for x in (latitude, longitude, there["lat2"], there["lon2"])]
        rows.append([*pair, round(Geodesic.WGS84.Inverse(*pair)["s12"] / 1000, 6)])
    return rows


def main():
    rng = np.random.default_rng(SEED)
    head = {
        "about": "For gates B2 and B13, by checks/ground.py. A point is satellite, seconds after "
        "start, latitude, longitude and height in km below it, by Skyfield 1.55. A distance is two "
        "places and the way between them in km, by GeographicLib 2.2.1. Orbits: USSPACECOM, from "
        "Space-Track.org, via CelesTrak.",
        "start": START.strftime("%Y-%m-%dT%H:%M:%SZ"),
    }
    row = lambda r: json.dumps(r, separators=(",", ":"))
    below, ways = points(rng), distances(rng)
    OUT.write_text(
        json.dumps(head, indent=1)[:-2]
        + ',\n "points": [\n' + ",\n".join(map(row, below))
        + '\n],\n "distances": [\n' + ",\n".join(map(row, ways)) + "\n]}\n"
    )
    print(len(below), "points,", len(ways), "distances ->", OUT.relative_to(ROOT), OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
