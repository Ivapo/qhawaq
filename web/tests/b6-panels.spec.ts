// Gate B6, points 6, 7, 10 and 11: the panels and the line under the list, against the native engine.

import { writeFileSync } from "node:fs";

import type { Page } from "@playwright/test";

import type { FleetResult, Reach, Reason } from "../src/engine";
import { chancesOf, date, minute, plain } from "./answers";
import {
  answered,
  calls,
  choose,
  elements,
  expect,
  HOUR_MS,
  native,
  open,
  PLACES,
  START_MS,
  test,
  type,
  typed,
} from "./setup";

test.use({ stepped: true });

const NOW = START_MS / 1000;
const ZONE = "Europe/Madrid";
const HELSINKI = PLACES.helsinki;
/** 61 satellites pass 7 days of age in the 24 h after this, and 3 have passed them. */
const LATE_MS = Date.parse("2027-01-05T21:36:00Z");

const iso = (ms: number) => new Date(ms).toISOString();
const panel = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const line = (page: Page) => page.getByRole("button", { name: /Details and what is not known$/ });
const close = (page: Page) => page.getByRole("button", { name: "Close" });
const small = (page: Page) => page.viewportSize()!.width < 500;

/** A panel as it reads: its parts, each with its short names and values. */
async function facts(page: Page, name: string): Promise<[title: string, [name: string, value: string][]][]> {
  const found = await panel(page, name).evaluate((panel) =>
    [...panel.querySelectorAll(".facts > section")].map((part): [string, [string, string][]] => [
      part.querySelector("h3")?.textContent ?? "",
      [...part.querySelectorAll("dl")[0].children].map((f) => [
        f.querySelector("dt")!.textContent!,
        f.querySelector("dd")!.textContent!,
      ]),
    ]),
  );
  return JSON.parse(plain(JSON.stringify(found)));
}

/** `2 h 55 min`, cut. */
function length(seconds: number): string {
  const all = Math.floor(seconds / 60);
  const [h, min] = [Math.floor(all / 60), all % 60];
  return [h > 0 && `${h} h`, (min > 0 || h === 0) && `${min} min`].filter(Boolean).join(" ");
}
const age = (days: number) =>
  days < 2 ? `${Math.floor(days * 24)} h` : `${(Math.floor(days * 10) / 10).toFixed(1)} days`;
const ten = (km: number) => `${Math.round(km / 10) * 10}`;
/** The older one of the two in the middle. */
function middleAge(result: FleetResult) {
  const ages = result.satellites.map((s) => s.elements_age_days).sort((a, b) => a - b);
  return ages[ages.length / 2];
}

const TITLES: Record<Reason["kind"], string> = {
  too_far_to_the_side: "Too far",
  squint_beyond_limit: "Never side-on",
  never_rises: "Never rises",
  elements_too_old: "Old orbit",
  orbit_model_fails: "Orbit unusable",
};
const reasonsOf = (result: FleetResult) =>
  result.satellites.flatMap(({ satellite, outcome }) =>
    outcome.kind === "none" ? [{ name: satellite.name, reason: outcome.reason }] : [],
  );
const searchStopped = (result: FleetResult) =>
  result.satellites.filter(
    ({ outcome, stopped_by }) =>
      stopped_by.kind !== "end_of_period" &&
      !(outcome.kind === "none" && ["elements_too_old", "orbit_model_fails"].includes(outcome.reason.kind)),
  );

