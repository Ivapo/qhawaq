// Gate B6, points 6, 7, 10 and 11: the panels and the line under the list, against the native engine.

import { writeFileSync } from "node:fs";

import type { Page } from "@playwright/test";

import type { FleetResult, Opportunity, Reach, Reason, Sourced } from "../src/engine";
import { chancesOf, date, minute, plain } from "./answers";
import {
  answered,
  back,
  calls,
  choose,
  elements,
  expect,
  HOUR_MS,
  line,
  native,
  open,
  PLACES,
  START_MS,
  test,
  type,
  typed,
  way,
} from "./setup";

test.use({ stepped: true });

const NOW = START_MS / 1000;
const ZONE = "Europe/Madrid";
const HELSINKI = PLACES.helsinki;
/** 61 satellites pass 7 days of age in the 24 h after this, and 3 have passed them. */
const LATE_MS = Date.parse("2027-01-05T21:36:00Z");

const iso = (ms: number) => new Date(ms).toISOString();
const panel = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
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

/** What stands in the panel from top to bottom: the titles of its parts, and the ways to other pages. */
const order = (page: Page) =>
  page.locator(".panel .facts > *").evaluateAll((all) =>
    all.map((e) => (e.tagName === "BUTTON" ? `> ${e.textContent}` : e.querySelector("h3")!.textContent)),
  );

/** A page behind "Details", by its reasons: what was measured, its limit, and each satellite's number. */
const reasons = async (page: Page): Promise<[title: string, missed: string, list: string[]][]> =>
  JSON.parse(
    plain(
      JSON.stringify(
        await page.locator(".panel .facts > section").evaluateAll((all) =>
          all.map((part) => [
            part.querySelector("h3")!.textContent,
            part.querySelector("p")!.textContent,
            [...part.querySelectorAll("li")].map((l) => l.textContent),
          ]),
        ),
      ),
    ),
  );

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

/** "assumed" where the engine says that a constant, or a part of it, is. */
const mark = (...of: Sourced[]) => (of.some((c) => c.origin.kind === "assumed" || c.assumed_part !== null) ? " assumed" : "");

type Missed = [title: string, what: string, unit: string, number: (reason: Reason) => [number: string, limit: Sourced | null]];
const MISSED: Record<Reason["kind"], Missed> = {
  too_far_to_the_side: ["Too far to the side", "Least angle from overhead", "°", (r) => {
    if (r.kind !== "too_far_to_the_side") throw new Error(r.kind);
    return [`${r.incidence.measured.toFixed(1)}°`, r.incidence.limit];
  }],
  squint_beyond_limit: ["Never side-on", "Least angle off side-on", "°", (r) => {
    if (r.kind !== "squint_beyond_limit") throw new Error(r.kind);
    return r.squint ? [`${r.squint.check.measured.toFixed(1)}°`, r.squint.check.limit] : ["–", null];
  }],
  never_rises: ["Never rises", "Highest above the horizon", "°", (r) => {
    if (r.kind !== "never_rises") throw new Error(r.kind);
    return [`${r.elevation.measured.toFixed(1)}°`, r.elevation.limit];
  }],
  elements_too_old: ["Old orbit", "Age in days", "", (r) => {
    if (r.kind !== "elements_too_old") throw new Error(r.kind);
    return [(Math.floor(r.age.measured * 10) / 10).toFixed(1), r.age.limit];
  }],
  orbit_model_fails: ["Orbit unusable", "No position from its orbit data", "", () => ["", null]],
};
const short = (name: string) => name.replace("ICEYE-", "");

/** What "Why not" should say of the satellites with no chance. */
function missed(result: FleetResult) {
  const none = reasonsOf(result);
  return Object.entries(MISSED).flatMap(([kind, [title, what, unit, number]]): [string, string, string[]][] => {
    const mine = none.filter((n) => n.reason.kind === kind);
    if (!mine.length) return [];
    const limit = mine.map((n) => number(n.reason)[1]).find((l) => l !== null);
    return [
      [
        `${title}: ${mine.length}`,
        what + (limit ? `, limit ${limit.value}${unit}${mark(limit)}` : ""),
        mine.map((n) => `${short(n.name)} ${number(n.reason)[0]}`),
      ],
    ];
  });
}

