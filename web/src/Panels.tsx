// The panel: facts about the answer, about a satellite, or about the page. One at a time, in one place.

import "./style.css";

import { type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import type { Answer, Chance } from "./chances";
import type { PageConstants, SatelliteResult, Utc } from "./engine";
import { cannot, kilometres, longestWait, moment, nextHere, numbers, stoppedEarly, tens } from "./facts";
import { age, date, degrees, errorOf, minute } from "./format";
import { Cross } from "./icons";
import { type Live, now, useLive } from "./live";
import { OpportunityWorking, ReasonWorking } from "./Working";

export function Panels({ live }: { live: Live }) {
  const panel = useLive(live, (l) => l.panel);
  const followed = useLive(live, (l) => l.followed);
  if (panel === "about") return <About key="about" live={live} />;
  if (panel === "details") return <Details key="details" live={live} />;
  if (panel === "satellite" && followed !== null) return <Satellite key={followed} live={live} index={followed} />;
  return null;
}

/** It takes the focus when it opens, and gives it back when it is closed from within. */
function Panel({ live, title, children }: { live: Live; title: string; children: ReactNode }) {
  const box = useRef<HTMLElement>(null);
  const facts = useRef<HTMLDivElement>(null);
  const id = useId();

  const opener = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    opener.current = document.activeElement as HTMLElement | null;
    facts.current!.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  function close() {
    const { activeElement: active } = document;
    const here = active === document.body || box.current!.contains(active);
    // At once, because on a phone what opened it is out of reach while the panel is there.
    flushSync(() => live.closePanel());
    if (!here) return;
    if (opener.current !== document.body) opener.current?.focus({ preventScroll: true });
    if (document.activeElement !== document.body) return;
    // What opened it is gone.
    document.querySelector<HTMLElement>(".card input")!.focus({ preventScroll: true });
  }

  return (
    <section className="panel glass" ref={box} aria-labelledby={id}>
      <div className="head">
        <h2 id={id}>{title}</h2>
        <button type="button" className="cross" aria-label="Close" onClick={close}>
          <Cross />
        </button>
      </div>
      <div className="facts" ref={facts} tabIndex={-1}>
        {children}
      </div>
    </section>
  );
}

function Part({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section>
      {title && <h3>{title}</h3>}
      <dl>{children}</dl>
    </section>
  );
}

/** A short name and a short value. With `more` the value is a button that opens it underneath. */
function Fact({ name, value, more }: { name: string; value: ReactNode; more?: () => ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="fact">
      <dt>{name}</dt>
      <dd>
        {more ? (
          <button
            type="button"
            className="opens"
            aria-expanded={open}
            aria-label={`${name}: ${value}`}
            onClick={() => setOpen(!open)}
          >
            {value}
          </button>
        ) : (
          value
        )}
      </dd>
      {more && open && <dd className="opened">{more()}</dd>}
    </div>
  );
}

// ---- Details ----

function Details({ live }: { live: Live }) {
  const answer = useLive(live, (l) => l.answer);
  const chosen = useLive(live, (l) => l.chosen);
  const { constants } = live;
  return (
    <Panel live={live} title="Details">
      {answer && chosen && (
        <ChancePart key={`${chosen.satellite} ${chosen.end}`} answer={answer} chance={chosen} constants={constants} />
      )}
      {answer && <PeriodPart answer={answer} constants={constants} />}
      {answer && <CannotPart answer={answer} constants={constants} />}
      <Part title="Not known">
        <Fact name="Working" value="not public" />
        <Fact name="Busy" value="not public" />
        <Fact name="For sale" value="not public" />
      </Part>
    </Panel>
  );
}

function ChancePart(props: { answer: Answer; chance: Chance; constants: PageConstants }) {
  const { answer, chance, constants } = props;
  const { o, name, start, satellite } = chance;
  const [working, setWorking] = useState(false);
  const { timing } = o;
  const range = ([least, most]: { limit: { value: number } }[]) => `${least.limit.value}° to ${most.limit.value}°`;
  return (
    <>
      <Part title={`${minute(start)}, ${name}`}>
        <Fact name="Distance" value={`${kilometres(o.ground.distance_km)}, to its ${o.shown.side}`} />
        <Fact name="In reach" value={`${Math.floor(o.length_s)}\u00a0s`} />
        <Fact name="Angle" value={degrees(o.shown.incidence_deg)} />
        <Fact name="Allowed" value={range(o.limits)} />
        <Fact name="Good" value={range(o.quality)} />
        <Fact
          name="Time error"
          value={
            timing.kind === "measured"
              ? `±${errorOf(timing.spread.error.value)}, from ${timing.spread.images} images`
              : "not measured"
          }
        />
        <Fact name="Orbit data" value={`${age(o.shown.elements_age_days)} old`} />
      </Part>
      <button type="button" className="opens whole" aria-expanded={working} onClick={() => setWorking(!working)}>
        All values
      </button>
      {working && (
        <OpportunityWorking
          satellite={answer.result.satellites[satellite]}
          opportunity={o}
          constants={constants}
        />
      )}
    </>
  );
}

function PeriodPart({ answer, constants }: { answer: Answer; constants: PageConstants }) {
  const { chances, result, hours } = answer;
  const title = `Next ${hours} hours`;
  const old = age(answer.age);
  if (result.all_too_old) {
    return (
      <Part title={title}>
        <Fact name="Orbits" value={`public, ${old} old, limit ${constants.elements_age_max.value}`} />
      </Part>
    );
  }
  const good = chances.filter((c) => c.o.in_quality_range).length;
  const marked = chances.filter((c) => c.o.less_sure).length;
  const able = new Set(chances.map((c) => c.satellite)).size;
  const stopped = stoppedEarly(result.satellites);
  const over = constants.less_sure_over;
  return (
    <Part title={title}>
      <Fact name="Chances" value={chances.length ? `${chances.length}, ${good} good` : "none"} />
      <Fact name="Longest wait" value={longestWait(answer)} />
      <Fact name="Satellites" value={`${able} of ${result.satellites.length}`} />
      <Fact name="Orbits" value={`public, ${old} old`} />
      {marked > 0 && (
        <Fact name="Marked ~" value={`${marked}, over ${over.value}\u00a0${over.unit} or not measured`} />
      )}
      {stopped.length > 0 && (
        <Fact
          name="Stopped early"
          value={stopped.length}
          more={() => (
            <Satellites
              list={stopped}
              constants={constants}
              says={(s) => [`searched until ${moment(s.searched_to, answer.from)}`]}
            />
          )}
        />
      )}
    </Part>
  );
}

function CannotPart({ answer, constants }: { answer: Answer; constants: PageConstants }) {
  const { satellites, unreadable } = answer.result;
  const reasons = cannot(satellites);
  if (reasons.length === 0 && unreadable.length === 0) return null;
  return (
    <Part title="Cannot">
      {reasons.map(({ name, satellites }) => (
        <Fact
          key={name}
          name={name}
          value={satellites.length}
          more={() => (
            <Satellites
              list={satellites}
              constants={constants}
              says={({ outcome }) => (outcome.kind === "none" ? numbers(outcome.reason, answer.from) : [])}
            />
          )}
        />
      ))}
      {unreadable.length > 0 && (
        <Fact
          name="Unreadable"
          value={unreadable.length}
          more={() => (
            <ul>
              {unreadable.map(({ name, error }, i) => (
                <li key={`${name} ${i}`}>
                  <b>{name}</b> <span>{error}</span>
                </li>
              ))}
            </ul>
          )}
        />
      )}
    </Part>
  );
}

function Satellites(props: {
  list: SatelliteResult[];
  constants: PageConstants;
  says: (satellite: SatelliteResult) => string[];
}) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <ul>
      {props.list.map((s) => {
        const { name } = s.satellite;
        return (
          <li key={s.satellite.norad_id}>
            <button
              type="button"
              className="opens"
              aria-expanded={open === name}
              onClick={() => setOpen(open === name ? null : name)}
            >
              {name}
            </button>
            {props.says(s).map((text) => (
              <span key={text}>{text}</span>
            ))}
            {open === name && <WorkingOf satellite={s} constants={props.constants} />}
          </li>
        );
      })}
    </ul>
  );
}

function WorkingOf({ satellite, constants }: { satellite: SatelliteResult; constants: PageConstants }) {
  const { outcome } = satellite;
  return outcome.kind === "none" ? (
    <ReasonWorking satellite={satellite} reason={outcome.reason} constants={constants} />
  ) : (
    <OpportunityWorking satellite={satellite} opportunity={outcome.list[0]} constants={constants} />
  );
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