test("6: a followed satellite has the engine's height and reach, and its panel ends it", async ({ page }) => {
  await open(page);
  const names = (JSON.parse(elements) as { OBJECT_NAME: string }[]).map((s) => s.OBJECT_NAME);
  const reaches = calls(names.map((_, i) => ["reach", i, NOW] as const)) as Reach[];
  const whole = (r: Reach) => [r.allowed, r.good].every((a) => a.left && a.right);
  const poles = reaches.flatMap((r, i) => (whole(r) ? [] : [i]));
  await choose(page, typed(HELSINKI));
  const chances = chancesOf(native([HELSINKI], 24)[0]);
  const able = chances[5].satellite;
  const unable = names.findIndex((_, i) => chances.every((c) => c.satellite !== i));
  for (const i of [able, unable, ...poles.slice(0, 1)]) {
    await type(page, names[i].split("-")[1]);
    await page.clock.runFor(48);
    const [[, shown]] = await facts(page, names[i]);
    const { height_km, nearest_km, farthest_km } = reaches[i];
    const all = Object.fromEntries(shown);
    expect(all.Height).toBe(`${ten(height_km)} km`);
    expect(all.Reach).toBe(`${ten(nearest_km)} to ${ten(farthest_km)} km, each side`);
    const next = chances.find((c) => c.satellite === i);
    expect(all["Next here"]).toBe(next ? minute(next.start, ZONE) : "none in 24 h");
    expect(all.Colours).toBe("good qualitylower quality");
    if (whole(reaches[i])) expect(all.Area).toBeUndefined();
    else expect(all.Area).toContain("not drawn, over a pole");
    await expect(page.locator(".map-name", { hasText: names[i] })).toBeVisible();
    await close(page).click();
    await page.clock.runFor(32);
    await expect(panel(page, names[i])).toHaveCount(0);
    await expect(page.locator(".map-name", { hasText: names[i] })).toHaveCount(0);
  }
  console.log(`${names[able]}, ${names[unable]}; ${poles.length} satellites over a pole now`);
});

test("6: of a satellite with an old orbit no area is drawn, and the panel says so", async ({ page }) => {
  await open(page, START_MS + 8 * 24 * HOUR_MS);
  await type(page, "x63");
  await page.clock.runFor(48);
  const [[, shown]] = await facts(page, "ICEYE-X63");
  expect(Object.fromEntries(shown).Area).toBe("not drawn, orbit over 7 days old");
});

test("7: the line under the list is whole and in sight with every answer", async ({ page }) => {
  const check = async (state: string) => {
    await page.clock.runFor(32);
    await expect(line(page), state).toBeInViewport({ ratio: 1 });
    const cut = await line(page).evaluate((l) => l.scrollWidth > l.clientWidth + 1 || l.scrollHeight > l.clientHeight + 1);
    expect(cut, state).toBe(false);
    // Nothing lies over it.
    const box = (await line(page).boundingBox())!;
    const top = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.textContent,
      [box.x + 20, box.y + box.height / 2],
    );
    expect(top, state).toContain("Details and what is not known");
  };
  await open(page);
  await choose(page, typed(HELSINKI));
  await check("an answer");
  await expect(line(page)).toHaveText("Details and what is not known");
  const list = page.getByRole("group", { name: "Chances" });
  await list.evaluate((l) => l.scrollTo(0, l.scrollHeight));
  await check("the list at its end");
  await list.evaluate((l) => l.scrollTo(0, 0));
  await check("the list at its start");
  await list.getByRole("button").nth(2).click();
  await check("a chance open");
  for (const [text, hours] of [
    [typed(PLACES.southPole), 24],
    [typed(PLACES.longyearbyen), 72],
  ] as const) {
    await choose(page, text);
    await page.getByRole("button", { name: `${hours} h` }).click();
    await answered(page);
    await check(text);
  }
  await line(page).click();
  await page.clock.runFor(32);
  // On a phone the panel stands where the card was.
  if (small(page)) await expect(line(page)).toHaveCount(0);
  else await check("the panel open");
});

test("7: over 24 h of age the line begins with it", async ({ page }) => {
  const at = START_MS + 24 * HOUR_MS;
  await open(page, at);
  await choose(page, typed(HELSINKI));
  const old = middleAge(native([HELSINKI], 24, iso(at))[0]);
  expect(old * 24).toBeGreaterThan(24);
  const text = plain((await line(page).textContent())!);
  expect(text).toBe(`Orbits ${age(old)} old. Details and what is not known`);
  await expect(line(page)).toBeInViewport({ ratio: 1 });
});

