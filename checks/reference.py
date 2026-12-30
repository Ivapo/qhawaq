# /// script
# requires-python = ">=3.12"
# dependencies = ["skyfield==1.55", "sgp4==2.27", "numpy==2.6.0", "jplephem==2.24", "certifi==2026.11.20"]
# ///
"""Writes the reference windows of gate A1 (R1 in the spec), with Skyfield.

    uv run checks/reference.py

Skyfield runs the official C++ SGP4 and has its own time scales, frames and Earth shape. This
script shares no code and no method with the engine: it looks at every second of the 72 hours,
where the engine looks for turning points. It takes the same elements, so it can show that the
calculation is right. It cannot show that the elements are.

Every window is written three times: with the limits as they are, with every limit tightened by
the tolerance, and with every limit loosened by it. The engine's windows must hold the tightened
ones and stay inside the loosened ones.
"""

import concurrent.futures
import datetime as dt
import functools
import json
import pathlib

import numpy as np
from skyfield.api import EarthSatellite, load, wgs84
from skyfield.framelib import itrs

ROOT = pathlib.Path(__file__).resolve().parent.parent
ELEMENTS = ROOT / "fixtures" / "iceye-2026-12-30.json"
OUT = ROOT / "fixtures" / "r1-reference.json"

START = dt.datetime(2026, 12, 30, 16, tzinfo=dt.timezone.utc)
HOURS = 72
MARGIN = 900  # seconds beyond both ends, for closest approaches that lie outside
CHUNK = 10_000  # Skyfield's nutation needs memory in proportion to the number of moments

TARGETS = [
    ("Quito", -0.2, -78.5),
    ("Cape Town", -33.9, 18.4),
    ("Helsinki", 60.17, 24.94),
    ("Longyearbyen", 78.2, 15.6),
    ("Suva", -18.1, 178.4),
    ("South Pole", -90.0, 0.0),
]
INCIDENCE = (5.0, 45.0)
SQUINT = 45.0
D_INCIDENCE, D_SQUINT = 0.01, 0.1
VARIANTS = {
    "nominal": (*INCIDENCE, SQUINT),
    "tight": (INCIDENCE[0] + D_INCIDENCE, INCIDENCE[1] - D_INCIDENCE, SQUINT - D_SQUINT),
    "loose": (INCIDENCE[0] - D_INCIDENCE, INCIDENCE[1] + D_INCIDENCE, SQUINT + D_SQUINT),
}

ts = load.timescale(builtin=True)


def moments(seconds):
    """Skyfield times, for seconds since the start of the period. No leap second lies near."""
    return ts.utc(START.year, START.month, START.day, START.hour, START.minute, seconds)


def fixed(satellite, t):
    """Earth-fixed position (km) and velocity (km/s), as arrays of rows."""
    p, v = satellite.at(t).frame_xyz_and_velocity(itrs)
    return p.km.T, v.km_per_s.T


def norm(a):
    return np.sqrt((a * a).sum(-1))


GROUND = np.array([wgs84.latlon(la, lo).itrs_xyz.km for _, la, lo in TARGETS])
LAT = np.radians([la for _, la, _ in TARGETS])
LON = np.radians([lo for _, _, lo in TARGETS])
UP = np.stack([np.cos(LAT) * np.cos(LON), np.cos(LAT) * np.sin(LON), np.sin(LAT)], 1)


def angles(p, v, k):
    """Incidence, squint (deg, forward positive), right-hand side, range (km), range rate.

    `k` is the index of the target: one number, or one for each row.
    """
    away = p - GROUND[k]
    r = norm(away)
    cos_inc = (away * UP[k]).sum(-1) / r
    sin_inc = norm(np.cross(away, UP[k])) / r
    inc = np.degrees(np.arctan2(sin_inc, cos_inc))
    # Take the vertical part (towards the Earth's centre) out of the velocity and of the line of
    # sight. What is left of both is level, and squint is the angle between line and broadside.
    z = p / norm(p)[:, None]
    level_v = v - z * (v * z).sum(-1)[:, None]
    level_l = -away + z * (away * z).sum(-1)[:, None]
    along = (level_l * level_v).sum(-1) / norm(level_v)
    # (velocity x line) points down for a target on the right.
    turn = (np.cross(level_v, level_l) * z).sum(-1)
    across = np.sqrt(np.maximum((level_l * level_l).sum(-1) - along**2, 0))
    squint = np.degrees(np.arctan2(along, across))
    return inc, squint, turn < 0, r, (away * v).sum(-1) / r


def refine(satellite, lo, hi, k, value):
    """Bisects many brackets at once, to 1e-7 s. `value(inc, squint, rate)` changes sign once."""
    lo, hi = lo.astype(float), hi.astype(float)

    def positive(x):
        inc, sq, _, _, rate = angles(*fixed(satellite, moments(x)), k)
        return value(inc, sq, rate) > 0

    if not len(lo):
        return lo
    left = positive(lo)
    for _ in range(24):
        mid = (lo + hi) / 2
        same = positive(mid) == left
        lo, hi = np.where(same, mid, lo), np.where(same, hi, mid)
    return (lo + hi) / 2


@functools.cache
def every_second():
    """The grid of seconds, and its Skyfield times. Each process makes them once."""
    grid = np.arange(-MARGIN, HOURS * 3600 + MARGIN + 1)
    return grid, [moments(grid[i : i + CHUNK]) for i in range(0, len(grid), CHUNK)]


