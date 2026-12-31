# /// script
# requires-python = ">=3.12"
# dependencies = []
# ///
"""Writes down what the engine of Phase 1 answers, for gate B4.

    uv run checks/record.py

Phase 2 adds to the engine and must not change what it says. So its answers to gate A1's questions
were written down before any change, at commit ebdb1f6, and a test holds the engine to them.

The engine has moved on since. To write the file again, check that commit out in a second work
tree and run this script there. It refuses to run on any other engine.
"""

import json
import pathlib
import subprocess

ROOT = pathlib.Path(__file__).resolve().parent.parent
COMMIT = "ebdb1f6"
ENGINE = ["crates/engine/src", "crates/engine/examples", "crates/engine/Cargo.toml", "Cargo.toml", "Cargo.lock"]
LIST = "fixtures/iceye-2026-12-30.json"
START = "2026-12-30T16:00:00Z"
HOURS = 72
OUT = ROOT / "fixtures" / "phase1-record.json"

# Left out of a reason: the limits, which are constants, and the vectors, from which its angles come.
LEFT_OUT = {"quantity", "rule", "limit"}
TIMES = {"time", "elements_epoch", "least_incidence_time"}


def trim(value, key=""):
    if isinstance(value, dict):
        return {
            k: trim(v, k)
            for k, v in value.items()
            if k not in LEFT_OUT and not isinstance(v, list)
        }
    if isinstance(value, float):
        return round(value, 6 if key in TIMES else 9)
    return value


def chance(o):
    """Start, is it cut, end, is it cut, moment shown, incidence, squint, side."""
    shown = o["shown"]
    return [
        round(o["start"]["time"], 6),
        o["start"]["cut"],
        round(o["end"]["time"], 6),
        o["end"]["cut"],
        round(shown["time"], 6),
        round(shown["incidence_deg"], 9),
        round(shown["squint_deg"], 9),
        shown["side"],
    ]


def main():
    changed = subprocess.run(["git", "diff", "--quiet", COMMIT, "--", *ENGINE, LIST], cwd=ROOT)
    if changed.returncode != 0:
        raise SystemExit(f"This is not the engine of {COMMIT}. See the top of this script.")

    places = json.loads((ROOT / "fixtures" / "r1-reference.json").read_text())["targets"]
    command = ["cargo", "run", "-q", "--offline", "--example", "results", "--", LIST, START, str(HOURS)]
    command += [f"{p['latitude']},{p['longitude']}" for p in places]
    text = subprocess.run(command, cwd=ROOT, check=True, capture_output=True, text=True).stdout

    rows = []
    for i, result in enumerate(json.loads(text)):
        for s in result["satellites"]:
            row = {"target": i, "satellite": s["satellite"]["norad_id"]}
            if s["outcome"]["kind"] == "opportunities":
                row["chances"] = [chance(o) for o in s["outcome"]["list"]]
            else:
                row["reason"] = trim(s["outcome"]["reason"])
            rows.append(row)

    count = {
        "chances": sum(len(r.get("chances", [])) for r in rows),
        "reasons": sum("reason" in r for r in rows),
    }
    head = {
        "about": f"What the engine of commit {COMMIT} answers to gate A1's questions, by "
        "checks/record.py. A chance is start, cut, end, cut, moment shown, incidence, squint, side. "
        "Orbits: USSPACECOM, from Space-Track.org, via CelesTrak.",
        "start": START,
        "hours": HOURS,
        "targets": places,
        "count": count,
    }
    lines = ",\n".join(json.dumps(r, separators=(",", ":")) for r in rows)
    OUT.write_text(json.dumps(head, indent=1)[:-2] + ',\n "rows": [\n' + lines + "\n]}\n")
    print(count, "->", OUT.relative_to(ROOT), OUT.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
