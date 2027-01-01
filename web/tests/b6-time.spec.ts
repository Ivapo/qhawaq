// Gate B6, points 4 and 5: the controls of time, and a chance that is played.

import type { Page } from "@playwright/test";

import type { FleetResult, Reach } from "../src/engine";
import { type Chance, chancesOf, minute } from "./answers";
import { boxes, clear, dragTo, look, over, place, type Point, rgb, same, turn, up, type View } from "./look";
import { answered, calls, choose, expect, native, open, PLACES, START_MS, test, typed } from "./setup";

test.use({ stepped: true });

const NOW = START_MS / 1000;
const ZONE = "Europe/Madrid";
const [LATITUDE, LONGITUDE] = PLACES.helsinki;

let result: FleetResult | undefined;
let list: Chance[] | undefined;
const answer = () => (result ??= native([PLACES.helsinki], 24)[0]);
const chances = () => (list ??= chancesOf(answer()));

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const rows = (page: Page) => page.getByRole("group", { name: "Chances" }).getByRole("button");
const chosen = (page: Page) => page.locator(".chance[aria-pressed=true]");

/** The moment on the map, to the second, as the visitor reads it. */
async function clock(page: Page): Promise<number> {
  const text = (await page.getByLabel("Time on the map").textContent())!;
  const [, day, month, time] = text.split(" ");
  return Date.parse(`${day} ${month} ${month === "Dec" ? 2026 : 2027} ${time} GMT+0100`) / 1000;
}

const real = (page: Page) => page.evaluate(() => Date.now() / 1000);

test("4: before a place there are the controls and no strip", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("slider")).toHaveCount(0);
  await expect(button(page, "Next chance")).toHaveCount(0);
  await expect(button(page, "Live")).toHaveAttribute("aria-pressed", "true");
  expect(await clock(page)).toBeCloseTo(Math.floor(await real(page)), 0);

  for (const [name, speed] of [
    ["60×", 60],
    ["300×", 300],
  ] as const) {
    await button(page, name).click();
    await page.clock.runFor(16);
    const from = await clock(page);
    await page.clock.runFor(1600);
    expect(Math.abs((await clock(page)) - from - 1.6 * speed), name).toBeLessThan(0.03 * speed + 1);
    await expect(button(page, name)).toHaveAttribute("aria-pressed", "true");
  }
  await button(page, "Pause").click();
  await page.clock.runFor(16);
  const stopped = await clock(page);
  await page.clock.runFor(1600);
  expect(await clock(page)).toBe(stopped);
  await button(page, "Play").click();
  await page.clock.runFor(1600);
  expect(Math.abs((await clock(page)) - stopped - 96)).toBeLessThan(3);

  await button(page, "Live").click();
  await page.clock.runFor(16);
  expect(await clock(page)).toBeCloseTo(Math.floor(await real(page)), 0);

  await choose(page, "Helsinki");
  await expect(page.getByRole("slider")).toBeVisible();
  await expect(button(page, "Next chance")).toBeVisible();
});

test("4: dragging and clicking the strip sets the time", async ({ page }) => {
  await open(page);
  await choose(page, "Helsinki");
  const box = (await page.getByRole("slider").boundingBox())!;
  const perPixel = (24 * 3600) / box.width;
  const x = (start: number) => (start - NOW) / perPixel;
  const y = box.y + 40;
  await page.mouse.move(box.x + 3, y);
  await page.mouse.down();
  for (const part of [0.2, 0.45, 0.83]) {
    await page.mouse.move(box.x + part * box.width, y);
    await page.clock.runFor(16);
    expect(Math.abs((await clock(page)) - (NOW + part * 24 * 3600))).toBeLessThanOrEqual(2 * perPixel + 1);
  }
  await page.mouse.up();
  await page.clock.runFor(1600);
  expect(Math.abs((await clock(page)) - (NOW + 0.83 * 24 * 3600))).toBeLessThanOrEqual(2 * perPixel + 1);
  await expect(button(page, "Play")).toBeVisible();

  // A click on a mark plays its chance, and one elsewhere sets the time.
  const all = chances();
  const far = (at: number) => Math.min(...all.map((c) => Math.abs(x(c.start) - at)));
  const alone = all.findIndex((c, i) => x(c.start) > 20 && all.every((d, j) => i === j || Math.abs(x(c.start) - x(d.start)) > 3));
  await page.mouse.click(box.x + x(all[alone].start), y);
  await page.clock.runFor(16);
  await expect(chosen(page)).toHaveAttribute("aria-label", new RegExp(`^(about )?${minute(all[alone].start, ZONE)}`));
  const free = Array.from({ length: Math.floor(box.width) }, (_, i) => i).find((i) => i > 20 && far(i) > 9)!;
  await page.mouse.click(box.x + free, y);
  await page.clock.runFor(16);
  expect(Math.abs((await clock(page)) - (NOW + free * perPixel))).toBeLessThanOrEqual(2 * perPixel + 1);
});

