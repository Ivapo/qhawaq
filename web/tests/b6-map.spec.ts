// Gate B6, points 1 and 12: the map, the two themes and the city names.

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import type { Page } from "@playwright/test";

import {
  boxes,
  clear,
  dragTo,
  firstView,
  look,
  middle,
  over,
  place,
  type Point,
  rgb,
  same,
  show,
  turn,
  under,
  up,
  type View,
} from "./look";
import { calls, expect, open, START_MS, test } from "./setup";

test.use({ stepped: true });

type City = [name: string, country: string, lon: number, lat: number, rank: number];
const world: { land: [number, number][][]; places: City[] } = JSON.parse(
  readFileSync(resolve(import.meta.dirname, "../map-data/world.json"), "utf8"),
);

/** The colours of §2.11, written here again. */
const COLOURS = {
  dark: { sea: "#142744", land: "#33496a", night: "#040810", footer: "#070e1a", names: "#c4d0e4" },
  light: { sea: "#cfdfe9", land: "#f3f5f1", night: "#142042", footer: "#ffffff", names: "#c4d0e4" },
} as const;
const SATELLITE = rgb("#3fe0f5");

const NOW = START_MS / 1000;
/** The page's clock after `open`. */
const SHOWN = NOW;

const satellites = (() => {
  let found: number[] | undefined;
  return () => (found ??= calls([["ground_points", SHOWN]])[0] as number[]);
})();

/** Each coastline with the box around it, so that most of them need no look. */
const land = world.land.map((ring) => {
  const [lons, lats] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
  return { ring, east: Math.max(...lons), south: Math.min(...lats), north: Math.max(...lats) };
});

/** Whether a point is on land, by counting the coastlines to one side of it. */
function onLand(latitude: number, longitude: number): boolean {
  let inside = false;
  for (const { ring, east, south, north } of land) {
    if (longitude > east || latitude < south || latitude > north) continue;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [[x1, y1], [x2, y2]] = [ring[i], ring[j]];
      if (y1 > latitude === y2 > latitude) continue;
      if (longitude < x1 + ((latitude - y1) / (y2 - y1)) * (x2 - x1)) inside = !inside;
    }
  }
  return inside;
}

/** The same "random" numbers in every run. */
function random(seed: number) {
  return () => {
    seed = (seed * 48271) % 2147483647;
    return seed / 2147483647;
  };
}

/** Points at sea that can be seen: 20 by day and 20 with the Sun 12 deg down or more, ten of each on each
 * side of the map, or as near to ten as the view allows. */
async function seaPoints(page: Page, view: View) {
  const covered = await boxes(page);
  const next = random(7);
  const points = satellites();
  const spots = satelliteNames().map((_, i) => place(view, points[3 * i], points[3 * i + 1]));
  const candidates: { at: Point; where: [number, number] }[] = [];
  while (candidates.length < 900) {
    const at: Point = [12 + next() * (view.w - 24), 12 + next() * (view.h - 24)];
    if (!clear(covered, at, 12)) continue;
    // Not where a satellite is, with its glow.
    if (spots.some(([x, y]) => Math.hypot(x - at[0], y - at[1]) < 14)) continue;
    const near = [
      [0, 0],
      [-6, -6],
      [6, -6],
      [-6, 6],
      [6, 6],
    ].map(([dx, dy]) => under(view, [at[0] + dx, at[1] + dy]));
    if (near.some(([lat, lon]) => Math.abs(lat) > 84 || onLand(lat, lon))) continue;
    candidates.push({ at, where: near[0] });
  }
  const [heights] = calls([["sun_elevations_at", SHOWN, candidates.flatMap((c) => c.where)]]) as [number[]];
  const pick = (good: (h: number) => boolean) => {
    const all = candidates.filter((_, i) => good(heights[i]));
    const sides = [all.filter((c) => c.at[0] < view.w / 2), all.filter((c) => c.at[0] >= view.w / 2)];
    const west = sides[0].slice(0, Math.max(10, 20 - sides[1].length));
    const points = [...west, ...sides[1].slice(0, 20 - west.length)];
    return { points, west: west.length, east: points.length - west.length };
  };
  return { day: pick((h) => h > 0), night: pick((h) => h <= -12) };
}

/** Each side of the map must have at least this many of each kind. */
const EACH_SIDE = 5;