def one_satellite(record):
    end = HOURS * 3600
    grid, chunks = every_second()
    rows, count = [], dict.fromkeys(VARIANTS, 0)
    satellite = EarthSatellite.from_omm(ts, record)
    parts = [fixed(satellite, t) for t in chunks]
    p, v = (np.concatenate(x) for x in zip(*parts))

    # Every place where an angle crosses a level, for all targets and all three variants.
    lo, hi, target, quantity, level = [], [], [], [], []
    views = []

    def crossings(times, x, near, q, lev, k):
        i = np.nonzero(((x[:-1] > lev) != (x[1:] > lev)) & near)[0]
        lo.extend(times[i])
        hi.extend(times[i + 1])
        target.extend([k] * len(i))
        quantity.extend([q] * len(i))
        level.extend([lev] * len(i))

    for k in range(len(TARGETS)):
        inc, sq, _, r, rate = angles(p, v, k)
        views.append((r, rate))
        near = inc[:-1] < 60
        # A pass can dip under a limit and come back within a second, and the grid steps over it.
        # So where a pass is least steep within 0.02 deg of a limit, look every 0.01 s instead.
        least = np.nonzero((inc[1:-1] < inc[:-2]) & (inc[1:-1] <= inc[2:]))[0] + 1
        limits = np.array([x for a, b, _ in VARIANTS.values() for x in (a, b)])
        grazing = [i for i in least if np.abs(inc[i] - limits).min() < 0.02]
        coarse = near.copy()
        fine = []
        for i in grazing:
            coarse[i - 2 : i + 2] = False
            times = grid[i - 2] + np.arange(401) / 100
            fine.append((times, angles(*fixed(satellite, moments(times)), k)[0]))
        for a, b, s in VARIANTS.values():
            for lev in (a, b):
                crossings(grid, inc, coarse, 0, lev, k)
                for times, x in fine:
                    crossings(times, x, True, 0, lev, k)
            for lev in (s, -s):
                crossings(grid, sq, near, 1, lev, k)
    lo, hi, target = np.array(lo, float), np.array(hi, float), np.array(target, int)
    quantity, level = np.array(quantity, int), np.array(level, float)
    found = refine(
        satellite, lo, hi, target,
        lambda inc, sq, rate: np.where(quantity == 0, inc, sq) - level,
    )

    for k in range(len(TARGETS)):
        row = {"satellite": record["NORAD_CAT_ID"], "target": k}
        for name, (a, b, s) in VARIANTS.items():
            mine = (target == k) & (
                ((quantity == 0) & ((level == a) | (level == b)))
                | ((quantity == 1) & (np.abs(level) == s))
            )
            cuts = np.sort(found[mine])
            cuts = np.concatenate([[0.0], cuts[(cuts > 0) & (cuts < end)], [float(end)]])
            inc, sq, *_ = angles(*fixed(satellite, moments((cuts[:-1] + cuts[1:]) / 2)), k)
            inside = (inc >= a) & (inc <= b) & (np.abs(sq) <= s)
            windows = []
            for i in np.nonzero(inside)[0]:
                if windows and windows[-1][1] == cuts[i]:
                    windows[-1][1] = cuts[i + 1]
                else:
                    windows.append([cuts[i], cuts[i + 1]])
            count[name] += len(windows)
            if name != "nominal":
                row[name] = [[round(x, 6) for x in w] for w in windows]
                continue
            row[name] = describe(satellite, k, windows, grid, *views[k])
        if any(row[n] for n in VARIANTS):
            rows.append(row)
    return rows, count


def main():
    elements = json.loads(ELEMENTS.read_text())
    rows, count = [], dict.fromkeys(VARIANTS, 0)
    with concurrent.futures.ProcessPoolExecutor(4) as pool:
        for mine, n in pool.map(one_satellite, elements):
            rows += mine
            count = {k: count[k] + n[k] for k in count}
            print(".", end="", flush=True)
    print()

    head = {
        "about": "Reference windows for gate A1, made by checks/reference.py with Skyfield 1.55. "
        "Times are seconds since start. Orbits: USSPACECOM, from Space-Track.org, via CelesTrak.",
        "start": START.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "hours": HOURS,
        "tolerance_deg": {"incidence": D_INCIDENCE, "squint": D_SQUINT},
        "targets": [{"name": n, "latitude": la, "longitude": lo} for n, la, lo in TARGETS],
        "count": count,
    }
    lines = ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows)
    OUT.write_text(json.dumps(head, indent=1)[:-2] + ',\n "rows": [\n' + lines + "\n]}\n")
    print(count, "->", OUT.relative_to(ROOT), OUT.stat().st_size, "bytes")


def describe(satellite, k, windows, grid, r, rate):
    """The angles at both ends of each window, and its pass's closest approach."""
    if not windows:
        return []
    w = np.array(windows)
    lo = []
    for start, stop in windows:
        near = np.abs(grid - (start + stop) / 2) <= MARGIN
        near[-1] = False
        turns = np.nonzero((rate[:-1] < 0) & (rate[1:] >= 0) & near[:-1])[0]
        assert len(turns) == 1, "one closest approach for each window"
        lo.append(grid[turns[0]])
    lo = np.array(lo, float)
    closest = refine(satellite, lo, lo + 1, k, lambda inc, sq, rate: rate)
    at = [angles(*fixed(satellite, moments(x)), k) for x in (w[:, 0], w[:, 1], closest)]
    out = []
    for i in range(len(w)):
        ends = [
            {
                "time": round(float(w[i, e]), 6),
                "incidence": round(float(at[e][0][i]), 7),
                "squint": round(float(at[e][1][i]), 7),
                "side": "right" if at[e][2][i] else "left",
            }
            for e in (0, 1)
        ]
        closest_i = {"time": round(float(closest[i]), 6), "incidence": round(float(at[2][0][i]), 7)}
        out.append({"start": ends[0], "end": ends[1], "closest": closest_i})
    return out


if __name__ == "__main__":
    main()
