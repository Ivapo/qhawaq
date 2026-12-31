// The time zone of a place, and how far its clock is from the visitor's.

import lookup from "@photostructure/tz-lookup";

import type { Utc } from "./engine";
import type { Place } from "./places";

/** Where the lookup, whose borders are simplified, can be wrong, the zone is not `sure`. */
export function zoneOf(place: Place): { zone: string; sure: boolean } {
  if (place.zone) return { zone: place.zone, sure: true };
  // It does not take the poles themselves.
  const latitude = Math.max(-89.9, Math.min(89.9, place.latitude));
  return { zone: lookup(latitude, place.longitude), sure: place.listed };
}

const FIELDS = { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" } as const;

/** The minute that a clock shows there, counted as if it were UTC. */
function minuteOf(utc: Utc, zone?: string): number {
  const format = new Intl.DateTimeFormat("en-US", { ...FIELDS, hourCycle: "h23", timeZone: zone });
  const part = Object.fromEntries(format.formatToParts(utc * 1000).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(part.year, part.month - 1, part.day, part.hour, part.minute) / 60_000;
}

/** Minutes that the place's clock is ahead of the visitor's. */
export const ahead = (utc: Utc, zone: string) => minuteOf(utc, zone) - minuteOf(utc);
