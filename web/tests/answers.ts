// The native engine's answer as the page should show it: the list, in the visitor's clock.

import type { DayAndNight, FleetResult, Opportunity } from "../src/engine";

export interface Chance {
  name: string;
  satellite: number;
  start: number;
  end: number;
  o: Opportunity;
}

export const chancesOf = (result: FleetResult): Chance[] =>
  result.satellites
    .flatMap(({ satellite, outcome }, i) =>
      outcome.kind === "opportunities"
        ? outcome.list.map((o) => ({
            name: satellite.name,
            satellite: i,
            start: o.start.time,
            end: o.end.time,
            o,
          }))
        : [],
    )
    .sort((a, b) => a.start - b.start);

const clocks = new Map<string, Intl.DateTimeFormat>();
function parts(utc: number, zone: string) {
  let clock = clocks.get(zone);
  if (!clock) {
    clock = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    clocks.set(zone, clock);
  }
  return Object.fromEntries(clock.formatToParts(Math.floor(utc) * 1000).map((p) => [p.type, p.value]));
}

/** The page keeps a number and its unit on one line, with a space of its own kind. */
export const plain = (text: string) => text.replace(/\u00a0/g, " ");

/** `04:52`. */
export function minute(utc: number, zone: string) {
  const { hour, minute } = parts(utc, zone);
  return `${hour}:${minute}`;
}

/** `Fri 1 Jan`. */
export function date(utc: number, zone: string) {
  const { weekday, day, month } = parts(utc, zone);
  return `${weekday} ${day} ${month}`;
}

/** The list as it should read, line by line. The first row's right end is left out. */
export function expected(result: FleetResult, days: DayAndNight, zone: string) {
  const chances = chancesOf(result);
  const last = chances.at(-1)!.start;
  const events: { at: number; order: number; text: string }[] = [];
  for (const { day, start } of days.periods) {
    if (start.time > last) break;
    const text = `${day ? "Day" : "Night"}${start.cut ? "" : ` ${minute(start.time, zone)}`}`;
    events.push({ at: start.time, order: 0, text });
  }
  for (let at = Math.ceil(result.from / 60) * 60; at <= last; at += 60) {
    if (minute(at, zone) === "00:00") events.push({ at, order: 1, text: date(at, zone) });
  }
  for (const { start, o } of chances) {
    const quality = o.in_quality_range ? "good" : "lower";
    const light = o.daylight.passed ? "by day" : "at night";
    const mark = o.less_sure ? "about " : "";
    events.push({ at: start, order: 2, text: `${mark}${minute(start, zone)}, ${quality}, ${light}` });
  }
  return events.sort((a, b) => a.at - b.at || a.order - b.order).map((e) => e.text);
}

/** `+2 h 30 min` as minutes. */
export function minutesOf(text: string): number {
  const found = text.match(/^\+(?:(\d+)\sh)?\s?(?:(\d+)\smin)?$/);
  if (!found || (!found[1] && !found[2])) throw new Error(`not a gap: ${text}`);
  return 60 * Number(found[1] ?? 0) + Number(found[2] ?? 0);
}

/** Every gap must be the difference of the two times as they are written, and all together the last
 * time less the first. Gives what is wrong. */
export function wrongGaps(times: string[], gaps: string[]): string[] {
  const of = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  const wrong: string[] = [];
  let sum = 0;
  let span = 0;
  for (let i = 1; i < times.length; i++) {
    const gap = minutesOf(gaps[i - 1]);
    const difference = (((of(times[i]) - of(times[i - 1])) % 1440) + 1440) % 1440;
    if (gap % 1440 !== difference) wrong.push(`${times[i - 1]} to ${times[i]}: ${gaps[i - 1]}`);
    sum += gap;
    span += difference + 1440 * Math.floor(gap / 1440);
  }
  if (sum !== span) wrong.push(`all together ${sum}, not ${span}`);
  return wrong;
}
