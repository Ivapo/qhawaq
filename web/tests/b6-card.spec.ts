// Gate B6, points 2, 3 and 8: the card, the list, the strip's picture and the visitor's own clock.

import type { Page } from "@playwright/test";

import type { DayAndNight, FleetResult } from "../src/engine";
import { type Chance, chancesOf, date, expected, minute, minutesOf, plain, wrongGaps } from "./answers";
import {
  boxes,
  clear,
  contrast,
  firstView,
  look,
  place,
  type Point,
  type Rgb,
  rgb,
  same,
  turn,
  up,
  type View,
} from "./look";
import {
  answered,
  calls,
  choose,
  expect,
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

const answers = new Map<string, FleetResult>();
/** The native engine's answer, from a moment in seconds. */
function ask(place: readonly [number, number], hours: number, from = NOW): FleetResult {
  const key = [place, hours, from].join();
  if (!answers.has(key)) answers.set(key, native([place], hours, new Date(from * 1000).toISOString())[0]);
  return answers.get(key)!;
}
const daysOf = ([lat, lon]: readonly [number, number], hours: number, from = NOW) =>
  calls([["day_and_night", lat, lon, from, hours]])[0] as DayAndNight;

/** The list as it is on the page: each line's text, and each row's time and right end. */
async function read(page: Page) {
  const read = await page.getByRole("group", { name: "Chances" }).evaluate((list) => {
    const lines: string[] = [];
    const rows: { time: string; right: string; whole: string }[] = [];
    for (const line of list.querySelectorAll("p, button")) {
      if (line.tagName === "P") {
        const picture = line.querySelector("[role=img]")?.getAttribute("aria-label");
        lines.push([picture, line.textContent?.trim()].filter(Boolean).join(" "));
        continue;
      }
      const label = line.getAttribute("aria-label")!;
      lines.push(label.split(", ").slice(0, 3).join(", "));
      const spans = line.querySelectorAll(":scope > span");
      rows.push({ time: spans[0].textContent!, right: spans[2].textContent!, whole: label });
    }
    return { lines, rows };
  });
  return JSON.parse(plain(JSON.stringify(read))) as typeof read;
}

/** Nothing but this text, whatever kind of space is in it. */
const whole = (text: string) => new RegExp(`^\\s*${text.replace("+", "\\+").replace(/ /g, "\\s")}\\s*$`);

const rows = (page: Page) => page.getByRole("group", { name: "Chances" }).getByRole("button");
/** The name of the chosen place: a panel has a heading too. */
const head = (page: Page) => page.getByRole("region", { name: "Place" }).getByRole("heading", { level: 2 });

test("2: the card has the field, three examples with their times, and nothing else", async ({ page }) => {
  await open(page);
  const card = page.getByRole("region", { name: "Place" });
  const field = card.getByLabel("Find a place or a satellite");
  await expect(field).toHaveAttribute("placeholder", "Find a place, or click the map");
  await expect(card.getByRole("button")).toHaveCount(3);
  // The examples were searched while the page loaded, up to a minute before. The next chance is the same.
  const examples = [
    ["Helsinki", HELSINKI],
    ["Tenerife", [28.24, -16.67]],
    ["South Pole", PLACES.southPole],
  ] as const;
  const text = examples.map(([name, place]) => {
    const next = chancesOf(ask(place, 24))[0];
    if (!next) return `${name}not in 24 h`;
    const left = Math.floor((next.start - NOW) / 60);
    const hours = Math.floor(left / 60);
    const wait = [hours && `${hours} h`, (left % 60 || !hours) && `${left % 60} min`].filter(Boolean).join(" ");
    return `${name}in ${wait}`;
  });
  await expect(card).toHaveText(text.join(""));
  for (const [i, [name]] of examples.entries()) {
    await card.getByRole("button").nth(i).click();
    await answered(page);
    await expect(head(page)).toHaveText(name);
    await page.getByRole("button", { name: "Back to the examples" }).click();
    await page.clock.runFor(20);
    await expect(card.getByRole("button")).toHaveCount(3);
    await expect(head(page)).toHaveCount(0);
  }
});

test("2: a click, a name and typed coordinates choose a place", async ({ page }) => {
  await open(page);
  const { width } = page.viewportSize()!;
  // A click at sea, away from everything.
  await page.mouse.click(0.62 * width, 0.62 * (page.viewportSize()!.height - 44));
  await answered(page);
  await expect(head(page)).toHaveText(/^\d+\.\d\d° [NS], \d+\.\d\d° [EW]$/);
  for (const [text, name] of [
    ["Quito", "Quito"],
    ["60.17, 24.94", "60.17° N, 24.94° E"],
    ["60.17 N 24.94 E", "60.17° N, 24.94° E"],
    ["33.9 S 18.4 E", "33.90° S, 18.40° E"],
  ]) {
    await choose(page, text);
    await expect(head(page)).toHaveText(name);
  }
  // Names that occur more than once come with their country.
  await page.getByLabel("Find a place or a satellite").fill("Valencia");
  const offers = page.getByRole("option");
  expect(await offers.count()).toBeGreaterThan(1);
  expect(await offers.count()).toBeLessThanOrEqual(6);
  await expect(offers.filter({ hasText: "Spain" })).toHaveCount(1);
  await page.getByLabel("Find a place or a satellite").fill("Qqqq");
  await expect(page.getByText("Not found")).toBeVisible();
});

/** Where the middle is of what the card, or the panel in its place, and the time controls leave free. */
async function freeMiddle(page: Page): Promise<Point> {
  const { width } = page.viewportSize()!;
  const time = (await page.getByRole("region", { name: "Time" }).boundingBox())!;
  if (width < 500) {
    const panel = (await page.locator(".panel").boundingBox())!;
    return [width / 2, (panel.y + panel.height + time.y) / 2];
  }
  const card = (await page.getByRole("region", { name: "Place" }).boundingBox())!;
  return [(card.x + card.width + width) / 2, time.y / 2];
}

const pointsAt = (time: number) => calls([["ground_points", time]])[0] as number[];
const WHITE = rgb("#ffffff");
const CYAN = rgb("#3fe0f5");

test("2: a satellite's name follows it, and the map goes there once", async ({ page }) => {
  await open(page);
  const names = ask(HELSINKI, 24).satellites.map((s) => s.satellite.name);
  const points = pointsAt(NOW);
  const first = await firstView(page);
  // The one farthest north, one near the equator, and one that is not in the first view if there is any.
  const byLatitude = names.map((_, i) => i).sort((a, b) => points[3 * b] - points[3 * a]);
  const inSight = (i: number) => {
    const [x, y] = place(first, points[3 * i], points[3 * i + 1]);
    return x > 0 && x < first.w && y > 0 && y < first.h;
  };
  const outside = byLatitude.find((i) => !inSight(i)) ?? byLatitude.at(-1)!;
  for (const i of [byLatitude[0], byLatitude[32], outside]) {
    await type(page, names[i].split("-")[1].toLowerCase());
    await page.clock.runFor(48);
    const panel = page.getByRole("region", { name: names[i] });
    await expect(panel).toBeVisible();
    await expect(page.locator(".map-name", { hasText: names[i] })).toBeVisible();
    await expect(head(page)).toHaveCount(0);
    const at = await freeMiddle(page);
    // At the present scale: with any other the next satellites would not be where they are looked for.
    const k = first.k;
    const view: View = {
      ...first,
      lon: turn(points[3 * i + 1] - (at[0] - first.w / 2) / k),
      y: up(points[3 * i]) + (at[1] - first.h / 2) / k,
    };
    const covered = await boxes(page);
    const others = names
      .map((_, j): [number, Point] => [j, place(view, points[3 * j], points[3 * j + 1])])
      .filter(([j, p]) => j !== i && clear(covered, p, 8) && p[0] > 8 && p[0] < view.w - 8 && p[1] > 8 && p[1] < view.h - 8)
      .filter(([, p]) => Math.hypot(p[0] - at[0], p[1] - at[1]) > 60)
      .map(([, p]) => p)
      .slice(0, 5);
    expect(others.length).toBeGreaterThan(2);
    let picture = await look(page);
    expect(await picture.has([at], WHITE, 2), names[i]).toEqual([true]);
    expect(await picture.has(others, CYAN, 3), names[i]).toEqual(others.map(() => true));
    console.log(`${names[i]} at ${points[3 * i].toFixed(1)} N, in the middle at ${at.map(Math.round)}`);

    // It does not keep following: later the satellite has moved, and the map has not.
    await page.getByRole("button", { name: "300×" }).click();
    await page.clock.runFor(1000);
    await page.getByRole("button", { name: "Pause" }).click();
    await page.clock.runFor(32);
    const text = (await page.getByLabel("Time on the map").textContent())!;
    const then = Date.parse(`30 Dec 2026 ${text.split(" ")[3]} GMT+0100`) / 1000 + 0.5;
    expect(then - NOW).toBeGreaterThan(200);
    const later = pointsAt(then);
    const own = place(view, later[3 * i], later[3 * i + 1]);
    expect(Math.hypot(own[0] - at[0], own[1] - at[1])).toBeGreaterThan(20);
    picture = await look(page);
    if (clear(covered, own, 5) && own[1] > 5) expect(await picture.has([own], WHITE, 2), names[i]).toEqual([true]);
    await page.getByRole("button", { name: "Close" }).click();
    await page.getByRole("button", { name: "Live" }).click();
    await page.clock.runFor(32);
  }
});

test.describe("with motion", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("2: the map takes 1.1 s to go to a satellite, and a click on one moves nothing", async ({ page }) => {
    await open(page);
    const points = pointsAt(NOW);
    const view = await firstView(page);
    const names = ask(HELSINKI, 24).satellites.map((s) => s.satellite.name);
    const index = names.findIndex((_, i) => {
      const [x, y] = place(view, points[3 * i], points[3 * i + 1]);
      return x > 0.2 * view.w && x < 0.8 * view.w && y > 0.6 * view.h && y < 0.8 * view.h;
    });
    const at = place(view, points[3 * index], points[3 * index + 1]);
    await page.mouse.click(...at);
    await page.clock.runFor(1500);
    await expect(page.getByRole("region", { name: names[index] })).toBeVisible();
    expect(await (await look(page)).has([at], WHITE, 2)).toEqual([true]);
    await page.getByRole("button", { name: "Close" }).click();

    // A far one: of a short way too little is left shortly before the end to be seen.
    const way = (i: number) => (Math.abs(points[3 * i]) < 60 ? Math.abs(turn(points[3 * i + 1] - view.lon)) : 0);
    const far = names.map((_, i) => i).sort((a, b) => way(b) - way(a))[0];
    expect(way(far) * view.k).toBeGreaterThan(300);
    await type(page, names[far].split("-")[1]);
    await page.clock.runFor(900);
    const middle = await freeMiddle(page);
    expect(await (await look(page)).has([middle], WHITE, 1)).toEqual([false]);
    await page.clock.runFor(300);
    expect(await (await look(page)).has([middle], WHITE, 2)).toEqual([true]);
  });
});

