// Gate A8: the native engine and the WebAssembly one agree, on the inputs of gate A1.
//
//     node --test crates/wasm/tests/native_vs_wasm.mjs
//
// Build the WebAssembly first (`npm --prefix web run wasm`). Both answers are JSON from the same
// types, so they are walked side by side: the same keys, the same words, and numbers within the
// tolerance of prediction PR5: 1 ms for a time, 1e-6 for everything else. The second test does the
// same for the calls of the live map, and tries what each must refuse.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

import load, { Engine } from "../pkg/qhawaq_wasm.js";

const repo = resolve(import.meta.dirname, "../../..");
const LIST = "fixtures/iceye-2026-12-30.json";
const START = "2026-12-30T16:00:00Z";
const reference = JSON.parse(readFileSync(resolve(repo, "fixtures/r1-reference.json"), "utf8"));
const places = reference.targets.map((t) => [t.latitude, t.longitude]);

const TIMES = new Set(["time", "searched_to", "from", "to", "epoch", "elements_epoch", "least_incidence_time"]);
let largest;

function compare(a, b, path, key) {
  assert.equal(typeof a, typeof b, path);
  if (typeof a === "number") {
    const off = Math.abs(a - b);
    if (TIMES.has(key)) largest.time = Math.max(largest.time, off);
    else if (off > largest.other) Object.assign(largest, { other: off, where: path });
    assert.ok(off <= (TIMES.has(key) ? 1e-3 : 1e-6), `${path}: ${a} and ${b}`);
  } else if (a !== null && typeof a === "object") {
    assert.deepEqual(Object.keys(a), Object.keys(b), path);
    for (const k of Object.keys(a)) compare(a[k], b[k], `${path}.${k}`, Array.isArray(a) ? key : k);
  } else {
    assert.equal(a, b, path);
  }
}

async function start() {
  largest = { time: 0, other: 0, where: "" };
  await load({ module_or_path: readFileSync(resolve(repo, "crates/wasm/pkg/qhawaq_wasm_bg.wasm")) });
  return new Engine(readFileSync(resolve(repo, LIST), "utf8"));
}

test("PR5: native and WebAssembly agree to 1 ms and 1e-6 deg", async () => {
  const args = ["run", "-q", "--offline", "--example", "results", "--", LIST, START, "72"];
  const text = execFileSync("cargo", [...args, ...places.map((p) => p.join(","))], {
    cwd: repo,
    maxBuffer: 1 << 28,
    encoding: "utf8",
  });
  const native = JSON.parse(text);

  const engine = await start();
  let opportunities = 0;
  let took = 0;
  for (const [i, [latitude, longitude]] of places.entries()) {
    const before = performance.now();
    const wasm = JSON.parse(engine.search(latitude, longitude, 0, Date.parse(START) / 1000, 72));
    took = Math.max(took, performance.now() - before);
    compare(native[i], wasm, reference.targets[i].name);
    for (const s of wasm.satellites) opportunities += s.outcome.list?.length ?? 0;
  }
  assert.ok(opportunities > 1000);
  console.log(
    `${opportunities} opportunities, ${places.length} places. Largest difference: ` +
      `${largest.time.toExponential(1)} s, ${largest.other.toExponential(1)} (${largest.where}). ` +
      `Slowest search ${took.toFixed(0)} ms.`,
  );
});

/** The numbers of a call as JSON would carry them: NaN becomes null. */
const plain = (numbers) => Array.from(numbers, (x) => (Number.isNaN(x) ? null : x));

test("the calls of the live map: native and WebAssembly agree, and refuse the same", async () => {
  const from = Date.parse(START) / 1000;
  const calls = [];
  for (let i = 0; i < 12; i++) {
    const utc = from + i * 6 * 3600 + 17.25;
    calls.push(["ground_points", utc]);
    calls.push(["sun_elevations", utc, [90, 60.17, 0, -33.9, -90], [-180, -78.5, 0, 24.94, 180]]);
    calls.push(["sun_elevations_at", utc, places.flat()]);
  }
  for (let satellite = 0; satellite < 64; satellite++) {
    calls.push(["ground_track", satellite, from, 25, 231]);
    for (const hours of [1, 30, 71]) calls.push(["reach", satellite, from + hours * 3600]);
    // Three weeks on, every set of elements is too old for an outline.
    calls.push(["reach", satellite, from + 21 * 86_400]);
  }
  for (const [latitude, longitude] of places) {
    for (const day of [0, 80, 172, 266, 356]) {
      calls.push(["day_and_night", latitude, longitude, from + day * 86_400, 72]);
    }
  }
  const good = calls.length;
  calls.push(
    ["ground_track", 64, from, 25, 1],
    ["reach", 64, from],
    ["sun_elevations", from, [91], [0]],
    ["sun_elevations", from, [0], [181]],
    ["sun_elevations_at", from, [91, 0]],
    ["sun_elevations_at", from, [0, 181]],
    ["sun_elevations_at", from, [10, 20, 30]],
    ["day_and_night", 91, 0, from, 24],
    ["day_and_night", 0, 181, from, 24],
  );

  const text = execFileSync("cargo", ["run", "-q", "--offline", "--example", "live", "--", LIST], {
    cwd: repo,
    input: JSON.stringify(calls),
    maxBuffer: 1 << 28,
    encoding: "utf8",
  });
  const native = JSON.parse(text);
  assert.equal(native.length, calls.length);

  const engine = await start();
  let outlines = 0;
  for (const [i, [name, ...args]] of calls.entries()) {
    const where = `${name} ${JSON.stringify(args).slice(0, 60)}`;
    // What the page passes: arrays of numbers as Float64Array.
    const passed = args.map((a) => (Array.isArray(a) ? Float64Array.from(a) : a));
    if (i >= good) {
      assert.throws(() => engine[name](...passed), (e) => String(e) === native[i].error, where);
      continue;
    }
    assert.equal(native[i]?.error, undefined, where);
    const answer = engine[name](...passed);
    const wasm = typeof answer === "string" ? JSON.parse(answer) : plain(answer);
    if (typeof answer !== "string") assert.ok(answer instanceof Float64Array, where);
    compare(native[i], wasm, where);
    if (name === "reach" && wasm.allowed.left) outlines++;
  }
  assert.equal(outlines, 3 * 64);
  console.log(
    `${calls.length} calls, ${calls.length - good} of them refused by both. Largest difference: ` +
      `${largest.time.toExponential(1)} s, ${largest.other.toExponential(1)} (${largest.where}).`,
  );
});