/** `08:59:27`. */
const second = (utc: number) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" })
    .format(Math.floor(utc) * 1000);
/** The difference of two times as they are written. */
function apart(from: string, to: string) {
  const of = (time: string) => time.split(":").reduce((sum, part) => 60 * sum + Number(part), 0);
  return (((of(to) - of(from)) % 86400) + 86400) % 86400;
}
const figure = (seconds: number) => `±${seconds.toFixed(seconds < 10 ? 1 : 0)} s`;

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
    expect(top, state).toContain("Details");
  };
  await open(page);
  await choose(page, typed(HELSINKI));
  await check("an answer");
  await expect(line(page)).toHaveText("Details");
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
  expect(text).toBe(`Orbits ${age(old)} old. Details`);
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
        ["Orbits", `${age(middleAge(result))} old`],
      ],
    ];
    const none = reasonsOf(result).length;
    const able = result.satellites.length - none;
    const others = none ? [`> ${able ? "Why not the other" : "Why none of the"} ${none}`] : [];
    const foot = page.locator(".panel").getByText("Not known: if working, busy or for sale", { exact: true });
    await line(page).click();
    expect(await facts(page, "Details")).toEqual([period]);
    expect(await order(page)).toEqual([period[0], ...others]);
    await expect(foot).toBeInViewport({ ratio: 1 });
    await close(page).click();

    // With a chance chosen its part comes first.
    const { o, name: satellite, start } = chances[4];
    await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(4).click();
    await page.clock.runFor(32);
    await line(page).click();
    const t = o.timing;
    const title = `${minute(start, ZONE)}, ${satellite}`;
    expect(await facts(page, "Details")).toEqual([
      [
        title,
        [
          ["Quality", `${o.in_quality_range ? "good" : "lower"}, at ${o.shown.incidence_deg.toFixed(1)}°`],
          ["Distance", `${ten(o.ground.distance_km)} km, to its ${o.shown.side}`],
          ["In reach", `${apart(second(o.start.time), second(o.end.time))} s`],
          ["Time error", t.kind === "measured" ? figure(t.spread.error.value) : "not measured"],
        ],
      ],
      period,
    ]);
    expect(await order(page)).toEqual([title, "> How it is worked out", period[0], ...others]);
    await expect(foot).toBeInViewport({ ratio: 1 });
    console.log(`${name} ${hours} h: ${period[1].map((f) => f.join(" ")).join("; ")}; no chance ${none}`);
  });
}

test("7: every satellite without a chance is under its reason with its limit, two clicks from the list", async ({ page }) => {
  await open(page);
  const seen = new Set<string>();
  for (const place of [HELSINKI, PLACES.longyearbyen, PLACES.southPole]) {
    await choose(page, typed(place));
    const [result] = native([place], 24);
    const wanted = missed(result);
    for (const [title, text] of wanted) {
      seen.add(title.split(":")[0]);
      expect(text).toMatch(/, limit \d+°/);
    }
    await line(page).click();
    await way(page, "why").click();
    await expect(panel(page, "Why not")).toBeVisible();
    expect(await reasons(page)).toEqual(wanted);
    expect(wanted.flatMap(([, , list]) => list)).toHaveLength(reasonsOf(result).length);
    await close(page).click();
  }
  console.log(`reasons seen: ${[...seen].join(", ")}`);
  expect(seen.size).toBe(3);
});