for (const [name, hours] of [
  ["helsinki", 24],
  ["quito", 48],
  ["longyearbyen", 72],
] as const) {
  test(`7: "Details" has the engine's counts, ${name} ${hours} h`, async ({ page }) => {
    await open(page);
    await choose(page, typed(PLACES[name]));
    if (hours !== 24) {
      await page.getByRole("button", { name: `${hours} h` }).click();
      await answered(page);
    }
    const [result] = native([PLACES[name]], hours);
    const chances = chancesOf(result);

    // "~" is on exactly the rows that §2.11 names: over 30 s, or not measured.
    const rough = chances.filter(({ o: { timing: t } }) => t.kind === "not_measured" || t.spread.error.value > 30);
    const starts = await page.locator(".chance .start").allTextContents();
    expect(starts.map((t) => t.startsWith("~"))).toEqual(chances.map((c) => rough.includes(c)));

    const wait = result.longest_wait!;
    expect(searchStopped(result)).toHaveLength(0);
    const period: [string, [string, string][]] = [
      `Next ${hours} hours`,
      [
        ["Chances", `${chances.length}, ${chances.filter((c) => c.o.in_quality_range).length} good`],
        ["Longest wait", wait.end.cut ? `at least ${length(wait.length_s)}` : length(wait.length_s)],
        ["Satellites", `${new Set(chances.map((c) => c.satellite)).size} of ${result.satellites.length}`],
        ["Orbits", `public, ${age(middleAge(result))} old`],
        ...(rough.length ? ([["Marked ~", `${rough.length}, over 30 s or not measured`]] as [string, string][]) : []),
      ],
    ];
    const none = reasonsOf(result);
    const counts = Object.entries(TITLES)
      .map(([kind, title]): [string, string] => [title, `${none.filter((n) => n.reason.kind === kind).length}`])
      .filter(([, count]) => count !== "0");
    const unknown: [string, [string, string][]] = [
      "Not known",
      [
        ["Working", "not public"],
        ["Busy", "not public"],
        ["For sale", "not public"],
      ],
    ];
    const rest = [period, ...(counts.length ? [["Cannot", counts]] : []), unknown];
    await line(page).click();
    expect(await facts(page, "Details")).toEqual(rest);
    await close(page).click();

    // With a chance chosen its part comes first.
    const { o, name: satellite, start } = chances[4];
    await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(4).click();
    await page.clock.runFor(32);
    await line(page).click();
    const t = o.timing;
    const figure = t.kind === "measured" ? t.spread.error.value.toFixed(t.spread.error.value < 10 ? 1 : 0) : "";
    expect(await facts(page, "Details")).toEqual([
      [
        `${minute(start, ZONE)}, ${satellite}`,
        [
          ["Distance", `${ten(o.ground.distance_km)} km, to its ${o.shown.side}`],
          ["In reach", `${Math.floor(o.length_s)} s`],
          ["Angle", `${o.shown.incidence_deg.toFixed(1)}°`],
          ["Allowed", "5° to 45°"],
          ["Good", "20° to 40°"],
          ["Time error", t.kind === "measured" ? `±${figure} s, from ${t.spread.images} images` : "not measured"],
          ["Orbit data", `${age(o.shown.elements_age_days)} old`],
        ],
      ],
      ...rest,
    ]);
    console.log(`${name} ${hours} h: ${period[1].map((f) => f.join(" ")).join("; ")}; ${counts.flat().join(" ")}`);
  });
}

test("7: every satellite without a chance is under its reason, two clicks from the list", async ({ page }) => {
  test.slow();
  await open(page);
  const seen = new Set<string>();
  for (const place of [HELSINKI, PLACES.longyearbyen, PLACES.southPole]) {
    await choose(page, typed(place));
    const none = reasonsOf(native([place], 24)[0]);
    await line(page).click();
    for (const [kind, title] of Object.entries(TITLES)) {
      const mine = none.filter((n) => n.reason.kind === kind);
      const button = panel(page, "Details").getByRole("button", { name: `${title}: ${mine.length}`, exact: true });
      if (!mine.length) continue;
      seen.add(kind);
      await button.click();
      const rows = panel(page, "Details").locator(".opened li");
      const texts = (await rows.allTextContents()).map(plain);
      expect(texts).toHaveLength(mine.length);
      for (const [i, { name, reason }] of mine.entries()) {
        const numbers: string[] = [];
        if (reason.kind === "too_far_to_the_side") {
          const { incidence, at } = reason;
          numbers.push(`${incidence.measured.toFixed(1)}° at ${minute(at.time, ZONE)}, limit 45°`);
        } else if (reason.kind === "squint_beyond_limit") {
          const { check, at } = reason.squint!;
          numbers.push(`squint ${check.measured.toFixed(1)}° at ${minute(at.time, ZONE)}, limit 45°`);
          numbers.push(`least angle ${reason.least_incidence.measured.toFixed(1)}°, limit 5°`);
        } else if (reason.kind === "never_rises") {
          numbers.push(`${reason.elevation.measured.toFixed(1)}° at most, limit 0°`);
          const place = `place at ${reason.target_latitude_deg.toFixed(1)}°`;
          numbers.push(`orbit tilt ${reason.inclination_deg.toFixed(1)}°, ${place}`);
        }
        expect(texts[i]).toBe(name + numbers.join(""));
      }
      await button.click();
    }
    await close(page).click();
  }
  console.log(`reasons seen: ${[...seen].join(", ")}`);
  expect(seen.size).toBe(3);
});

