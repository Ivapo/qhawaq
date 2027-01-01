// The panel: facts about the answer, about a satellite, or about the page. One at a time, in one place.

import type { ReactNode } from "react";

import { Details } from "./Details";
import type { Utc } from "./engine";
import { kilometres, nextHere, tens } from "./facts";
import { date, minute } from "./format";
import { type Live, now, useLive } from "./live";
import { Fact, Panel, Part } from "./Panel";

export function Panels({ live }: { live: Live }) {
  const panel = useLive(live, (l) => l.panel);
  const followed = useLive(live, (l) => l.followed);
  if (panel === "about") return <About key="about" live={live} />;
  if (panel === "details") return <Details key="details" live={live} />;
  if (panel === "satellite" && followed !== null) return <Satellite key={followed} live={live} index={followed} />;
  return null;
}

// ---- A satellite ----

function Satellite({ live, index }: { live: Live; index: number }) {
  const height = useLive(live, (l) => {
    const reach = l.reach();
    return reach ? kilometres(reach.height_km) : "no position";
  });
  const reach = useLive(live, (l) => {
    const reach = l.reach();
    return reach && `${tens(reach.nearest_km)} to ${kilometres(reach.farthest_km)}, each side`;
  });
  const area = useLive(live, (l) => {
    const reach = l.reach();
    if (!reach) return "not drawn";
    const { passed, limit } = reach.elements_age;
    if (!passed) return `not drawn, orbit over ${limit.value} days old`;
    const drawn = (["left", "right"] as const).filter((side) => reach.allowed[side] && reach.good[side]).length;
    return ["not drawn, over a pole", "one side not drawn, over a pole", null][drawn];
  });
  const next = useLive(live, (l) => l.answer && nextHere(l.answer, index, now()));
  return (
    <Panel live={live} title={live.satellites[index]}>
      <Part>
        <Fact name="Height" value={height} />
        {reach && <Fact name="Reach" value={reach} />}
        {area && <Fact name="Area" value={area} />}
        {next && <Fact name="Next here" value={next} />}
        <Fact
          name="Colours"
          value={
            <>
              <span className="colour">
                <i className="bar good" />
                good quality
              </span>
              <span className="colour">
                <i className="bar" />
                lower quality
              </span>
            </>
          }
        />
      </Part>
    </Panel>
  );
}

// ---- The page itself ----

const SOURCES = { fetched: "from CelesTrak", stored: "stored here" };
/** `30 Dec 16:00`, the visitor's. */
const day = (time: Utc) => `${date(time).replace(/^\w+ /, "")} ${minute(time)}`;
const LICENSE = "./assets/B612-license.txt";

function Away({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a href={to} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

function About({ live }: { live: Live }) {
  const { source, fetchedAt, failure } = live.orbits;
  const from = source === "snapshot" ? "built in" : SOURCES[source];
  return (
    <Panel live={live} title="Qhawaq">
      <Part title="Checked against real images">
        {/* Measured once, in Phase 1: docs/models/orbit.md has the test and what it missed. */}
        <Fact name="Inside a chance" value="276 of 276" />
        <Fact
          name="Within 2 s"
          value={<Away to="./models/orbit.html#the-prediction-gate-failed">88%, target 95%: missed</Away>}
        />
        <Fact name="Orbit data" value="3 days old in that test" />
        <Fact
          name="Images"
          value={
            <>
              ICEYE, <Away to="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Away>, times and places used
            </>
          }
        />
      </Part>
      <Part title="Sources">
        <Fact name="Orbits" value="USSPACECOM, from Space-Track.org, via CelesTrak" />
        <Fact name="Fetched" value={`${day(fetchedAt)}, ${from}`} />
        {failure && (
          <Fact
            name="Last try"
            value={failure.next === null ? failure.what : `${failure.what}, next ${minute(failure.next)}`}
          />
        )}
        <Fact name="Map" value="Natural Earth" />
        <Fact
          name="Time zones"
          value={
            <>
              timezone-boundary-builder, ©{" "}
              <Away to="https://www.openstreetmap.org/copyright">OpenStreetMap</Away> contributors, ODbL
            </>
          }
        />
        <Fact name="Place clocks ~" value="about an hour off near a border" />
        <Fact
          name="Typeface"
          value={
            <>
              B612, <Away to={LICENSE}>OFL</Away>
            </>
          }
        />
        <Fact name="ICEYE" value="not affiliated" />
      </Part>
    </Panel>
  );
}