test("7: a satellite that was never at an allowed angle has a dash", async ({ page }) => {
  // Right over the place in the last seconds in which its orbit is used.
  const models = JSON.parse(elements) as { OBJECT_NAME: string; EPOCH: string }[];
  const ends = models.map((m) => Date.parse(`${m.EPOCH.slice(0, 23)}Z`) + 7 * 24 * HOUR_MS);
  const at = Math.floor(Math.max(...ends) / 1000) * 1000 - 4000;
  const last = ends.indexOf(Math.max(...ends));
  const points = calls([["ground_points", at / 1000 + 2]])[0] as number[];
  const place = [Number(points[3 * last].toFixed(3)), Number(points[3 * last + 1].toFixed(3))] as const;
  const [result] = native([place], 24, iso(at));
  const reason = result.satellites[last].outcome;
  expect(reason.kind === "none" && reason.reason.kind === "squint_beyond_limit" && reason.reason.squint).toBe(null);
  await open(page, at);
  await choose(page, typed(place));
  await line(page).click();
  await way(page, "why").click();
  const shown = await reasons(page);
  expect(shown.slice(0, missed(result).length)).toEqual(missed(result));
  expect(shown.flatMap(([, , list]) => list)).toContain(`${short(models[last].OBJECT_NAME)} –`);
});

test("7: what cannot be read or worked out is counted and named", async ({ page, celestrak }, info) => {
  const models = JSON.parse(elements) as Record<string, unknown>[];
  models[0].BSTAR = null;
  // One so low that it is in the ground at once, and one that gets there within the day.
  models[1].MEAN_MOTION = 17.5;
  Object.assign(models[2], { MEAN_MOTION: 16.3, BSTAR: 0.01 });
  const body = JSON.stringify(models);
  const file = info.outputPath("broken.json");
  writeFileSync(file, body);
  const [result] = native([HELSINKI], 24, iso(START_MS), file);
  expect(result.unreadable).toHaveLength(1);
  const wanted = missed(result);
  expect(wanted.at(-1)![0]).toBe("Orbit unusable: 1");
  const [stopped, ...others] = searchStopped(result);
  expect([stopped.satellite.name, stopped.stopped_by.kind, others]).toEqual([models[2].OBJECT_NAME, "orbit_model_fails", []]);
  celestrak.answer = { status: 200, body };
  await open(page);
  await choose(page, typed(HELSINKI));
  await line(page).click();
  await way(page, "why").click();
  const name = (model: Record<string, unknown>) => short(model.OBJECT_NAME as string);
  expect(await reasons(page)).toEqual([
    ...wanted,
    ["Unreadable: 1", "Not read at all", [`${name(models[0])} `]],
    ["Stopped early: 1", "Searched until, then no position", [`${name(models[2])} ${minute(stopped.searched_to, ZONE)}`]],
  ]);
});

/** What "How it is worked out" should say of a chance. */
function working(o: Opportunity, result: FleetResult): [string, [string, string][]][] {
  const { shown: m, limits, quality, timing: t, ground } = o;
  const range = ([a, b]: { limit: Sourced }[]) => `${a.limit.value}° to ${b.limit.value}°${mark(a.limit, b.limit)}`;
  const chances = chancesOf(result);
  const marked = chances.filter((c) => c.o.less_sure).length;
  return [
    [
      `The angle, at ${second(m.time)}`,
      [
        ["From overhead", `${m.incidence_deg.toFixed(2)}°`],
        ["Allowed", range(limits)],
        ["Good", range(quality)],
        ["Off side-on", `${Math.abs(m.squint_deg).toFixed(2)}°, up to ${limits[2].limit.value}°${mark(limits[2].limit)}`],
        ["Limits from", "ICEYE specification"],
      ],
    ],
    [
      "The time",
      [
        ["In reach", `${second(o.start.time)} to ${second(o.end.time)}`],
        ...(o.start.cut ? ([["Cut", "where the search began"]] as [string, string][]) : []),
        ...((t.kind === "measured"
          ? [
              ["Error", `${figure(t.spread.error.value)}, ${t.spread.images} images${mark(t.spread.error)}`],
              ["For orbits", `${t.low ? "under" : "above"} ${t.split.value} km${mark(t.split)}`],
            ]
          : [
              ["Error", "not measured"],
              ["Lowest tested", `${t.lowest_tested.value} km${mark(t.lowest_tested)}`],
            ]) as [string, string][]),
        ...((marked
          ? [
              ["Marked ~", `${marked} of ${chances.length} chances`],
              // The engine gives this constant, and the two below, to the page alone: limits.rs has them as assumed.
              ["~ means", "time error over 30 s, or not known assumed"],
            ]
          : []) as [string, string][]),
      ],
    ],
    [
      "The positions",
      [
        ["Orbit data", `${age(m.elements_age_days)} old`],
        ["Used up to", "7 days assumed"],
        ["Satellite height", `${ten(ground.height_km)} km`],
        ["Place's height", "0 m assumed"],
        ["Earth's radius", `${ground.radius.value.toLocaleString("en-US")} km${mark(ground.radius)}`],
      ],
    ],
  ];
}

