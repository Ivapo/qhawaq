// What the panels say, as short names and short values. Counting, choosing words and cutting off
// digits; every number is the engine's.

import type { Answer, Chance } from "./chances";
import type { Reason, SatelliteResult, Utc } from "./engine";
import { age, date, degrees, minute, minutes } from "./format";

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

const REASONS: [name: string, kind: Reason["kind"]][] = [
  ["Too far", "too_far_to_the_side"],
  ["Never side-on", "squint_beyond_limit"],
  ["Never rises", "never_rises"],
  ["Old orbit", "elements_too_old"],
  ["Orbit unusable", "orbit_model_fails"],
];

/** The satellites with no chance, by reason. Reasons that none has are left out. */
export const cannot = (satellites: SatelliteResult[]) =>
  REASONS.map(([name, kind]) => ({ name, satellites: satellites.filter((s) => kindOf(s) === kind) })).filter(
    (r) => r.satellites.length > 0,
  );

/** The numbers of a reason, each with the limit that it missed. */
export function numbers(reason: Reason, now: Utc): string[] {
  switch (reason.kind) {
    case "too_far_to_the_side": {
      const { incidence, at } = reason;
      return [`${degrees(incidence.measured)} at ${moment(at.time, now)}, limit ${incidence.limit.value}°`];
    }
    case "squint_beyond_limit": {
      const { squint, least_incidence: least } = reason;
      const angle = `least angle ${degrees(least.measured)}, limit ${least.limit.value}°`;
      if (!squint) return [angle];
      const { check, at } = squint;
      const first = `squint ${degrees(check.measured)} at ${moment(at.time, now)}, limit ${check.limit.value}°`;
      return [first, angle];
    }
    case "never_rises":
      return [
        `${degrees(reason.elevation.measured)} at most, limit ${reason.elevation.limit.value}°`,
        `orbit tilt ${degrees(reason.inclination_deg)}, place at ${degrees(reason.target_latitude_deg)}`,
      ];
    case "elements_too_old":
      return [`${age(reason.age.measured)} old, limit ${reason.age.limit.value}`];
    case "orbit_model_fails":
      return [`${age(reason.age_days)} old`];
  }
}

/** The next chance of one satellite. */
export function nextHere({ chances, hours }: Answer, satellite: number, now: Utc): string {
  const next: Chance | undefined = chances.find((c) => c.satellite === satellite && c.end > now);
  return next ? moment(next.start, now) : `none in ${hours}${SPACE}h`;
}
