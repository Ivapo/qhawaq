// Prepares the map of the page: coastlines, lakes, borders and places, from Natural Earth.
//
//     node web/map-data/prepare.mjs
//
// It writes `world.json` beside itself. The downloads go to `data/natural-earth/`, which git
// ignores, and are used again when they are there. Each must have the SHA-256 written here.
//
// The page looks up the time zone of a place with a small package that is wrong near some borders.
// So for the listed places the script asks a second package, `geo-tz`, which has the exact borders,
// and stores its zone where the two clocks differ. It is 75 MB: it is installed into a temporary
// folder, and deleted at the end.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import lookup from "@photostructure/tz-lookup";

const VERSION = "v5.1.2";
const SOURCE = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${VERSION}/geojson`;
const FILES = {
  ne_50m_land: "e874b27a51d146452be360cafb3cc50c86001074a67d534113e6534682f9826b",
  ne_50m_lakes: "d350b75978b26fe839b797c2c529b2fb8f47fb3983c03f4964e36d5df9378a52",
  ne_50m_admin_0_boundary_lines_land:
    "2faac4f6b34386f3d21b6e018cf151f241f00e5c936d44dd17d7d9bfb147fa48",
  ne_10m_populated_places_simple:
    "fd3fa867a320cbd5c5b6bb5bc550afeec2939fb2cef688e508007282a55ac42f",
};
const GEO_TZ = "geo-tz@8.1.10";
/** One day in each half of the year, so that a summer clock on one side only is seen too. */
const DATES = [new Date("2027-01-15T12:00:00Z"), new Date("2027-07-15T12:00:00Z")];

/** A point nearer than this to the one before is left out, in degrees of latitude plus longitude. */
const STEP = 0.12;
/** An outline smaller than this is left out: width plus height, in degrees. */
const SMALLEST = { land: 0.2, lakes: 0.85 };

const here = import.meta.dirname;
const downloads = resolve(here, "../../data/natural-earth");

async function features(name) {
  const path = join(downloads, `${name}.geojson`);
  if (!existsSync(path)) {
    const answer = await fetch(`${SOURCE}/${name}.geojson`);
    if (!answer.ok) throw new Error(`${name}: ${answer.status}`);
    mkdirSync(downloads, { recursive: true });
    writeFileSync(path, Buffer.from(await answer.arrayBuffer()));
  }
  const bytes = readFileSync(path);
  const sum = createHash("sha256").update(bytes).digest("hex");
  if (sum !== FILES[name]) throw new Error(`${path} is not the file expected: ${sum}`);
  return JSON.parse(bytes).features;
}

const round = (x) => Math.round(x * 100) / 100;

function lines({ type, coordinates: c }) {
  if (type === "LineString") return [c];
  if (type === "Polygon" || type === "MultiLineString") return c;
  if (type === "MultiPolygon") return c.flat();
  throw new Error(type);
}

function thin(line) {
  const points = line.map(([x, y]) => [round(x), round(y)]);
  const kept = [points[0]];
  for (const p of points.slice(1, -1)) {
    const last = kept.at(-1);
    if (Math.abs(p[0] - last[0]) + Math.abs(p[1] - last[1]) >= STEP) kept.push(p);
  }
  kept.push(points.at(-1));
  return kept;
}

function size(line) {
  const span = (i) => Math.max(...line.map((p) => p[i])) - Math.min(...line.map((p) => p[i]));
  return span(0) + span(1);
}

const outlines = async (name) => (await features(name)).flatMap((f) => lines(f.geometry)).map(thin);
const closed = (all, least) => all.filter((l) => l.length >= 4 && size(l) >= least);

const land = closed(await outlines("ne_50m_land"), SMALLEST.land);
const lakes = closed(await outlines("ne_50m_lakes"), SMALLEST.lakes);
const borders = await outlines("ne_50m_admin_0_boundary_lines_land");

// Name, country, longitude, latitude, rank; then, where there is one, the plain spelling and the
// corrected time zone. By rank, and within a rank the larger city first, since the page offers only
// a few. The position is the point itself: the columns beside it differ from it for some cities.
const places = (await features("ne_10m_populated_places_simple"))
  .sort(
    ({ properties: a }, { properties: b }) => a.scalerank - b.scalerank || b.pop_max - a.pop_max,
  )
  .map(({ properties: p, geometry }) => {
    const [longitude, latitude] = geometry.coordinates;
    const plain = p.nameascii && p.nameascii !== p.name ? p.nameascii : "";
    return [p.name, p.adm0name, round(longitude), round(latitude), p.scalerank, plain, ""];
  });

const clock = (zone, date) =>
  date.toLocaleString("en-GB", { timeZone: zone, dateStyle: "short", timeStyle: "short" });

const temporary = mkdtempSync(join(tmpdir(), "zones-"));
let corrected = 0;
try {
  const options = ["--prefix", temporary, "--no-save", "--no-audit", "--no-fund", "--ignore-scripts"];
  execFileSync("npm", ["install", ...options, GEO_TZ], { stdio: "inherit" });
  const { find } = createRequire(join(temporary, "node_modules/"))("geo-tz");
  for (const place of places) {
    const [, , longitude, latitude] = place;
    const quick = lookup(latitude, longitude);
    // In some places two clocks are in use, as in Urumqi. Either of them is right.
    const exact = find(latitude, longitude);
    if (exact.every((zone) => DATES.some((d) => clock(quick, d) !== clock(zone, d)))) {
      place[6] = exact[0];
      corrected++;
    }
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
for (const place of places) while (place.at(-1) === "") place.pop();

const world = { land, lakes, borders, places };
writeFileSync(join(here, "world.json"), JSON.stringify(world));
for (const [name, list] of Object.entries(world)) {
  console.log(`${name}: ${list.length}, ${Math.round(JSON.stringify(list).length / 1000)} KB`);
}
console.log(`time zones corrected: ${corrected} of ${places.length}`);