test('7: "All values" is the whole working, and each value leads to its model page', async ({ page, request }) => {
  await open(page);
  await choose(page, typed(HELSINKI));
  const { o, name } = chancesOf(native([HELSINKI], 24)[0])[2];
  await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(2).click();
  await page.clock.runFor(32);
  await line(page).click();
  await panel(page, "Details").getByRole("button", { name: "All values" }).click();
  const working = page.locator(".working");
  await expect(working.getByRole("heading")).toHaveText(`How ${name} was worked out`);
  const lines = await working.locator(".line").evaluateAll((all) =>
    all.map((l) => [l.querySelector("dt")!.textContent!, l.querySelector(".value")!.textContent!]),
  );
  const vector = (v: number[], digits: number) => v.map((x) => x.toFixed(digits)).join(", ");
  const m = o.shown;
  const values = Object.fromEntries(lines.map(([a, b]) => [a, plain(b)]));
  expect(lines.map(([a]) => a)).toEqual([
    "Moment shown",
    "Incidence",
    "Quality range",
    "Squint",
    "Look side",
    "Open",
    "Times good to",
    "Closest approach",
    "Orbit data",
    "Satellite position",
    "Satellite velocity",
    "Target position",
    "Straight up there",
    "Line of sight",
  ]);
  expect(values.Incidence).toBe(`${m.incidence_deg.toFixed(2)}°`);
  expect(values.Squint).toBe(`${m.squint_deg.toFixed(2)}°`);
  expect(values["Look side"]).toBe(m.side);
  expect(values["Satellite position"]).toBe(`${vector(m.satellite_position_km, 1)} km`);
  expect(values["Satellite velocity"]).toBe(`${vector(m.satellite_velocity_km_s, 3)} km/s`);
  expect(values["Line of sight"]).toBe(vector(m.line_of_sight, 4));
  await expect(working).toContainText("The split at 500 km: assumed");
  await expect(working).not.toContainText(/globe/i);

  const addresses = new Set<string>();
  const collect = async () => {
    const links = page.locator(".working .line dt a");
    expect(await links.count()).toBe(await page.locator(".working .line").count());
    for (const link of await links.all()) addresses.add(new URL((await link.getAttribute("href"))!, page.url()).href);
  };
  await collect();
  // The name of a satellite without a chance opens its working.
  for (const [place, title] of [
    [HELSINKI, /^Too far/],
    [HELSINKI, /^Never side-on/],
    [PLACES.longyearbyen, /^Never rises/],
  ] as const) {
    await close(page).click();
    await choose(page, typed(place));
    await line(page).click();
    await panel(page, "Details").getByRole("button", { name: title }).click();
    await panel(page, "Details").locator(".opened li").first().getByRole("button").click();
    await expect(working.getByRole("heading")).toHaveText(/^Why ICEYE-X\d+ has no opportunity$/);
    await collect();
  }
  expect(addresses.size).toBeGreaterThan(10);
  for (const address of addresses) {
    const answer = await request.get(address);
    expect(answer.ok(), address).toBe(true);
    expect(await answer.text(), address).toContain(`id="${new URL(address).hash.slice(1)}"`);
  }
  console.log(`${addresses.size} sections of model pages`);
});