for (const [name, place] of Object.entries(PLACES)) {
  test(`3: the list is the native engine's, ${name}`, async ({ page }) => {
    await open(page);
    await choose(page, typed(place));
    for (const hours of [24, 48, 72]) {
      if (hours !== 24) {
        await page.getByRole("button", { name: `${hours} h` }).click();
        await answered(page);
      }
      const result = ask(place, hours);
      const chances = chancesOf(result);
      if (!chances.length) {
        await expect(page.locator(".none")).toHaveText(`No chance in ${hours} h`);
        continue;
      }
      await expect(rows(page)).toHaveCount(chances.length);
      const { lines, rows: shown } = await read(page);
      expect(lines).toEqual(expected(result, daysOf(place, hours), ZONE));

      const times = shown.map((r) => r.time.replace("~", ""));
      const gaps = shown.slice(1).map((r) => r.right);
      expect(wrongGaps(times, gaps)).toEqual([]);
      for (const [i, gap] of gaps.entries()) {
        expect(shown[i + 1].whole).toContain(`${gap.slice(1)} after the one before`);
      }
      // The same check finds gaps that are rounded from the exact times.
      const rounded = chances.slice(1).map((c, i) => `+${Math.round((c.start - chances[i].start) / 60)} min`);
      expect(wrongGaps(times, rounded).length).toBeGreaterThan(0);

      const dates = lines.filter((l) => /^\w{3} \d+ \w{3}$/.test(l));
      if (hours === 72) expect(dates.length).toBeGreaterThanOrEqual(2);
      const total = gaps.reduce((sum, g) => sum + minutesOf(g), 0);
      console.log(`${name} ${hours} h: ${chances.length} chances, ${dates.length} dates, gaps ${total} min`);
    }
  });
}