test('7: "How it is worked out" has the engine\'s values, and says what is assumed', async ({ page }) => {
  await open(page);
  const rows = page.getByRole("group", { name: "Chances" }).getByRole("button");
  const kinds = new Set<string>();
  const see = async (place: readonly [number, number], which: (o: Opportunity) => boolean) => {
    await choose(page, typed(place));
    const [result] = native([place], 24);
    const chances = chancesOf(result);
    const i = chances.findIndex((c) => which(c.o));
    const { o } = chances[i];
    await rows.nth(i).click();
    await page.clock.runFor(32);
    await line(page).click();
    await way(page, "how").click();
    const shown = await facts(page, "How it is worked out");
    expect(shown).toEqual(working(o, result));
    kinds.add(`${o.timing.kind}${o.timing.kind === "measured" && o.timing.low ? ", low" : ""}${o.start.cut ? ", cut" : ""}`);
    await expect(page.locator(".panel .foot")).toHaveCount(0);
    await close(page).click();
  };
  await see(HELSINKI, (o) => !o.in_quality_range && o.timing.kind === "measured" && !o.timing.low);
  await see(HELSINKI, (o) => o.timing.kind === "not_measured");
  await see(PLACES.longyearbyen, (o) => o.timing.kind === "measured" && o.timing.low);
  await see([35, -100], (o) => o.start.cut);
  console.log([...kinds].join("; "));
  expect(kinds.size).toBe(4);
});

test('7: "In reach" is the difference of its two times, for every chance', async ({ page }) => {
  test.skip(small(page), "the panel hides the list there, and the words are the same");
  test.slow();
  await open(page);
  await choose(page, typed(HELSINKI));
  const [result] = native([HELSINKI], 24);
  const chances = chancesOf(result);
  const rows = page.getByRole("group", { name: "Chances" }).getByRole("button");
  await rows.first().click();
  await page.clock.runFor(32);
  await line(page).click();
  const value = page.locator(".panel .fact", { hasText: "In reach" }).locator("dd");
  const all = async () => {
    const texts: string[] = [];
    for (let i = 0; i < chances.length; i++) {
      await rows.nth(i).click();
      await page.clock.runFor(32);
      await expect(rows.nth(i)).toHaveAttribute("aria-pressed", "true");
      texts.push(plain((await value.textContent())!));
    }
    return texts;
  };
  const lengths = await all();
  await way(page, "how").click();
  const spans = await all();
  expect(spans).toEqual(chances.map((c) => `${second(c.start)} to ${second(c.end)}`));
  expect(lengths).toEqual(spans.map((s) => `${apart(...(s.split(" to ") as [string, string]))} s`));
  const otherwise = chances.filter((c, i) => `${Math.floor(c.o.length_s)} s` !== lengths[i]).length;
  console.log(`${lengths.length} chances, ${otherwise} not as the length cut by itself`);
  expect(otherwise).toBeGreaterThan(0);
});

