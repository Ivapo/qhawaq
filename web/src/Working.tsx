// How a result was worked out. Every number here is read from the engine's result. None is
// worked out again.

import type { ReactNode } from "react";

import type {
  Check,
  Moment,
  Opportunity,
  PageConstants,
  Reason,
  SatelliteResult,
  Sourced,
  TimingError,
  Vector,
} from "./engine";
import { age, clock, dayAndClock, degrees, local, timing } from "./format";

const model = (page: string) => `./models/${page}`;

export const PAGES = {
  timing: model("orbit.html#how-good-the-times-are"),
  incidence: model("viewing-geometry.html#incidence"),
  squint: model("viewing-geometry.html#squint"),
  side: model("viewing-geometry.html#side"),
  elevation: model("viewing-geometry.html#horizon"),
  quality: model("opportunity-search.html#quality-range"),
  startEnd: model("opportunity-search.html#start-and-end"),
  shown: model("opportunity-search.html#the-moment-shown"),
  reasons: model("opportunity-search.html#reasons-for-no-opportunity"),
  far: model("opportunity-search.html#how-far-ahead"),
  search: model("opportunity-search.html#how-it-is-found"),
  age: model("orbit.html#age-of-the-elements"),
  sgp4: model("orbit.html#sgp4"),
  fails: model("orbit.html#when-the-model-fails"),
  height: model("time-and-frames.html#height-of-the-target"),
  frames: model("time-and-frames.html#from-the-stars-to-the-ground"),
  vertical: model("time-and-frames.html#latitude-longitude-and-the-vertical"),
};

const Assumed = () => <span className="assumed">assumed</span>;

/** One line of the working: a name that leads to its model page, a value, and what it means. */
function Line(props: { name: string; page: string; value: ReactNode; children?: ReactNode }) {
  return (
    <div className="line">
      <dt>
        <a href={props.page} target="_blank" rel="noreferrer">
          {props.name}
        </a>
      </dt>
      <dd>
        <span className="value">{props.value}</span>
        {props.children && <div className="note">{props.children}</div>}
      </dd>
    </div>
  );
}

/** Where a constant comes from. An assumed part is always marked. */
export function OriginOf({ constant }: { constant: Sourced }) {
  const { origin, assumed_part } = constant;
  return (
    <>
      {origin.kind === "published" && (
        <>
          published:{" "}
          <a href={origin.url} target="_blank" rel="noreferrer">
            {origin.source}
          </a>
          .
        </>
      )}
      {origin.kind === "measured" && <>measured: {origin.data}.</>}
      {origin.kind === "assumed" && (
        <>
          <Assumed /> {origin.reason}
        </>
      )}
      {assumed_part && (
        <>
          {" "}
          <Assumed /> {assumed_part}
        </>
      )}
    </>
  );
}

const degreesOrDays = (value: number, unit: string) =>
  unit === "deg" ? degrees(value) : `${value.toFixed(1)} ${unit}`;

/** A limit in words, with the verdict that the engine drew from the two numbers. */
function Verdict({ check }: { check: Check }) {
  const { limit, rule, passed } = check;
  const bound = limit.unit === "deg" ? `${limit.value}°` : `${limit.value} ${limit.unit}`;
  return (
    <span className={passed ? "verdict" : "verdict fails"}>
      {rule === "at_least" ? "at least" : "at most"} {bound}: {passed ? "met" : "not met"}
    </span>
  );
}

const vector = (v: Vector, digits: number) => v.map((x) => x.toFixed(digits)).join(", ");