/** A chance before which nothing has been open for a while. */
function lonely(): Chance {
  const chances = chancesOf(ask(HELSINKI, 24));
  const found = chances.find((c, i) => i > 0 && chances.slice(0, i).every((b) => b.end < c.start - 500));
  return found!;
}

test("3: the first row says how long from now", async ({ page }) => {
  const chance = lonely();
  const at = Math.floor(chance.start - 7.5 * 60);
  await open(page, at * 1000);
  await choose(page, typed(HELSINKI));
  // Minutes in one step, without their thousands of frames.
  const pass = async (seconds: number) => {
    await page.clock.fastForward(Math.round(seconds * 1000));
    await page.clock.runFor(32);
  };
  const first = rows(page).first();
  const time = minute(chance.start, ZONE);
  await expect(first).toContainText(time);
  await expect(first).toContainText("in 7 min");
  await pass(chance.start - 30 - at);
  await expect(first).toContainText("in a moment");
  await pass(33);
  await expect(first).toContainText(/now$/);
  await expect(first).toContainText(time);
  await pass(chance.end - chance.start);
  // A new search: the chance that has ended is gone.
  await expect(first).not.toHaveAttribute("aria-label", new RegExp(`^${time}, .*(now|passed)`));
});

test("3: the place's clock and how far it is from the visitor's", async ({ page }) => {
  await open(page);
  for (const [text, clock] of [
    ["Helsinki", "18:00 +1 h"],
    ["Quito", "11:00 −6 h"],
    ["27.70, 85.30", "~21:45 +4 h 45 min"],
    ["Madrid", "17:00"],
  ]) {
    await choose(page, text);
    await expect(head(page).locator("xpath=following-sibling::p")).toHaveText(whole(clock));
  }
});

