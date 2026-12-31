// Gate B12: the calls that the heaviest frame of the live map makes take under 4 ms.
//
//     node crates/wasm/tests/speed.mjs
//
// Build the WebAssembly first (`npm --prefix web run wasm`), and let nothing else run: this measures
// time. 600 rounds after 60 to warm up. Each round makes every call once, as the page will, with
// reading its JSON counted. A round moves on by one frame at 300 times real speed, and follows
// another satellite.

import { readFileSync } from "node:fs";
import { cpus } from "node:os";
import { resolve } from "node:path";

import load, { Engine } from "../pkg/qhawaq_wasm.js";

const WARM_UP = 60;
const ROUNDS = 600;
const LIMIT_MS = 4;

const repo = resolve(import.meta.dirname, "../../..");
await load({ module_or_path: readFileSync(resolve(repo, "crates/wasm/pkg/qhawaq_wasm_bg.wasm")) });
const engine = new Engine(readFileSync(resolve(repo, "fixtures/iceye-2026-12-30.json"), "utf8"));
const from = Date.parse("2026-12-30T16:00:00Z") / 1000;

/** Points spread evenly over the Earth, the same in every run (a golden spiral). */
function spread(count) {
  const points = new Float64Array(2 * count);
  for (let i = 0; i < count; i++) {
    points[2 * i] = (Math.asin(1 - (2 * i + 1) / count) * 180) / Math.PI;
    points[2 * i + 1] = ((i * 137.50776405) % 360) - 180;
  }
  return points;
}

const latitudes = Float64Array.from({ length: 176 }, (_, i) => 90 - (i * 180) / 175);
const longitudes = Float64Array.from({ length: 240 }, (_, i) => -180 + i * 1.5);
const cities = spread(7_342 + 64 + 1);
const sphere = spread(9_000);

// Name, how many times in the frame, and the call. `sink` keeps every answer in use.
let sink = 0;
const calls = [
  ["ground_points, 64 satellites", 13, (t, i) => (sink += engine.ground_points(t - i * 35)[0])],
  ["reach, one satellite", 1, (t, i, n) => (sink += JSON.parse(engine.reach(n % 64, t)).height_km)],
  ["sun_elevations, 176 x 240", 1, (t) => (sink += engine.sun_elevations(t, latitudes, longitudes)[0])],
  ["sun_elevations_at, 7,407 points", 1, (t) => (sink += engine.sun_elevations_at(t, cities)[0])],
  ["sun_elevations_at, 9,000 points", 1, (t) => (sink += engine.sun_elevations_at(t, sphere)[0])],
  ["ground_track, 231 moments", 1, (t, i, n) => (sink += engine.ground_track(n % 64, t, 25, 231)[0])],
];

const times = calls.map(() => []);
const totals = [];
for (let n = 0; n < WARM_UP + ROUNDS; n++) {
  const t = from + n * 5;
  let total = 0;
  for (const [k, [, count, call]] of calls.entries()) {
    const before = performance.now();
    for (let i = 0; i < count; i++) call(t, i, n);
    const took = performance.now() - before;
    total += took;
    if (n >= WARM_UP) times[k].push(took);
  }
  if (n >= WARM_UP) totals.push(total);
}

const at = (list, q) => list.toSorted((a, b) => a - b)[Math.ceil(q * list.length) - 1];
const row = (name, count, list) =>
  console.log(
    `${name.padEnd(34)} ${String(count).padStart(3)}  ` +
      [0.5, 0.95, 1].map((q) => at(list, q).toFixed(3).padStart(8)).join(" "),
  );
console.log(`B12 on ${cpus()[0].model}, Node ${process.version}, ${ROUNDS} rounds. Times in ms.`);
console.log(`${"Call".padEnd(34)} ${"n".padStart(3)}    median      95%  largest`);
for (const [k, [name, count]] of calls.entries()) row(name, count, times[k]);
row("The whole frame", 18, totals);

// In the worker, not in a frame: printed only.
const helsinki = [60.17, 24.94];
const light = [];
const searches = [];
for (let n = 0; n < 70; n++) {
  const before = performance.now();
  sink += JSON.parse(engine.day_and_night(...helsinki, from + n * 86_400, 72)).periods.length;
  if (n >= 10) light.push(performance.now() - before);
}
for (let n = 0; n < 12; n++) {
  const before = performance.now();
  sink += JSON.parse(engine.search(...helsinki, 0, from, 72)).satellites.length;
  if (n >= 2) searches.push(performance.now() - before);
}
console.log("Not in the frame, printed only:");
row("day_and_night, 72 h", 1, light);
row("search, Helsinki, 72 h", 1, searches);

const slowest = at(totals, 0.95);
const passed = slowest < LIMIT_MS && Number.isFinite(sink);
console.log(`95% of frames under ${slowest.toFixed(3)} ms, limit ${LIMIT_MS}: ${passed ? "passed" : "FAILED"}`);
process.exitCode = passed ? 0 : 1;