export function OpportunityWorking(props: {
  satellite: SatelliteResult;
  opportunity: Opportunity;
  constants: PageConstants;
}) {
  const { satellite, opportunity: o, constants } = props;
  const [steepest, flattest, squint] = o.limits;
  const m = o.shown;
  return (
    <div className="working" data-testid="working">
      <h3>How {satellite.satellite.name} was worked out</h3>
      <dl>
        <Line name="Moment shown" page={PAGES.shown} value={`${dayAndClock(m.time)} UTC`}>
          The one with the least squint. {local(m.time)} on your clock.
        </Line>
        <Line name="Incidence" page={PAGES.incidence} value={degrees(m.incidence_deg, 2)}>
          Angle at the target between straight up and the line to the satellite.
          <br />
          <Verdict check={steepest} />, <Verdict check={flattest} />
          <br />
          <OriginOf constant={flattest.limit} />
        </Line>
        <Line name="Quality range" page={PAGES.quality} value={o.in_quality_range ? "inside" : "outside"}>
          {o.quality.map((c, i) => (
            <span key={c.rule}>
              {i > 0 && ", "}
              <Verdict check={c} />
            </span>
          ))}
          . Outside it, images are not intended to meet the product specification.
        </Line>
        <Line name="Squint" page={PAGES.squint} value={degrees(m.squint_deg, 2)}>
          How far ahead (+) or behind (−) of straight out to the side.
          <br />
          <Verdict check={squint} />
          <br />
          <OriginOf constant={squint.limit} />
        </Line>
        <Line name="Look side" page={PAGES.side} value={m.side}>
          Of its direction of motion over the ground.
        </Line>
        <Line
          name="Open"
          page={PAGES.startEnd}
          value={`${clock(o.start.time)} – ${clock(o.end.time)}, ${o.length_s.toFixed(0)} s`}
        >
          {edge("Starts", o.start.cut, "the search began")} {edge("Ends", o.end.cut, "the search stopped")}
        </Line>
        <TimingLine timing={o.timing} />
        {o.closest_approach && (
          <Line
            name="Closest approach"
            page={PAGES.search}
            value={`${clock(o.closest_approach.time)}, ${o.closest_approach.distance_km.toFixed(1)} km`}
          />
        )}
        <OrbitLines satellite={satellite} moment={m} constants={constants} />
        <VectorLines moment={m} constants={constants} />
      </dl>
    </div>
  );
}

function TimingLine({ timing: t }: { timing: TimingError }) {
  if (t.kind === "not_measured") {
    return (
      <Line name="Times good to" page={PAGES.timing} value={timing(t)}>
        This satellite is lower than any that could be tested. The lowest was at about{" "}
        {t.lowest_tested.value} {t.lowest_tested.unit}. Lower orbits meet more air, so the error is
        larger.
      </Line>
    );
  }
  return (
    <Line name="Times good to" page={PAGES.timing} value={timing(t)}>
      Of {t.spread.images} real images taken by satellites {t.low ? "under" : "above"}{" "}
      {t.split.value} {t.split.unit}, 95% were within this, with orbit data from {t.sets_from_hours} h old. The rest were worse.
      <br />
      <OriginOf constant={t.spread.error} />
      <br />
      The split at {t.split.value} {t.split.unit}: <OriginOf constant={t.split} />
    </Line>
  );
}

function edge(word: string, cut: boolean, why: string) {
  return cut ? `${word} where ${why}, still inside every limit.` : `${word} where a limit is crossed.`;
}

function OrbitLines(props: { satellite: SatelliteResult; moment?: Moment; constants: PageConstants }) {
  const { satellite, moment, constants } = props;
  return (
    <Line
      name="Orbit data"
      page={PAGES.age}
      value={`${age(moment?.elements_age_days ?? satellite.elements_age_days)} old`}
    >
      From {dayAndClock(satellite.satellite.epoch)} UTC. Used for at most{" "}
      {constants.elements_age_max.value} days: <OriginOf constant={constants.elements_age_max} />
    </Line>
  );
}

function VectorLines({ moment: m, constants }: { moment: Moment; constants: PageConstants }) {
  return (
    <>
      <Line name="Satellite position" page={PAGES.sgp4} value={`${vector(m.satellite_position_km, 1)} km`}>
        x, y, z from the Earth's centre, in axes that turn with it.
      </Line>
      <Line
        name="Satellite velocity"
        page={PAGES.frames}
        value={`${vector(m.satellite_velocity_km_s, 3)} km/s`}
      >
        Over the turning ground.
      </Line>
      <Line name="Target position" page={PAGES.vertical} value={`${vector(m.target_position_km, 1)} km`}>
        Height {constants.target_height.value} {constants.target_height.unit}:{" "}
        <OriginOf constant={constants.target_height} />
      </Line>
      <Line name="Straight up there" page={PAGES.vertical} value={vector(m.vertical, 4)}>
        Length 1. The dashed line on the globe.
      </Line>
      <Line name="Line of sight" page={PAGES.incidence} value={vector(m.line_of_sight, 4)}>
        From the satellite to the target, length 1. The distance is {m.distance_km.toFixed(1)} km.
      </Line>
    </>
  );
}