test("3: scrolled to its middle, the list still shows its sun or moon", async ({ page }) => {
  await open(page);
  for (const place of [HELSINKI, PLACES.longyearbyen]) {
    await choose(page, typed(place));
    await page.getByRole("button", { name: "72 h" }).click();
    await answered(page);
    const list = page.getByRole("group", { name: "Chances" });
    await list.evaluate((l) => {
      l.scrollTop = (l.scrollHeight - l.clientHeight) / 2;
    });
    const seen = await list.evaluate((l) => {
      const box = l.getBoundingClientRect();
      const x = box.left + 20;
      const line = document.elementFromPoint(x, box.top + 8)?.closest("p");
      const row = document.elementFromPoint(x + 40, box.top + 45)?.closest("button, p");
      return {
        picture: line?.querySelector("[role=img]")?.getAttribute("aria-label"),
        section: line?.closest(".stretch") === row?.closest(".stretch"),
        row: row?.getAttribute("aria-label") ?? "",
      };
    });
    expect(["Day", "Night"]).toContain(seen.picture);
    if (seen.row) expect(seen.row).toContain(seen.picture === "Day" ? "by day" : "at night");
    await page.getByRole("button", { name: "24 h" }).click();
  }
});

test("3: the strip agrees with the engine, by pixels", async ({ page }) => {
  await open(page);
  await choose(page, typed(HELSINKI));
  const box = (await page.getByRole("slider").boundingBox())!;
  const chances = chancesOf(ask(HELSINKI, 24));
  const x = (time: number) => ((time - NOW) / (24 * 3600)) * box.width;
  const colours = {
    good: [rgb("#34d399"), rgb("#5ff0bb")],
    lower: [rgb("#fbbf24"), rgb("#ffd35c")],
  };
  const picture = await look(page);
  const ratio = picture.ratio;
  // High up only the tall marks of a good chance, further down both.
  const high = await picture.row(box.x, box.y + 32, box.width);
  const low = await picture.row(box.x, box.y + 52, box.width);
  const at = (row: typeof high, centre: number, within: number, among: typeof colours.good) =>
    row.some((p, i) => Math.abs((i + 0.5) / ratio - centre) <= within && among.some((c) => same(p, c)));

  let hidden = 0;
  for (const { start, o } of chances) {
    // The handle stands at the present, at the left end.
    if (x(start) < 5) {
      hidden++;
      continue;
    }
    const good = o.in_quality_range;
    const label = `${minute(start, ZONE)} at ${x(start).toFixed(1)}`;
    expect(at(good ? high : low, x(start), 1, good ? colours.good : colours.lower), label).toBe(true);
  }
  for (const row of [high, low]) {
    for (const [i, pixel] of row.entries()) {
      if (![...colours.good, ...colours.lower].some((c) => same(pixel, c))) continue;
      const here = (i + 0.5) / ratio;
      const nearest = Math.min(...chances.map((c) => Math.abs(x(c.start) - here)));
      expect(nearest, `a mark at ${here}`).toBeLessThanOrEqual(3);
    }
  }

  const ground = await picture.row(box.x, box.y + 20, box.width);
  const [day, night] = [rgb("#52709c"), rgb("#0a1222")];
  const turns = daysOf(HELSINKI, 24).periods.slice(1);
  expect(turns.length).toBe(2);
  for (const { day: isDay, start } of turns) {
    const c = x(start.time);
    const pixel = (offset: number) => ground[Math.round((c + offset) * ratio - 0.5)];
    expect(same(pixel(-1.5), isDay ? night : day), `before ${minute(start.time, ZONE)}`).toBe(true);
    expect(same(pixel(1.5), isDay ? day : night), `after ${minute(start.time, ZONE)}`).toBe(true);
  }
  console.log(`strip: ${chances.length} chances, ${hidden} under the handle, ${turns.length} turns`);
});

