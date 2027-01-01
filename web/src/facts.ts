// What the panels say, as short names and short values. Counting, choosing words and cutting off
// digits; every number is the engine's.

import type { Answer, Chance } from "./chances";
import type { Check, Opportunity, Reason, SatelliteResult, Sourced, Utc } from "./engine";
import { date, degrees, minute, minutes } from "./format";

const SPACE = "\u00a0";

/** `610 km`: to ten kilometres, which is as good as the round Earth under it. */
export const tens = (km: number) => `${Math.round(km / 10) * 10}`;
export const kilometres = (km: number) => `${tens(km)}${SPACE}km`;

/** `08:34`, and with its day where the time alone could be that of another. */
export const moment = (time: Utc, now: Utc) =>
  Math.abs(time - now) < 86400 ? minute(time) : `${date(time).split(" ")[0]} ${minute(time)}`;

/** The longest wait with no chance open. Its special forms, in the order in which they hold. */
export function longestWait({ result }: Answer): string {
  const wait = result.longest_wait;
  if (!wait) return "";
  if (wait.length_s === 0) return "none";
  if (wait.length_s < 60) return "under a minute";
  const length = minutes(wait.length_s / 60);
  // What a satellite does after its search stopped is not known. A chance of it would make the wait
  // shorter, never longer.
  if (stoppedEarly(result.satellites).length > 0) return `${length} or less`;
  return wait.end.cut ? `at least ${length}` : length;
}

const kindOf = ({ outcome }: SatelliteResult) => (outcome.kind === "none" ? outcome.reason.kind : null);

/** Satellites that were searched, but not to the end of the period. */
export const stoppedEarly = (satellites: SatelliteResult[]) =>
  satellites.filter((s) => {
    const kind = kindOf(s);
    const searched = kind !== "elements_too_old" && kind !== "orbit_model_fails";
    return searched && s.stopped_by.kind !== "end_of_period";
  });

const model = (section: string) => `./models/${section}`;

/** Where each name on the two pages behind "Details" leads. */
export const PAGES = {
  incidence: model("viewing-geometry.html#incidence"),
  squint: model("viewing-geometry.html#squint"),
  horizon: model("viewing-geometry.html#horizon"),
  ground: model("viewing-geometry.html#distance-along-the-ground"),
  limits: model("viewing-geometry.html#the-same-limits-for-every-satellite"),
  quality: model("opportunity-search.html#quality-range"),
  edges: model("opportunity-search.html#start-and-end"),
  far: model("opportunity-search.html#how-far-ahead"),
  timing: model("orbit.html#how-good-the-times-are"),
  age: model("orbit.html#age-of-the-elements"),
  fails: model("orbit.html#when-the-model-fails"),
  unreadable: model("orbit.html#when-a-record-cannot-be-read"),
  height: model("time-and-frames.html#height-of-the-target"),
  below: model("time-and-frames.html#from-a-point-back-to-latitude-and-longitude"),
};

/** `57 s`: the last time less the first, as both are shown. So they cannot contradict each other. */
export const inReach = ({ start, end }: Opportunity) =>
  `${Math.floor(end.time) - Math.floor(start.time)}${SPACE}s`;

/** Satellites with no chance for one reason, or that were not searched to the end. */
export interface LeftOut {
  title: string;
  /** What was measured, and where that is explained. */
  what: string;
  page: string;
  /** What follows it: the limit, mostly. */
  then?: string;
  limit?: Sourced;
  /** Each with its own number, if the reason has one. */
  list: [name: string, number: string][];
}

/** `X5`: every satellite here is of the same family. */
const short = (name: string) => name.replace(/^ICEYE-/, "");

/** Who has no chance and why, by reason. Reasons that none has are left out. */
export function leftOut({ result, from }: Answer): LeftOut[] {
  const { satellites, unreadable } = result;
  const groups: LeftOut[] = [];

  /** The satellites of one reason. `check` gives the number that missed, and the limit that it missed. */
  function group<K extends Reason["kind"]>(
    kind: K,
    about: { title: string; what: string; page: string },
    check?: (reason: Extract<Reason, { kind: K }>) => Check | undefined,
    says: (check: Check) => string = (c) => degrees(c.measured),
  ) {
    const mine = satellites.flatMap(({ satellite, outcome }) =>
      outcome.kind === "none" && outcome.reason.kind === kind
        ? [{ name: short(satellite.name), check: check?.(outcome.reason as Extract<Reason, { kind: K }>) }]
        : [],
    );
    if (mine.length === 0) return;
    const limit = mine.find((m) => m.check)?.check?.limit ?? (kind === "squint_beyond_limit" ? anySquint() : undefined);
    groups.push({
      ...about,
      then: limit && `limit ${limit.value}${limit.unit === "deg" ? "°" : ""}`,
      limit,
      list: mine.map(({ name, check: c }) => [name, c ? says(c) : check ? "–" : ""]),
    });
  }
  /** The limit itself, if no satellite of the reason has a number: every chance was held against it. */
  const anySquint = () =>
    satellites.flatMap(({ outcome }) => (outcome.kind === "opportunities" ? [outcome.list[0].limits[2].limit] : []))[0];

  group(
    "too_far_to_the_side",
    { title: "Too far to the side", what: "Least angle from overhead", page: PAGES.incidence },
    (r) => r.incidence,
  );
  group(
    "squint_beyond_limit",
    { title: "Never side-on", what: "Least angle off side-on", page: PAGES.squint },
    (r) => r.squint?.check,
  );
  group(
    "never_rises",
    { title: "Never rises", what: "Highest above the horizon", page: PAGES.horizon },
    (r) => r.elevation,
  );
  group(
    "elements_too_old",
    { title: "Old orbit", what: "Age in days", page: PAGES.age },
    (r) => r.age,
    (c) => (Math.floor(c.measured * 10) / 10).toFixed(1),
  );
  group("orbit_model_fails", {
    title: "Orbit unusable",
    what: "No position from its orbit data",
    page: PAGES.fails,
  });
  if (unreadable.length > 0) {
    groups.push({
      title: "Unreadable",
      what: "Not read at all",
      page: PAGES.unreadable,
      list: unreadable.map(({ name }) => [short(name), ""]),
    });
  }

  const stopped = stoppedEarly(satellites);
  for (const kind of ["elements_age_out", "orbit_model_fails"] as const) {
    const mine = stopped.filter((s) => s.stopped_by.kind === kind);
    if (mine.length === 0) continue;
    const by = mine[0].stopped_by;
    const limit = by.kind === "elements_age_out" ? by.age.limit : undefined;
    groups.push({
      title: "Stopped early",
      what: "Searched until",
      page: PAGES.far,
      then: limit ? `orbit limit ${limit.value}${SPACE}${limit.unit}` : "then no position",
      limit,
      list: mine.map((s) => [short(s.satellite.name), moment(s.searched_to, from)]),
    });
  }
  return groups;
}

/** What the way to them is called. */
export function wayToLeftOut({ result: { satellites } }: Answer): string {
  const unable = satellites.filter((s) => s.outcome.kind === "none").length;
  if (unable === 0) return "What was left out";
  return unable === satellites.length ? `Why none of the ${unable}` : `Why not the other ${unable}`;
}

/** The next chance of one satellite. */
export function nextHere({ chances, hours }: Answer, satellite: number, now: Utc): string {
  const next: Chance | undefined = chances.find((c) => c.satellite === satellite && c.end > now);
  return next ? moment(next.start, now) : `none in ${hours}${SPACE}h`;
}