test("1: the map fills the window down to the footer", async ({ page, images }) => {
  await open(page);
  const view = await firstView(page);
  const window = page.viewportSize()!;
  const footer = (await page.locator("footer").boundingBox())!;
  expect(view.w).toBe(window.width);
  expect(view.h).toBeCloseTo(footer.y, 1);
  expect(footer.y + footer.height).toBeCloseTo(window.height, 1);

  const picture = await look(page);
  const [w, h] = [view.w, footer.y];
  const corners: Point[] = [
    [2, 2],
    [w - 2, 2],
    [2, h - 2],
    [w - 2, h - 2],
  ];
  const { sea, land, night } = COLOURS.dark;
  for (const [i, square] of (await picture.around(corners, 1)).entries()) {
    const ofMap = square.pixels.some((p) =>
      [sea, land].some((ground) => {
        for (let a = 0; a <= 0.86; a += 0.02) if (same(p, over(rgb(night), a, rgb(ground)))) return true;
        return false;
      }),
    );
    expect(ofMap, `corner ${i}: ${square.pixels[0]}`).toBe(true);
  }
  expect(images).toEqual([]);
});

test("1: satellites are where the native engine puts them", async ({ page }) => {
  await open(page);
  const view = await firstView(page);
  const covered = await boxes(page);
  const names = satelliteNames();
  const points = satellites();
  const spots = names
    .map((name, i) => ({ name, at: place(view, points[3 * i], points[3 * i + 1]) }))
    .filter(({ at }) => at[0] > 10 && at[0] < view.w - 10 && at[1] > 10 && at[1] < view.h - 10)
    .filter(({ at }) => clear(covered, at, 5));
  // Alone, so that the name under the pointer can only be its own.
  const alone = spots.filter((a) => spots.every((b) => a === b || Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > 30));
  expect(alone.length).toBeGreaterThanOrEqual(5);
  const five = alone.slice(0, 5);
  const picture = await look(page);
  expect(await picture.has(five.map((s) => s.at), SATELLITE, 3)).toEqual([true, true, true, true, true]);
  // A map drawn 12 pixels off would not pass.
  const off = await picture.has(five.map((s): Point => [s.at[0] + 12, s.at[1]]), SATELLITE, 3);
  expect(off.filter(Boolean).length).toBeLessThan(5);

  for (const { name, at } of five) {
    if (page.viewportSize()!.width > 400) {
      await page.mouse.move(...at);
      await page.clock.runFor(20);
      await expect(page.locator(".map-name.city")).toHaveText(name);
    }
    await page.mouse.click(...at);
    await page.clock.runFor(20);
    const panel = page.getByRole("region", { name });
    await expect(panel.getByRole("heading", { name })).toBeVisible();
    await panel.getByRole("button", { name: "Close" }).click();
    await page.clock.runFor(20);
  }
});

function satelliteNames(): string[] {
  const list = JSON.parse(
    readFileSync(resolve(import.meta.dirname, "../../fixtures/iceye-2026-12-30.json"), "utf8"),
  ) as { OBJECT_NAME: string }[];
  return list.map((s) => s.OBJECT_NAME);
}

for (const theme of ["dark", "light"] as const) {
  test(`1 and 12: night is where the native engine has it, ${theme}`, async ({ page }) => {
    await open(page);
    if (theme === "light") {
      await page.getByRole("button", { name: "Use the light theme" }).click();
      await page.clock.runFor(20);
    }
    let view = await firstView(page);
    let found = await seaPoints(page, view);
    const both = () => [found.day, found.night].every((k) => Math.min(k.west, k.east) >= EACH_SIDE);
    if (!both()) {
      // A phone shows a third of the world at first, and the card covers the night of one side. Zoomed
      // out it shows all of it, under the card.
      const k = view.w / 360;
      for (let at = view.k; at > k; at /= 1.6) await page.getByRole("button", { name: "Zoom out" }).click();
      await page.clock.runFor(20);
      view = { ...view, k, y: 0 };
      found = await seaPoints(page, view);
      console.log("with the whole world in the window");
    }
    const { day, night } = found;
    expect(both()).toBe(true);
    expect(day.points).toHaveLength(20);
    expect(night.points).toHaveLength(20);
    console.log(`${theme}: day ${day.west} west, ${day.east} east; night ${night.west} west, ${night.east} east`);
    const picture = await look(page);
    const value = async (points: { at: Point }[]) =>
      (await picture.around(points.map((p) => p.at), 2)).map(middle);
    const [bright, dark] = [await value(day.points), await value(night.points)];
    expect(Math.max(...dark)).toBeLessThan(Math.min(...bright));

    // The sea by day against the sea by night, as the picture has them.
    const typical = (all: number[]) => [...all].sort((a, b) => a - b)[10];
    const ratio = (Math.max(...bright) + 0.05) / (typical(dark) + 0.05);
    console.log(`${theme}: sea by day against night ${ratio.toFixed(2)} to 1`);
    expect(ratio).toBeGreaterThanOrEqual(1.25);
  });
}