export function ReasonWorking(props: {
  satellite: SatelliteResult;
  reason: Reason;
  constants: PageConstants;
}) {
  const { satellite, reason, constants } = props;
  const name = satellite.satellite.name;
  switch (reason.kind) {
    case "orbit_model_fails":
      return (
        <div className="working">
          <dl>
            <Line name="Orbit model" page={PAGES.fails} value="gives an error">
              {reason.error}. Only new orbit data can change this.
            </Line>
          </dl>
        </div>
      );
    case "elements_too_old":
      return (
        <div className="working">
          <dl>
            <CheckLine name="Age of the orbit data" page={PAGES.age} check={reason.age}>
              Only newer orbit data can change this.
            </CheckLine>
          </dl>
        </div>
      );
    case "never_rises":
      return (
        <div className="working" data-testid="working">
          <h3>Why {name} has no opportunity</h3>
          <dl>
            <CheckLine name="Highest elevation" page={PAGES.elevation} check={reason.elevation}>
              Height above the target's horizon, at {dayAndClock(reason.at.time)} UTC. Below 0 the
              Earth is in the way.
            </CheckLine>
            <Line
              name="Tilt of the orbit"
              page={PAGES.reasons}
              value={degrees(reason.inclination_deg)}
            >
              The orbit goes about that far from the equator and no farther. The target is at latitude{" "}
              {degrees(reason.target_latitude_deg)}.
            </Line>
            <OrbitLines satellite={satellite} moment={reason.at} constants={constants} />
            <VectorLines moment={reason.at} constants={constants} />
          </dl>
        </div>
      );
    case "too_far_to_the_side":
      return (
        <div className="working" data-testid="working">
          <h3>Why {name} has no opportunity</h3>
          <dl>
            <CheckLine name="Least incidence" page={PAGES.incidence} check={reason.incidence}>
              The pass that came nearest, at {dayAndClock(reason.at.time)} UTC. It would have to pass
              closer to the target, and so stand higher in its sky.
            </CheckLine>
            <OrbitLines satellite={satellite} moment={reason.at} constants={constants} />
            <VectorLines moment={reason.at} constants={constants} />
          </dl>
        </div>
      );
    case "squint_beyond_limit": {
      const { squint, least_incidence: least } = reason;
      return (
        <div className="working" data-testid="working">
          <h3>Why {name} has no opportunity</h3>
          <dl>
            {squint && (
              <CheckLine name="Least squint" page={PAGES.squint} check={squint.check}>
                The least while incidence is inside 5° to 45°, in the pass that came nearest, at{" "}
                {dayAndClock(squint.at.time)} UTC. Incidence was {degrees(squint.at.incidence_deg)}{" "}
                then. The path would have to run farther to the side of the target.
              </CheckLine>
            )}
            {least.passed ? (
              <Line name="Least incidence" page={PAGES.incidence} value={degrees(least.measured)}>
                In the part of that pass that was searched, at {dayAndClock(reason.least_incidence_time)} UTC.
              </Line>
            ) : (
              <CheckLine name="Least incidence" page={PAGES.incidence} check={least}>
                The same pass at its steepest, at {dayAndClock(reason.least_incidence_time)} UTC.
              </CheckLine>
            )}
            <OrbitLines satellite={satellite} moment={squint?.at} constants={constants} />
            {squint && <VectorLines moment={squint.at} constants={constants} />}
          </dl>
        </div>
      );
    }
  }
}

function CheckLine(props: { name: string; page: string; check: Check; children: ReactNode }) {
  const { check } = props;
  return (
    <Line name={props.name} page={props.page} value={degreesOrDays(check.measured, check.limit.unit)}>
      {props.children}
      <br />
      <Verdict check={check} />
      <br />
      <OriginOf constant={check.limit} />
    </Line>
  );
}

