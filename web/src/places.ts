// The map's land, lakes, borders and places, and finding a place in them.

import address from "../map-data/world.json?url";
import { degrees } from "./format";

type Point = [longitude: number, latitude: number];

/** As `map-data/prepare.mjs` writes it. */
export type City = [
  name: string,
  country: string,
  longitude: number,
  latitude: number,
  /** Natural Earth's: 0 for the largest. */
  rank: number,
  plain?: string,
  /** Only where the page's own lookup is wrong. */
  zone?: string,
];

export interface World {
  land: Point[][];
  lakes: Point[][];
  borders: Point[][];
  places: City[];
}

export async function loadWorld(): Promise<World> {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(`the map did not load (${answer.status})`);
  return answer.json();
}

export interface Place {
  name: string;
  latitude: number;
  longitude: number;
  /** Known for a listed city. Else it is looked up, and can be wrong near a border. */
  zone?: string;
  listed: boolean;
}

export const EXAMPLES: Place[] = [
  { name: "Helsinki", latitude: 60.17, longitude: 24.94, zone: "Europe/Helsinki", listed: true },
  { name: "Tenerife", latitude: 28.24, longitude: -16.67, zone: "Atlantic/Canary", listed: true },
  { name: "South Pole", latitude: -90, longitude: 0, zone: "Antarctica/McMurdo", listed: true },
];

export const fromCity = ([name, , longitude, latitude, , , zone]: City): Place => ({
  name,
  latitude,
  longitude,
  zone: zone || undefined,
  listed: true,
});

/** A place with no name but its coordinates. */
export const fromPoint = (latitude: number, longitude: number): Place => ({
  name: position(latitude, longitude, 2),
  latitude,
  longitude,
  listed: false,
});

export function position(latitude: number, longitude: number, digits: number): string {
  const part = (value: number, plus: string, minus: string) =>
    `${degrees(Math.abs(value), digits)} ${value < 0 ? minus : plus}`;
  return `${part(latitude, "N", "S")}, ${part(longitude, "E", "W")}`;
}

/** `60.17, 24.94` or `60.17 N 24.94 E`. */
export function readCoordinates(text: string): Place | null {
  const number = String.raw`([-−]?\d+(?:\.\d+)?)\s*°?\s*`;
  const form = new RegExp(String.raw`^\s*${number}([NS])?(?:\s*[,;]\s*|\s+|(?<=[NS]))${number}([EW])?\s*$`, "i");
  const found = text.match(form);
  if (!found) return null;
  const [, a, ns, b, ew] = found;
  const value = (digits: string, letter: string | undefined, minus: string) =>
    Number(digits.replace("−", "-")) * (letter?.toUpperCase() === minus ? -1 : 1);
  const latitude = value(a, ns, "S");
  const longitude = value(b, ew, "W");
  if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  return fromPoint(latitude, longitude);
}

export type Found =
  | { kind: "place"; place: Place; country: string }
  | { kind: "satellite"; index: number; name: string };

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const MOST = 6;

/** What the field offers for a text: coordinates, or cities and satellites whose name begins so. */
export function find(text: string, world: World, satellites: string[]): Found[] {
  const typed = readCoordinates(text);
  if (typed) return [{ kind: "place", place: typed, country: "" }];
  const start = plain(text.trim());
  if (start.length < 2) return [];
  const found: Found[] = [];
  for (const city of world.places) {
    if (found.length === MOST) return found;
    if (plain(city[0]).startsWith(start) || (city[5] && plain(city[5]).startsWith(start))) {
      found.push({ kind: "place", place: fromCity(city), country: city[1] });
    }
  }
  // The short names first, so that "X6" is not hidden behind "X60".
  const byLength = [...satellites.entries()].sort(([, a], [, b]) => a.length - b.length);
  for (const [index, name] of byLength) {
    if (found.length === MOST) return found;
    const [make, number] = plain(name).split("-");
    if (`${make}-${number}`.startsWith(start) || number?.startsWith(start)) {
      found.push({ kind: "satellite", index, name });
    }
  }
  return found;
}

/** Up to which rank cities are named at a scale. With names off, only these answer the pointer. */
export function namedRank(scale: number, smallest: number): number {
  if (scale < 1.7 * smallest) return -1;
  if (scale < 8) return 1;
  if (scale < 14) return 2;
  if (scale < 30) return 3;
  return 7;
}