test.describe("7: the forms of the longest wait", () => {
  const period = async (page: Page) => Object.fromEntries((await facts(page, "Details"))[0][1]);

  test("a chance is always open", async ({ page, celestrak }, info) => {
    // 100 satellites on one circular orbit, 3.6 deg apart. One comes past the pole every 58 s.
    const [model] = JSON.parse(elements);
    const list = Array.from({ length: 100 }, (_, i) => ({
      ...model,
      OBJECT_NAME: `ICEYE-X${i + 1}`,
      NORAD_CAT_ID: 90001 + i,
      EPOCH: "2026-12-30T12:00:00.000000",
      MEAN_MOTION: 15,
      ECCENTRICITY: 0,
      INCLINATION: 87,
      RA_OF_ASC_NODE: 0,
      ARG_OF_PERICENTER: 0,
      MEAN_ANOMALY: 3.6 * i,
      BSTAR: 0,
      MEAN_MOTION_DOT: 0,
    }));
    const body = JSON.stringify(list);
    celestrak.answer = { status: 200, body };
    const file = info.outputPath("ring.json");
    writeFileSync(file, body);
    const [result] = native([[90, 0]], 24, iso(START_MS), file);
    expect(result.longest_wait!.length_s).toBe(0);
    await open(page);
    await choose(page, "90, 0");
    await expect(page.getByRole("group", { name: "Chances" }).getByRole("button").first()).toContainText(/now$/);
    await line(page).click();
    const shown = await period(page);
    expect(shown["Longest wait"]).toBe("none");
    expect(shown.Chances).toMatch(new RegExp(`^${chancesOf(result).length}, `));
    console.log(`${shown.Chances}, longest wait ${shown["Longest wait"]}`);
  });

  test("searches stop early", async ({ page }) => {
    const [result] = native([HELSINKI], 24, iso(LATE_MS));
    const stopped = searchStopped(result);
    expect(stopped).toHaveLength(61);
    const wait = result.longest_wait!;
    await open(page, LATE_MS);
    await choose(page, typed(HELSINKI));
    await line(page).click();
    const shown = await period(page);
    expect(shown["Longest wait"]).toBe(`${length(wait.length_s)} or less`);
    expect(shown["Stopped early"]).toBe("61");
    const old = Object.fromEntries((await facts(page, "Details"))[1][1]);
    expect(old["Old orbit"]).toBe("3");
    await panel(page, "Details").getByRole("button", { name: "Stopped early: 61" }).click();
    const rows = (await panel(page, "Details").locator(".opened li").allTextContents()).map(plain);
    expect(rows).toEqual(
      stopped.map((s) => `${s.satellite.name}searched until ${minute(s.searched_to, ZONE)}`),
    );
    console.log(`wait ${shown["Longest wait"]}, stopped ${rows.length}, chances ${shown.Chances}`);
  });

  test("cut by the end of the period", async ({ page }) => {
    const wait = native([PLACES.southPole], 24)[0].longest_wait!;
    expect([wait.length_s, wait.end.cut]).toEqual([86400, true]);
    await open(page);
    await choose(page, typed(PLACES.southPole));
    await expect(page.locator(".none")).toHaveText("No chance in 24 h");
    await line(page).click();
    const shown = await period(page);
    expect(shown["Longest wait"]).toBe("at least 24 h");
    expect(shown.Satellites).toBe("0 of 64");
  });

  test("every orbit is too old", async ({ page }) => {
    const at = START_MS + 8 * 24 * HOUR_MS;
    const [result] = native([HELSINKI], 24, iso(at));
    expect([result.all_too_old, result.longest_wait]).toEqual([true, null]);
    await open(page, at);
    await expect(page.locator(".examples")).toContainText("orbits too old");
    await choose(page, typed(HELSINKI));
    const old = age(middleAge(result));
    expect(plain((await page.locator(".none").textContent())!)).toBe(`Orbits too old: ${old}, limit 7`);
    await line(page).click();
    expect(await facts(page, "Details")).toEqual([
      ["Next 24 hours", [["Orbits", `public, ${old} old, limit 7`]]],
      ["Cannot", [["Old orbit", "64"]]],
      ["Not known", [["Working", "not public"], ["Busy", "not public"], ["For sale", "not public"]]],
    ]);
    await panel(page, "Details").getByRole("button", { name: "Old orbit: 64" }).click();
    const first = plain((await panel(page, "Details").locator(".opened li").first().textContent())!);
    const { satellite, elements_age_days } = result.satellites[0];
    expect(first).toBe(`${satellite.name}${age(elements_age_days)} old, limit 7`);
  });
});