test("12: the band of the list tells day from night, in both themes", async ({ page }) => {
  await open(page);
  await choose(page, typed(HELSINKI));
  await page.getByRole("button", { name: "72 h" }).click();
  await answered(page);
  const list = page.getByRole("group", { name: "Chances" });
  for (const theme of ["dark", "light"]) {
    const colours: Rgb[] = [];
    for (const light of ["at night", "by day"]) {
      const row = list.getByRole("button", { name: light }).first();
      await row.scrollIntoViewIfNeeded();
      await page.clock.runFor(20);
      const box = (await row.boundingBox())!;
      const left = (await list.boundingBox())!.x;
      colours.push((await (await look(page)).at([[left + 2, box.y + box.height / 2]]))[0]);
    }
    const ratio = contrast(colours[0], colours[1]);
    console.log(`band, ${theme}: ${ratio.toFixed(2)} to 1`);
    expect(ratio).toBeGreaterThanOrEqual(3);
    if (theme === "dark") await page.getByRole("button", { name: "Use the light theme" }).click();
  }
});

test.describe("8: another time zone", () => {
  test.use({ timezoneId: "America/New_York" });

  test("8: the list and the strip are in the visitor's time", async ({ page }) => {
    const zone = "America/New_York";
    await open(page);
    await choose(page, typed(HELSINKI));
    const { lines } = await read(page);
    expect(lines).toEqual(expected(ask(HELSINKI, 24), daysOf(HELSINKI, 24), zone));

    const box = (await page.getByRole("slider").boundingBox())!;
    const hours = await page.locator(".strip .hour").all();
    expect(hours.length).toBeGreaterThanOrEqual(3);
    for (const hour of hours) {
      const at = (await hour.boundingBox())!;
      const time = NOW + ((at.x + at.width / 2 - box.x) / box.width) * 24 * 3600;
      const text = (await hour.textContent())!;
      const nearest = Math.round(time / 3600) * 3600;
      expect(Math.abs(time - nearest)).toBeLessThan((2 / box.width) * 24 * 3600);
      const midnight = minute(nearest, zone) === "00:00";
      expect(text).toBe(midnight ? date(nearest, zone).split(" ").slice(0, 2).join(" ") : minute(nearest, zone));
    }
    await expect(page.locator(".strip .handle")).toHaveText(minute(NOW, zone));
  });

  test("8: Pago Pago has its own clock", async ({ page }) => {
    await open(page);
    await choose(page, "Pago Pago");
    await expect(page.getByLabel("Local time").locator("xpath=..")).toHaveText(whole("05:00 −6 h"));
  });
});