test("4: Next chance, and what each control does to a chosen chance", async ({ page }) => {
  await open(page);
  await choose(page, "Helsinki");
  const all = chances();
  const is = async (index: number) => {
    await page.clock.runFor(16);
    await expect(chosen(page)).toHaveCount(1);
    await expect(rows(page).nth(index)).toHaveAttribute("aria-pressed", "true");
  };
  const first = all.findIndex((c) => c.end > NOW);
  await button(page, "Next chance").click();
  await is(first);
  await button(page, "Next chance").click();
  await is(first + 1);

  // With reduced motion a chosen chance is held still at the moment that its working describes.
  expect(await clock(page)).toBe(Math.floor(all[first + 1].o.shown.time));
  for (const name of ["60×", "300×"]) {
    const from = await clock(page);
    await button(page, name).click();
    await is(first + 1);
    expect((await clock(page)) - from).toBeLessThan(10);
  }
  await button(page, "Pause").click();
  await is(first + 1);
  const box = (await page.getByRole("slider").boundingBox())!;
  await page.getByRole("slider").focus();
  await page.keyboard.press("End");
  await is(first + 1);
  await expect(chosen(page)).toHaveText(/passed$/);
  await page.keyboard.press("Home");
  await is(first + 1);
  await expect(chosen(page)).toHaveText(/on its way$/);

  // With none chosen it is the first that has not ended at the moment on the map.
  await button(page, "Live").click();
  await page.clock.runFor(16);
  await answered(page);
  await expect(chosen(page)).toHaveCount(0);
  const at = all.findIndex((c, i) => i > 5 && c.start - all[i - 1].end > 1200);
  const x = ((all[at - 1].end + 600 - NOW) / (24 * 3600)) * box.width;
  await page.mouse.move(box.x + 10, box.y + 40);
  await page.mouse.down();
  await page.mouse.move(box.x + x, box.y + 40);
  await page.mouse.up();
  await page.clock.runFor(16);
  const time = await clock(page);
  await button(page, "Next chance").click();
  await is(all.findIndex((c) => c.end > time));

  // After the last comes the first.
  await rows(page).last().click();
  await is(all.length - 1);
  await button(page, "Next chance").click();
  await is(0);
});

test("4: a place chosen with time moved ahead has the same answer", async ({ page }) => {
  await open(page);
  await choose(page, "Quito");
  const labels = () => rows(page).evaluateAll((all) => all.map((r) => r.getAttribute("aria-label")));
  const live = await labels();
  await choose(page, "Helsinki");
  await button(page, "300×").click();
  await page.clock.runFor(1600);
  await page.getByRole("slider").focus();
  await page.keyboard.press("End");
  await page.clock.runFor(16);
  await choose(page, "Quito");
  await expect(button(page, "Live")).toHaveAttribute("aria-pressed", "true");
  // The clock has gone on by a few seconds, so only the first row's wait can differ.
  expect((await labels()).slice(1)).toEqual(live.slice(1));
  expect(live.length).toBeGreaterThan(10);
});

// ---- A chance that is played ----

/** The view after a play has brought Helsinki to the middle of what is free. */
async function playView(page: Page): Promise<View> {
  const { width: w, height: h } = (await page.locator("canvas.map").boundingBox())!;
  const card = (await page.getByRole("region", { name: "Place" }).boundingBox())!;
  const time = (await page.getByRole("region", { name: "Time" }).boundingBox())!;
  const above = card.width > w / 2;
  const x = above ? w / 2 : (card.x + card.width + w) / 2;
  const y = ((above ? card.y + card.height : 0) + time.y) / 2;
  const k = (Math.min(w, 1.35 * h) * 111 * Math.cos((LATITUDE * Math.PI) / 180)) / 3300;
  return { w, h, k, lon: LONGITUDE - (x - w / 2) / k, y: up(LATITUDE) + (y - h / 2) / k };
}

const PLACE = rgb("#ff8abb");

/** One to the left and one to the right, with a satellite well away from the place and well inside the
 * window, so that a line between them can be seen. */
function example(side: "left" | "right"): Chance {
  const found = chances().find((c) => {
    if (c.o.shown.side !== side || c.start - NOW < 1800 || c.end - c.start < 25) return false;
    const { distance_km } = c.o.ground;
    return distance_km > 350 && distance_km < 560;
  });
  return found!;
}

const groundPoint = (satellite: number, times: number[]) =>
  (calls(times.map((t) => ["ground_points", t] as const)) as number[][]).map(
    (all) => [all[3 * satellite], all[3 * satellite + 1]] as const,
  );