test("10: on a phone nothing scrolls sideways, and a panel takes the card's place", async ({ page }) => {
  test.skip(!small(page), "a phone's");
  await open(page);
  const sideways = () =>
    page.evaluate(() =>
      [document.documentElement, document.body, ...document.querySelectorAll("main, footer, section, .list, .facts, .controls")]
        .filter((e) => e.scrollWidth > e.clientWidth + 1)
        .map((e) => e.className || e.tagName),
    );
  const card = page.getByRole("region", { name: "Place" });
  expect(await sideways()).toEqual([]);
  await choose(page, typed(PLACES.longyearbyen));
  await page.getByRole("button", { name: "72 h" }).click();
  await answered(page);
  expect(await sideways()).toEqual([]);
  const was = (await card.boundingBox())!;
  await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(1).click();
  await page.clock.runFor(32);
  const scrolled = await page.locator(".list").evaluate((l) => {
    l.scrollTop = 200;
    return l.scrollTop;
  });
  for (const opener of [line(page), page.getByRole("button", { name: "Qhawaq: sources and checks" })]) {
    await opener.click();
    await page.clock.runFor(32);
    await expect(card).toHaveCount(0);
    const box = (await page.locator(".panel").boundingBox())!;
    expect([box.x, box.y, box.width]).toEqual([was.x, was.y, was.width]);
    for (const more of await page.locator(".panel .opens").all()) await more.click();
    expect(await sideways()).toEqual([]);
    await close(page).click();
    await page.clock.runFor(32);
    await expect(card).toBeVisible();
    expect(await page.locator(".list").evaluate((l) => l.scrollTop)).toBe(scrolled);
  }
});

test("11: the footer holds its five things, and the name opens sources and checks", async ({ page, celestrak }) => {
  await open(page);
  const footer = page.locator("footer");
  await expect(footer.getByRole("button")).toHaveCount(3);
  if (small(page)) {
    await expect(footer.locator(".pointer")).toBeHidden();
  } else {
    await page.mouse.move(0.6 * page.viewportSize()!.width, 300);
    await page.clock.runFor(32);
    await expect(footer.locator(".pointer")).toHaveText(/^\d+\.\d° [NS], \d+\.\d° [EW]$/);
  }
  const words = (await footer.innerText()).replace(/[\d.]+° [NSEW],?/g, "");
  expect(words.split(/\s+/).filter(Boolean)).toEqual(["64", "satellites", "Qhawaq"]);

  const name = footer.getByRole("button", { name: "Qhawaq: sources and checks" });
  await name.click();
  await page.clock.runFor(32);
  const inside = panel(page, "Qhawaq").getByText("276 of 276", { exact: true });
  const within = panel(page, "Qhawaq").getByText("88%, target 95%: missed", { exact: true });
  for (const fact of [inside, within]) await expect(fact).toBeInViewport({ ratio: 1 });
  const size = (l: typeof inside) => l.evaluate((e) => getComputedStyle(e).fontSize);
  expect(await size(inside)).toBe(await size(within));
  const shown = await facts(page, "Qhawaq");
  expect(shown).toEqual([
    [
      "Checked against real images",
      [
        ["Inside a chance", "276 of 276"],
        ["Within 2 s", "88%, target 95%: missed"],
        ["Orbit data", "3 days old in that test"],
        ["Images", "ICEYE, CC BY 4.0, times and places used"],
      ],
    ],
    [
      "Sources",
      [
        ["Orbits", "USSPACECOM, from Space-Track.org, via CelesTrak"],
        // The page loaded in the minute before.
        ["Fetched", "30 Dec 16:59, from CelesTrak"],
        ["Map", "Natural Earth"],
        ["Time zones", "timezone-boundary-builder, © OpenStreetMap contributors, ODbL"],
        ["Place clocks ~", "about an hour off near a border"],
        ["Typeface", "B612, OFL"],
        ["ICEYE", "not affiliated"],
      ],
    ],
  ]);
  // Opening one closes the other.
  await close(page).click();
  await choose(page, typed(HELSINKI));
  await line(page).click();
  await expect(panel(page, "Details")).toBeVisible();
  await name.click();
  await expect(panel(page, "Details")).toHaveCount(0);
  await expect(panel(page, "Qhawaq")).toBeVisible();

  // The typeface's license is there.
  const license = await page.getByRole("link", { name: "OFL" }).getAttribute("href");
  const answer = await page.request.get(new URL(license!, page.url()).href);
  expect(await answer.text()).toContain("SIL OPEN FONT LICENSE");
  expect(celestrak.requests).toBe(1);
  expect(date(NOW, ZONE)).toBe("Wed 30 Dec");
});