const footerColour = async (page: Page) => {
  const { x, y, height } = (await page.locator("footer").boundingBox())!;
  const picture = await look(page);
  return (await picture.at([[x + 150, y + height - 3]]))[0];
};

test("12: a first visit is dark and without names, and a choice is kept", async ({ page }) => {
  await open(page);
  const names = page.getByRole("button", { name: "City names" });
  await expect(names).toHaveAttribute("aria-pressed", "false");
  expect(same(await footerColour(page), rgb(COLOURS.dark.footer), 3)).toBe(true);

  await names.click();
  await page.getByRole("button", { name: "Use the light theme" }).click();
  await page.clock.runFor(20);
  await expect(names).toHaveAttribute("aria-pressed", "true");
  expect(same(await footerColour(page), rgb(COLOURS.light.footer), 3)).toBe(true);

  await page.reload();
  await page.locator("footer").waitFor();
  await expect(names).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Use the dark theme" })).toBeVisible();
  expect(same(await footerColour(page), rgb(COLOURS.light.footer), 3)).toBe(true);
});

for (const theme of ["dark", "light"] as const) {
  test(`12: a reload shows no other theme first, ${theme}`, async ({ page }) => {
    await open(page);
    if (theme === "light") await page.getByRole("button", { name: "Use the light theme" }).click();
    await page.clock.runFor(20);
    const footer = (await page.locator("footer").boundingBox())!;

    const tools = await page.context().newCDPSession(page);
    const frames: string[] = [];
    tools.on("Page.screencastFrame", ({ data, sessionId }) => {
      frames.push(data);
      void tools.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    });
    await tools.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
    await page.reload();
    await page.locator("footer").waitFor();
    for (let i = 0; i < 10; i++) {
      await page.clock.runFor(50);
      await page.waitForTimeout(30);
    }
    await tools.send("Page.stopScreencast");

    const other = COLOURS[theme === "dark" ? "light" : "dark"].footer;
    let own = 0;
    for (const frame of frames) {
      const picture = await show(page, frame);
      const row = await picture.row(100, footer.y + footer.height - 4, 60);
      expect(row.filter((p) => same(p, rgb(other)))).toEqual([]);
      if (row.every((p) => same(p, rgb(COLOURS[theme].footer)))) own++;
    }
    console.log(`${theme}: ${frames.length} frames recorded, ${own} with its own footer`);
    expect(own).toBeGreaterThan(0);
  });
}

/** Zooms in twice from the first view, about the window's middle. */
async function closer(page: Page): Promise<View> {
  const view = await firstView(page);
  for (let i = 0; i < 2; i++) await page.getByRole("button", { name: "Zoom in" }).click();
  await page.clock.runFor(20);
  return { ...view, k: view.k * 1.6 * 1.6 };
}

/** Ranks that are named at a scale, by the table in §2.11. */
function rankAt(view: View) {
  if (view.k < (1.7 * view.w) / 360) return -1;
  return view.k < 8 ? 1 : view.k < 14 ? 2 : view.k < 30 ? 3 : 7;
}

async function citiesInSight(page: Page, view: View, apart: number) {
  const covered = await boxes(page);
  const listed = world.places
    .filter((c) => c[4] <= rankAt(view))
    .map((c) => ({ name: c[0], rank: c[4], where: [c[3], c[2]] as const, at: place(view, c[3], c[2]) }))
    .filter(({ at: [x, y] }) => x > 5 && x < view.w - 90 && y > 10 && y < view.h - 10);
  return listed
    .filter((c) => clear(covered, c.at, 0) && clear(covered, [c.at[0] + 90, c.at[1]], 5))
    .filter((c) => listed.every((d) => c === d || Math.hypot(c.at[0] - d.at[0], c.at[1] - d.at[1]) > apart));
}

