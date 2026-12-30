// Gate A8: the native engine and the WebAssembly one agree, on the inputs of gate A1.
//
//     node --test crates/wasm/tests/native_vs_wasm.mjs
//
// Build the WebAssembly first (`npm --prefix web run wasm`). Both answers are JSON from the same
// types, so they are walked side by side: the same keys, the same words, and numbers within the
// tolerance of prediction PR5: 1 ms for a time, 1e-6 for everything else.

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
const largest = { time: 0, other: 0, where: "" };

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

test("PR5: native and WebAssembly agree to 1 ms and 1e-6 deg", async () => {
  const args = ["run", "-q", "--offline", "--example", "results", "--", LIST, START, "72"];
  const text = execFileSync("cargo", [...args, ...places.map((p) => p.join(","))], {
    cwd: repo,
    maxBuffer: 1 << 28,
    encoding: "utf8",
  });
  const native = JSON.parse(text);

  await load({ module_or_path: readFileSync(resolve(repo, "crates/wasm/pkg/qhawaq_wasm_bg.wasm")) });
  const engine = new Engine(readFileSync(resolve(repo, LIST), "utf8"));
  let opportunities = 0;
  let took = 0;
  for (const [i, [latitude, longitude]] of places.entries()) {
    const start = performance.now();
    const wasm = JSON.parse(engine.search(latitude, longitude, 0, Date.parse(START) / 1000, 72));
    took = Math.max(took, performance.now() - start);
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
