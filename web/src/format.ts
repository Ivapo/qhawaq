// Numbers and times as text. The only place where a value is shortened.
//
// Times and lengths of time are cut off and never rounded. So a row of the list, the clock and the
// word "now" cannot contradict each other.

import type { TimingError, Utc } from "./engine";

const DAYS = "Sun Mon Tue Wed Thu Fri Sat".split(" ");
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const two = (n: number) => String(n).padStart(2, "0");

/** `14:07:31`, in UTC: the working uses it. */
export function clock(utc: Utc): string {
  const d = new Date(Math.floor(utc) * 1000);
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
}

/** `30 Dec`, in UTC. */
export function day(utc: Utc): string {
  const d = new Date(Math.floor(utc) * 1000);
  return `${two(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]}`;
}

export const dayAndClock = (utc: Utc) => `${day(utc)} ${clock(utc)}`;

/** `14:07` on the visitor's clock. */
export function minute(utc: Utc): string {
  const d = new Date(Math.floor(utc) * 1000);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** `Fri 1 Jan`, the visitor's date. */
export function date(utc: Utc): string {
  const d = new Date(Math.floor(utc) * 1000);
  return `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

/** `Thu 31 Dec 06:00:33`, the visitor's. */
export function second(utc: Utc): string {
  const d = new Date(Math.floor(utc) * 1000);
  return `${date(utc)} ${minute(utc)}:${two(d.getSeconds())}`;
}

const zones = new Map<string, Intl.DateTimeFormat>();

/** `14:07` on the clock of another time zone. */
export function minuteIn(utc: Utc, zone: string): string {
  let format = zones.get(zone);
  if (!format) {
    const options = { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone } as const;
    format = new Intl.DateTimeFormat("en-GB", options);
    zones.set(zone, format);
  }
  return format.format(Math.floor(utc) * 1000);
}

/** The reader's own clock, for a moment given in UTC. */
export const local = (utc: Utc) => `${date(utc)} ${minute(utc)}`;

const SPACE = "\u00a0";

/** `7 min`, `2 h 55 min`, `3 h`: whole minutes, given or cut. */
export function minutes(count: number): string {
  const whole = Math.floor(count);
  const [h, min] = [Math.floor(whole / 60), whole % 60];
  const parts = [h > 0 && `${h}${SPACE}h`, (min > 0 || h === 0) && `${min}${SPACE}min`];
  return parts.filter(Boolean).join(SPACE);
}

export const degrees = (value: number, digits = 1) => `${value.toFixed(digits)}°`;

/** How long ago, in the unit a person would use. */
export function ago(seconds: number): string {
  if (seconds < 90) return "just now";
  if (seconds < 5400) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 172800) return `${Math.floor(seconds / 3600)} h ago`;
  return `${Math.floor(seconds / 86400)} days ago`;
}

/** `35 h` under two days, then `7.4 days`. */
export function age(days: number): string {
  return days < 2 ? `${Math.floor(days * 24)} h` : `${(Math.floor(days * 10) / 10).toFixed(1)} days`;
}

/** How good the times are, in words. A whole number from 10 s on: more digits would claim too much. */
export function timing(t: TimingError): string {
  if (t.kind === "not_measured") return "not measured, larger";
  return `about ${errorOf(t.spread.error.value)}, 95%`;
}

/** `1.2 s`, `39 s`. */
export const errorOf = (seconds: number) => `${seconds.toFixed(seconds < 10 ? 1 : 0)}${SPACE}s`;

export function place(latitude: number, longitude: number): string {
  const ns = latitude < 0 ? "S" : "N";
  const ew = longitude < 0 ? "W" : "E";
  return `${Math.abs(latitude).toFixed(2)}° ${ns}, ${Math.abs(longitude).toFixed(2)}° ${ew}`;
}
