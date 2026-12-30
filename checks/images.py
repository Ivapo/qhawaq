# /// script
# requires-python = ">=3.12"
# dependencies = []
# ///
"""Writes the fixtures of gates A2 and A3 (R2 and R3 in the spec).

    uv run checks/images.py            the images, from data/meta/*.json
    uv run checks/images.py elements   the past elements, from data/celestrak-*/*.json

data/meta/ holds the metadata file of each open image: the `.json` beside the image under `data/` in
ICEYE's open bucket, https://iceye-open-data-catalog.s3.us-west-2.amazonaws.com/. No pixels.

The past elements come from CelesTrak's request form, by email, as JSON. Each request has a folder
of its own, data/celestrak-2025-11/ and data/celestrak-2026-08/, because the files in both have the
same names. This script only copies what the gates need. It judges nothing: which set is
used, and what counts as a manoeuvre, is decided in crates/engine/tests/common/.
"""

import datetime as dt
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
DATA, FIXTURES = ROOT / "data", ROOT / "fixtures"
PERIODS = (("2025-11-01", "2025-12-01"), ("2026-08-01", "2026-10-01"))
# In no current list: it re-entered on 2026-06-30 (CelesTrak SATCAT).
GONE = {"ICEYE-X11": 48918}
# What SGP4 needs, and the name of the satellite.
COLUMNS = (
    "NORAD_CAT_ID EPOCH MEAN_MOTION ECCENTRICITY INCLINATION RA_OF_ASC_NODE ARG_OF_PERICENTER "
    "MEAN_ANOMALY BSTAR MEAN_MOTION_DOT MEAN_MOTION_DDOT"
).split()


def when(text):
    moment = dt.datetime.fromisoformat(text.replace("Z", "+00:00"))
    return moment if moment.tzinfo else moment.replace(tzinfo=dt.timezone.utc)


def write(path, head, key, rows):
    lines = ",\n".join(json.dumps(r, separators=(",", ":"), ensure_ascii=False) for r in rows)
    text = json.dumps(head, indent=1, ensure_ascii=False)[:-2]
    path.write_text(f'{text},\n "{key}": [\n{lines}\n]}}\n')
    print(f"{len(rows)} {key} -> {path.relative_to(ROOT)}, {path.stat().st_size} bytes")


def images():
    fleet = json.loads((FIXTURES / "iceye-2026-12-30.json").read_text())
    number = {s["OBJECT_NAME"]: s["NORAD_CAT_ID"] for s in fleet} | GONE
    rows = []
    for path in sorted((DATA / "meta").glob("*.json")):
        p = json.loads(path.read_text())["properties"]
        if not any(a <= p["datetime"][:10] < b for a, b in PERIODS):
            continue
        centre = when(p["datetime"])
        state = min(p["iceye:orbit_states"], key=lambda s: abs(when(s["time"]) - centre))
        rows.append({
            "name": path.stem,
            "norad_id": number[p["platform"]],
            "time": p["datetime"],
            "mode": p["iceye:processing_mode"],
            "latitude": p["proj:centroid"]["lat"],
            "longitude": p["proj:centroid"]["lon"],
            "height_m": p.get("iceye:average_scene_height") or 0,
            "side": p["sar:observation_direction"],
            "incidence_deg": p["view:incidence_angle"],
            "squint_deg": p["iceye:squint_angle"],
            "orbit_precision": p["iceye:orbit_precision"],
            "state_time": state["time"],
            "position_m": state["position"],
            "velocity_m_s": state["velocity"],
        })
    head = {
        "about": "Fields of the metadata of ICEYE's open images, November 2025 and August to "
        "September 2026, chosen and renamed by checks/images.py. The orbit state is the one "
        "nearest the centre time. ICEYE's squint is positive backward.",
        "credit": "ICEYE Open Data, © ICEYE, CC BY 4.0, "
        "https://creativecommons.org/licenses/by/4.0/",
    }
    write(FIXTURES / "images.json", head, "images", rows)
    return rows


def elements():
    taken = {}
    for image in images():
        taken.setdefault(image["norad_id"], []).append(when(image["time"]))
    before, after = dt.timedelta(days=10), dt.timedelta(days=3)
    rows = []
    for path in sorted(DATA.glob("celestrak-*/*.json")):
        records = json.loads(path.read_text())
        kept = [
            [r[c] for c in COLUMNS]
            for r in records
            if any(
                t - before <= when(r["EPOCH"]) <= t + after
                for t in taken.get(int(r["NORAD_CAT_ID"]), [])
            )
        ]
        print(f"{path.parent.name}/{path.name}: {len(records)} sets, {len(kept)} kept")
        rows += kept
    if not rows:
        sys.exit("No past elements in data/celestrak-*/. They come from CelesTrak by email (OQ-1).")
    head = {
        "about": "Past orbit elements of the satellites in images.json, from 10 days before each "
        "image to 3 days after it, in the order of the files.",
        "credit": "Orbits: USSPACECOM, from Space-Track.org, via CelesTrak.",
        "columns": COLUMNS,
    }
    write(FIXTURES / "past-elements.json", head, "rows", rows)


if __name__ == "__main__":
    elements() if sys.argv[1:] == ["elements"] else images()
