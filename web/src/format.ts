// Numbers and times as text. The only place where a value is rounded.

import type { TimingError, Utc } from "./engine";

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const two = (n: number) => String(n).padStart(2, "0");

/** `14:07:31`, rounded to the nearest second. */
export function clock(utc: Utc): string {
  const d = new Date(Math.round(utc) * 1000);
  return `${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
}

/** `30 Dec` */
export function day(utc: Utc): string {
  const d = new Date(Math.round(utc) * 1000);
  return `${two(d.getUTCDate())} ${MONTHS[d.getUTCMonth()]}`;
}

export const dayAndClock = (utc: Utc) => `${day(utc)} ${clock(utc)}`;

/** The reader's own clock, for a moment given in UTC. */
export function local(utc: Utc): string {
  const d = new Date(Math.round(utc) * 1000);
  return `${two(d.getDate())} ${MONTHS[d.getMonth()]} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

export const degrees = (value: number, digits = 1) => `${value.toFixed(digits)}°`;

/** How long ago, in the unit a person would use. */
export function ago(seconds: number): string {
  if (seconds < 90) return "just now";
  if (seconds < 5400) return `${Math.round(seconds / 60)} min ago`;
  if (seconds < 172800) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86400)} days ago`;
}

export function age(days: number): string {
  return Math.abs(days) < 2 ? `${(days * 24).toFixed(1)} h` : `${days.toFixed(1)} days`;
}

/** How good the times are, in words. A whole number from 10 s on: more digits would claim too much. */
export function timing(t: TimingError): string {
  if (t.kind === "not_measured") return "not measured, larger";
  const { value } = t.spread.error;
  return `about ${value.toFixed(value < 10 ? 1 : 0)} s, 95%`;
}

export function place(latitude: number, longitude: number): string {
  const ns = latitude < 0 ? "S" : "N";
  const ew = longitude < 0 ? "W" : "E";
  return `${Math.abs(latitude).toFixed(2)}° ${ns}, ${Math.abs(longitude).toFixed(2)}° ${ew}`;
}