test("12: with names off, a city under the pointer shows its name, and a click takes it", async ({ page }) => {
  await open(page);
  const points = satellites();
  let view = await closer(page);
  const seen = new Set<string>();
  // On a phone there are not five in one view.
  for (let i = 0; i < 6 && seen.size < 5; i++) {
    const free = (at: Point) =>
      satelliteNames().every((_, i) => {
        const s = place(view, points[3 * i], points[3 * i + 1]);
        return Math.hypot(s[0] - at[0], s[1] - at[1]) > 20;
      });
    const cities = (await citiesInSight(page, view, 26)).filter((c) => free(c.at) && !seen.has(c.name));
    for (const { name, at } of cities.slice(0, 5 - seen.size)) {
      await page.mouse.move(at[0] + 4, at[1] - 3);
      await page.clock.runFor(20);
      await expect(page.locator(".map-name.city")).toHaveText(name);
      // Farther than 12 pixels away it does not. The browser cuts off parts of a pixel.
      await page.mouse.move(at[0] + 14, at[1]);
      await page.clock.runFor(20);
      await expect(page.locator(".map-name.city")).not.toHaveText(name);
      await page.mouse.click(at[0] + 4, at[1] - 3);
      await page.clock.runFor(20);
      // The chosen place has its name on the map, with names off.
      await expect(page.locator(".map-name").first()).toHaveText(name);
      await expect(page.locator(".map-name").first()).toBeVisible();
      seen.add(name);
      if (await page.getByRole("button", { name: "Back to the examples" }).count()) {
        await page.getByRole("button", { name: "Back to the examples" }).click();
        await page.clock.runFor(20);
      }
    }
    if (seen.size < 5) {
      const [lat, lon] = under(view, [0.95 * view.w, view.h / 2]);
      view = await dragTo(page, view, lat, lon, [0.05 * view.w, view.h / 2]);
      await page.clock.runFor(20);
    }
  }
  expect([...seen]).toHaveLength(5);
});

test("12: with names on, cities have their names", async ({ page }) => {
  await open(page);
  let view = await firstView(page);
  // To just under the scale from which every rank is named, by the button and the wheel. In this
  // browser, at two pixels to the point, one call of the wheel is half a notch: 0.1 in the exponent.
  // That is this page's own, and a wrong scale here would miss every name.
  const ways = [0, 1, 2, 3, 4].flatMap((presses) =>
    Array.from({ length: 24 }, (_, turns) => ({ presses, turns, k: view.k * 1.6 ** presses * Math.exp(0.1 * turns) })),
  );
  const { presses, turns, k } = ways.filter((w) => w.k < 29.6).sort((a, b) => b.k - a.k)[0];
  for (let i = 0; i < presses; i++) await page.getByRole("button", { name: "Zoom in" }).click();
  await page.mouse.move(view.w / 2, view.h / 2);
  for (let i = 0; i < turns; i++) await page.mouse.wheel(0, -100);
  await page.waitForTimeout(100);
  view = { ...view, k };
  const listed = world.places.filter((c) => c[4] <= 3);
  const far = (a: City, b: City) =>
    Math.hypot(turn(a[2] - b[2]) * view.k, (up(a[3]) - up(b[3])) * view.k) > 120;
  const alone = listed
    .filter((a) => a[4] <= 1 && listed.every((b) => a === b || far(a, b)))
    .sort((a, b) => a[2] - b[2]);
  const button = page.getByRole("button", { name: "City names" });
  const colour = rgb(COLOURS.dark.names);
  const found: string[] = [];
  const at: Point = [view.w / 2 - 45, view.h / 2];
  // The name stands to the right of the city.
  const beside = [12, 20, 28].map((dx): Point => [at[0] + dx, at[1]]);
  for (const [name, , lon, lat] of alone) {
    view = await dragTo(page, view, lat, lon, at);
    await page.mouse.move(view.w / 2, 5);
    await page.clock.runFor(20);
    const without = await (await look(page)).has(beside, colour, 5);
    if (without.some(Boolean)) continue; // Something else of that colour is there.
    await button.click();
    await page.mouse.move(view.w / 2, 5);
    await page.clock.runFor(20);
    const withNames = await (await look(page)).has(beside, colour, 5);
    await button.click();
    expect(withNames.filter(Boolean).length, name).toBeGreaterThanOrEqual(2);
    found.push(name);
  }
  console.log(`named at ${k.toFixed(1)}: ${found.join(", ")}`);
  expect(found.length).toBeGreaterThanOrEqual(10);
});