test.describe("5: a play", () => {
  // Some hundred pictures each.
  test.describe.configure({ timeout: 180_000 });
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  for (const side of ["left", "right"] as const) {
    test(`5: the place is lit from the start to the end, ${side}`, async ({ page }) => {
      const chance = example(side);
      await open(page);
      await choose(page, typed([LATITUDE, LONGITUDE]));
      await page.clock.runFor(1200);
      await rows(page).nth(chances().indexOf(chance)).click();
      await page.clock.runFor(1500);
      await expect(chosen(page)).toHaveText(/(±[\d.]+\s(s|min)|not\smeasured)on its way$/);
      const view = await playView(page);

      // Where the satellite is at each second near both ends.
      const seconds = [chance.start, chance.end].flatMap((edge) =>
        Array.from({ length: 24 }, (_, i) => Math.floor(edge) - 14 + i),
      );
      const where = new Map(groundPoint(chance.satellite, seconds.map((s) => s + 0.5)).map((p, i) => [seconds[i], p]));
      const mark = place(view, LATITUDE, LONGITUDE);

      const seen = { lit: 0, not: 0, edge: 0 };
      const row = chosen(page);
      for (const edge of [chance.start, chance.end]) {
        // The last seconds before it are walked frame by frame.
        while ((await clock(page)) < edge - 10) await page.clock.runFor(edge - (await clock(page)) > 60 ? 320 : 64);
        for (;;) {
          await page.clock.runFor(16);
          const second = await clock(page);
          if (second > edge + 7) break;
          const satellite = where.get(second);
          if (!satellite) continue;
          const [sx, sy] = place(view, ...satellite);
          const line = [0.4, 0.55, 0.7].map((f): Point => [mark[0] + f * (sx - mark[0]), mark[1] + f * (sy - mark[1])]);
          const picture = await look(page);
          const [middle] = await picture.at([mark]);
          const onLine = await picture.has(line, PLACE, 3);
          const state = await row.locator("> span").last().textContent();
          const label = `${new Date(second * 1000).toISOString()}, open ${chance.start.toFixed(2)} to ${chance.end.toFixed(2)}`;
          if (second >= chance.start && second + 1 <= chance.end) {
            expect([same(middle, PLACE), ...onLine, state], label).toEqual([true, true, true, true, "now"]);
            seen.lit++;
          } else if (second + 1 <= chance.start || second > chance.end) {
            expect([same(middle, PLACE), ...onLine], label).toEqual([false, false, false, false]);
            expect(state, label).toBe(second < chance.start ? "on its way" : "passed");
            seen.not++;
          } else seen.edge++;
        }
      }
      console.log(`${side}: ${chance.name}, ${seen.lit} frames lit, ${seen.not} not, ${seen.edge} on an edge`);
      expect(seen.lit).toBeGreaterThan(20);
      expect(seen.not).toBeGreaterThan(20);

      // It goes on for 100 s, and pauses.
      await page.clock.runFor(3000);
      expect(await clock(page)).toBe(Math.floor(chance.end + 100));
      await expect(button(page, "Play")).toBeVisible();
      await page.clock.runFor(1000);
      expect(await clock(page)).toBe(Math.floor(chance.end + 100));
    });

    test(`5: the areas are the engine's, ${side}`, async ({ page }) => {
      const chance = example(side);
      await open(page);
      await choose(page, typed([LATITUDE, LONGITUDE]));
      await rows(page).nth(chances().indexOf(chance)).click();
      await page.clock.runFor(1500);
      let view = await playView(page);
      while ((await clock(page)) < chance.start - 20) await page.clock.runFor(160);
      while ((await clock(page)) < chance.start + 10) await page.clock.runFor(16);
      await button(page, "Pause").click();
      await page.clock.runFor(16);
      const second = await clock(page);
      // In a small window the lower part is too thin for points 10 pixels inside it. The buttons zoom
      // about the window's middle, and then the satellite goes to the middle of what is free.
      if (view.k < 18) {
        const presses = Math.ceil(Math.log(24 / view.k) / Math.log(1.6));
        for (let i = 0; i < presses; i++) await button(page, "Zoom in").click();
        const [at] = groundPoint(chance.satellite, [second + 0.5]);
        const middle = place(view, LATITUDE, LONGITUDE);
        view = await dragTo(page, { ...view, k: view.k * 1.6 ** presses }, ...at, middle);
      }
      await page.clock.runFor(32);
      // With the shadow round each, which darkens an area less evenly than the ground.
      const covered = (await boxes(page)).map((b) => ({
        x: b.x - 24,
        y: b.y - 16,
        width: b.width + 48,
        height: b.height + 64,
      }));
      const coverNames = async () => {
        for (const label of await page.locator(".map-name").all()) {
          const box = await label.boundingBox();
          if (box) covered.push(box);
        }
      };
      await coverNames();
      await page.mouse.move(view.w / 2, 2);
      await page.clock.runFor(16);
      const withAreas = await look(page);

      // The same moment and the same ground, with another satellite followed that is far away.
      const points = calls([["ground_points", second + 0.5]])[0] as number[];
      const count = points.length / 3;
      const away = Array.from({ length: count }, (_, i) => i).find(
        (i) => Math.abs(turn(points[3 * i + 1] - LONGITUDE)) > 100 && Math.abs(points[3 * i]) < 40,
      )!;
      const names = answer().satellites.map((s) => s.satellite.name);
      await page.getByLabel("Find a place or a satellite").fill(names[away]);
      await page.keyboard.press("Enter");
      await page.clock.runFor(32);
      expect(await clock(page)).toBe(second);
      const bare = await look(page);
      await coverNames(); // The place's name can be on its other side now.

      const [reach] = calls([["reach", chance.satellite, second + 0.5]]) as [Reach];
      const outline = (corners: Reach["allowed"]["left"]) =>
        corners!.map(([lat, lon]) => place(view, lat, lon));
      const allowed = [outline(reach.allowed.left), outline(reach.allowed.right)];
      const good = [outline(reach.good.left), outline(reach.good.right)];
      const edges = [...allowed, ...good];
      const track = groundPoint(chance.satellite, Array.from({ length: 101 }, (_, i) => second - 200 + 4 * i));
      const path = track.map((p) => place(view, ...p));
      const mark = place(view, LATITUDE, LONGITUDE);
      const satellite = place(view, points[3 * chance.satellite], points[3 * chance.satellite + 1]);

      const kinds: Record<"good" | "lower" | "outside", Point[]> = { good: [], lower: [], outside: [] };
      const near = Math.max(...edges.flat().map(([x]) => Math.abs(x - satellite[0]))) + 60;
      let seed = 11;
      const random = () => {
        seed = (seed * 48271) % 2147483647;
        return seed / 2147483647;
      };
      for (let i = 0; i < 40_000; i++) {
        const at: Point = [satellite[0] + (2 * random() - 1) * near, satellite[1] + (2 * random() - 1) * near];
        if (at[0] < 5 || at[0] > view.w - 5 || at[1] < 5 || at[1] > view.h - 5) continue;
        if (!clear(covered, at, 4)) continue;
        if (edges.some((e) => fromEdge(e, at) < 10)) continue;
        if (fromEdge([mark, satellite], at) < 8 || Math.hypot(at[0] - mark[0], at[1] - mark[1]) < 34) continue;
        if (Math.hypot(at[0] - satellite[0], at[1] - satellite[1]) < 34) continue;
        if (path.some((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) < 10)) continue;
        const kind = good.some((g) => inside(g, at)) ? "good" : allowed.some((a) => inside(a, at)) ? "lower" : "outside";
        const list = kinds[kind];
        if (list.length < 5 && list.every((p) => Math.hypot(p[0] - at[0], p[1] - at[1]) > 5)) list.push(at);
      }
      for (const [kind, points] of Object.entries(kinds)) {
        expect(points, kind).toHaveLength(5);
        const [a, b] = [await withAreas.at(points), await bare.at(points)];
        const colour = { good: rgb("#34d399"), lower: rgb("#fbbf24"), outside: null }[kind];
        for (const [i, ground] of b.entries()) {
          const wanted = colour ? over(colour, 0.42, ground) : ground;
          expect(same(a[i], wanted), `${kind} at ${points[i]}: ${a[i]}, not ${wanted.map(Math.round)}`).toBe(true);
          if (colour) expect(same(a[i], ground), `${kind}: no colour is laid over`).toBe(false);
        }
      }
    });
  }
});

function inside(ring: Point[], [x, y]: Point): boolean {
  let is = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[x1, y1], [x2, y2]] = [ring[i], ring[j]];
    if (y1 > y !== y2 > y && x < x1 + ((y - y1) / (y2 - y1)) * (x2 - x1)) is = !is;
  }
  return is;
}

/** How far a point is from the nearest edge of an outline, or from a line of two points. */
function fromEdge(ring: Point[], [x, y]: Point): number {
  let least = Number.POSITIVE_INFINITY;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[x1, y1], [x2, y2]] = [ring[j], ring[i]];
    const [dx, dy] = [x2 - x1, y2 - y1];
    const t = Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
    least = Math.min(least, Math.hypot(x1 + t * dx - x, y1 + t * dy - y));
  }
  return least;
}
