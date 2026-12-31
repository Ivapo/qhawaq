// The answer for a place, as the list shows it. Counting and subtracting shown times, no physics.

import type { DayAndNight, FleetResult, Opportunity, Utc } from "./engine";
import { date, minutes } from "./format";
import type { Place } from "./places";

/** One opportunity of one satellite. */
export interface Chance {
  /** Its place in the list. */
  index: number;
  /** The satellite's place in the engine's list. */
  satellite: number;
  name: string;
  start: Utc;
  end: Utc;
  o: Opportunity;
}

export interface Answer {
  place: Place;
  hours: number;
  from: Utc;
  to: Utc;
  result: FleetResult;
  days: DayAndNight;
  /** Of all satellites, in order of start. */
  chances: Chance[];
  /** The middle one of the satellites' own ages, in days. Of an even number, the older of the two. */
  age: number;
}

export function readAnswer(place: Place, hours: number, result: FleetResult, days: DayAndNight): Answer {
  const chances = result.satellites
    .flatMap(({ satellite, outcome }, i) =>
      outcome.kind === "opportunities"
        ? outcome.list.map((o) => ({
            index: 0,
            satellite: i,
            name: satellite.name,
            start: o.start.time,
            end: o.end.time,
            o,
          }))
        : [],
    )
    .sort((a, b) => a.start - b.start);
  for (const [index, chance] of chances.entries()) chance.index = index;
  const ages = result.satellites.map((s) => s.elements_age_days).sort((a, b) => a - b);
  const age = ages[Math.floor(ages.length / 2)];
  return { place, hours, from: result.from, to: result.to, result, days, chances, age };
}

const minuteOf = (utc: Utc) => Math.floor(utc / 60);

/** How long after the start before it: the difference of the two times as they are shown. */
export const gap = (chances: Chance[], index: number) =>
  minutes(minuteOf(chances[index].start) - minuteOf(chances[index - 1].start));

/** How long until a chance, on the visitor's clock. */
export function until(chance: { start: Utc; end: Utc }, now: Utc): string {
  if (now > chance.end) return "passed";
  if (now >= chance.start) return "now";
  const left = (chance.start - now) / 60;
  return left < 1 ? "in a moment" : `in ${minutes(left)}`;
}

/** Where a chosen chance is, for the moment on the map. */
export function stateOf(chance: { start: Utc; end: Utc }, time: Utc): "on its way" | "now" | "passed" {
  return time < chance.start ? "on its way" : time <= chance.end ? "now" : "passed";
}

export type Line = { kind: "date"; text: string } | { kind: "chance"; chance: Chance };

/** A day or a night, and what is listed under its line. */
export interface Stretch {
  day: boolean;
  /** Its sunrise or sunset. `null` when it began before the period. */
  from: Utc | null;
  lines: Line[];
}

/** The list: chances under the line of their day or night, with a line for each new date. */
export function stretches({ days, chances, from }: Answer): Stretch[] {
  const last = chances.at(-1);
  if (!last) return [];
  const midnights: Utc[] = [];
  const next = new Date(from * 1000);
  for (;;) {
    next.setHours(24, 0, 0, 0);
    if (next.getTime() / 1000 > last.start) break;
    midnights.push(next.getTime() / 1000);
  }
  const list: Stretch[] = [];
  let [m, c] = [0, 0];
  for (const { day, start, end } of days.periods) {
    if (start.time > last.start) break;
    const lines: Line[] = [];
    const isLast = end.time > last.start || end.cut;
    for (;;) {
      const midnight = midnights[m];
      const chance = chances[c];
      const first = Math.min(midnight ?? Number.POSITIVE_INFINITY, chance?.start ?? Number.POSITIVE_INFINITY);
      if (first === Number.POSITIVE_INFINITY || (!isLast && first >= end.time)) break;
      if (midnight === first) {
        lines.push({ kind: "date", text: date(midnight) });
        m++;
      } else {
        lines.push({ kind: "chance", chance });
        c++;
      }
    }
    list.push({ day, from: start.cut ? null : start.time, lines });
  }
  return list;
}

/** The chance that "Next chance" plays. */
export function nextChance(chances: Chance[], chosen: Chance | null, time: Utc): Chance | undefined {
  if (chosen) return chances[(chosen.index + 1) % chances.length];
  return chances.find((c) => c.end > time) ?? chances[0];
}
