// Gate B10: what the page asks for, and what the whole site holds.

import { readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync } from "node:zlib";

import { answered, expect, open, PLACES, test, type, typed } from "./setup";

test.use({ stepped: true });

const KB = 1000;
const dist = resolve(import.meta.dirname, "../dist");

test("the page asks for at most 750 KB, compressed", async ({ page }) => {
  const asked: Promise<[name: string, size: number, whole: number]>[] = [];
  // Every answer, from the first to the worker's first: a file asked for twice is here twice.
  page.on("response", (response) => {
    asked.push(
      response.body().then((body) => {
        const name = new URL(response.url()).pathname.split("/").at(-1) || "index.html";
        return [name, gzipSync(body, { level: 9 }).length, body.length];
      }),
    );
  });
  await open(page);
  await type(page, typed(PLACES.helsinki));
  await answered(page);
  const files = await Promise.all(asked);
  files.sort((a, b) => b[1] - a[1]);
  const sum = files.reduce((all, f) => all + f[1], 0);
  for (const [name, size, whole] of files) {
    console.log(`${(size / KB).toFixed(1).padStart(7)} KB of ${(whole / KB).toFixed(1).padStart(7)}  ${name}`);
  }
  console.log(`${(sum / KB).toFixed(1).padStart(7)} KB in ${files.length} answers`);
  expect(files.length).toBeGreaterThan(5);
  expect(sum).toBeLessThanOrEqual(750 * KB);
});

test("the whole site is at most 2.5 MB", () => {
  const files = readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
  const sizes = files.map((f) => statSync(join(f.parentPath, f.name)).size);
  const sum = sizes.reduce((a, b) => a + b, 0);
  console.log(`${files.length} files, ${(sum / 1e6).toFixed(2)} MB`);
  expect(sum).toBeLessThanOrEqual(2.5e6);
});