test("7: each name behind \"Details\" leads to a section that is there", async ({ page, request }) => {
  await open(page);
  const found = new Map<string, string>();
  const collect = async (names: string) => {
    const all = page.locator(names);
    expect(await all.count()).toBeGreaterThan(0);
    for (const name of await all.all()) {
      const link = name.locator("a");
      await expect(link).toHaveCount(1);
      found.set((await link.textContent())!, new URL((await link.getAttribute("href"))!, page.url()).href);
    }
  };
  for (const place of [HELSINKI, PLACES.longyearbyen]) {
    await choose(page, typed(place));
    const rough = chancesOf(native([place], 24)[0]).findIndex((c) => c.o.less_sure);
    for (const row of [0, rough]) {
      await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(row).click();
      await page.clock.runFor(32);
      await line(page).click();
      await way(page, "how").click();
      await collect(".panel dt");
      await back(page).click();
      await way(page, "why").click();
      await collect(".panel .facts > section > p");
      await close(page).click();
    }
  }
  const texts = new Map<string, string>();
  for (const address of new Set(found.values())) {
    const answer = await request.get(address);
    expect(answer.ok(), address).toBe(true);
    const [, after] = (await answer.text()).split(`id="${new URL(address).hash.slice(1)}"`);
    expect(after, address).toBeDefined();
    texts.set(address, after.slice(after.indexOf("<p>"), after.indexOf("</p>")));
  }
  // Their source and the word "assumed" stand side by side, so the first lines there say how both are true.
  for (const name of ["Allowed", "Good", "Off side-on"]) {
    const first = texts.get(found.get(name)!)!;
    expect(first, name).toContain("published");
    expect(first, name).toContain("every");
    expect(first, name).toContain("assumed");
  }
  // The source itself.
  const source = chancesOf(native([HELSINKI], 24)[0])[0].o.limits[1].limit.origin;
  await line(page).click();
  await way(page, "how").click();
  await expect(page.getByRole("link", { name: "ICEYE specification" })).toHaveAttribute(
    "href",
    source.kind === "published" ? source.url : "",
  );
  console.log(`${found.size} names, ${texts.size} sections`);
});

test("7: a page with nothing left to show gives way to the first", async ({ page }) => {
  test.skip(small(page), "the panel hides the list there");
  await open(page);
  await choose(page, typed(HELSINKI));
  await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(2).click();
  await page.clock.runFor(32);
  await line(page).click();
  await way(page, "how").click();
  await page.getByRole("button", { name: "48 h" }).click();
  await answered(page);
  await expect(panel(page, "Details")).toBeVisible();
  await expect(panel(page, "How it is worked out")).toHaveCount(0);
  // And it does not come back by itself.
  await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(2).click();
  await page.clock.runFor(32);
  await expect(panel(page, "Details")).toBeVisible();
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
    await way(page, "why").click();
    const rows = await reasons(page);
    expect(rows.slice(0, -1)).toEqual(missed(result));
    expect(rows.find(([title]) => title === "Old orbit: 3")?.[1]).toBe("Age in days, limit 7 assumed");
    expect(rows.at(-1)).toEqual([
      "Stopped early: 61",
      "Searched until, orbit limit 7 days assumed",
      stopped.map((s) => `${short(s.satellite.name)} ${minute(s.searched_to, ZONE)}`),
    ]);
    console.log(`wait ${shown["Longest wait"]}, stopped ${stopped.length}, chances ${shown.Chances}`);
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
      ["Next 24 hours", [["Orbits", `${old} old, limit 7`]]],
    ]);
    expect(await order(page)).toEqual(["Next 24 hours", "> Why none of the 64"]);
    await expect(page.locator(".panel .foot")).toHaveText("Not known: if working, busy or for sale");
    await way(page, "why").click();
    const [[title, text, list], ...rest] = await reasons(page);
    expect([title, text, rest]).toEqual(["Old orbit: 64", "Age in days, limit 7 assumed", []]);
    expect([[title, text, list]]).toEqual(missed(result));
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
    expect(await sideways()).toEqual([]);
    for (const to of (await way(page, "how").count()) ? (["how", "why"] as const) : []) {
      await way(page, to).click();
      await page.clock.runFor(32);
      const page2 = (await page.locator(".panel").boundingBox())!;
      expect([page2.x, page2.y, page2.width]).toEqual([was.x, was.y, was.width]);
      expect(await sideways()).toEqual([]);
      await back(page).click();
      await page.clock.runFor(32);
    }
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
