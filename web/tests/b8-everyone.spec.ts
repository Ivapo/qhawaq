// Gate B8: by keyboard alone, by ear, without motion, with little contrast, with a thumb.

import type { Page } from "@playwright/test";

import { depth, marks, type Marks, OUTLINE, type Theme, THEMES } from "../src/theme";
import { chancesOf, expected, plain } from "./answers";
import { contrast, over, rgb, type Rgb } from "./look";
import { answered, back, calls, choose, expect, line, LINE, native, open, PLACES, START_MS, test, typed, way } from "./setup";

test.use({ stepped: true });

const NOW = START_MS / 1000;
const ZONE = "Europe/Madrid";

/** What has the focus, which must show. */
async function focus(page: Page): Promise<string> {
  await page.clock.runFor(32);
  const found = await page.evaluate(() => {
    const e = document.activeElement as HTMLElement;
    const style = getComputedStyle(e);
    const box = e.getBoundingClientRect();
    return {
      name: e.getAttribute("aria-label") ?? e.closest(".facts")?.getAttribute("class") ?? "",
      text: e.tagName === "BUTTON" || e.tagName === "A" ? e.textContent! : "",
      shown: e !== document.body && style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 2,
      inSight: box.width > 0 && box.bottom > 0 && box.top < innerHeight,
    };
  });
  const name = plain(found.name && found.name !== "facts" ? found.name : found.text || found.name);
  expect(found.shown, `the focus shows on "${name}"`).toBe(true);
  expect(found.inSight, `"${name}" is in sight`).toBe(true);
  return name;
}

/** Presses Tab until something has the focus. Gives how often. */
async function tabTo(page: Page, name: string | RegExp, key = "Tab"): Promise<number> {
  for (let i = 1; i <= 60; i++) {
    await page.keyboard.press(key);
    // After the last control comes the browser's own bar, and then the first.
    if (await page.evaluate(() => document.activeElement === document.body)) continue;
    const here = await focus(page);
    if (typeof name === "string" ? here === name : name.test(here)) return i;
  }
  throw new Error(`no Tab reaches ${name}`);
}

test("by keyboard alone", async ({ page }) => {
  test.slow();
  await open(page);
  const keys = page.keyboard;
  const list = page.getByRole("group", { name: "Chances" });
  const chosen = page.locator(".chance[aria-pressed=true]");
  const FIELD = "Find a place or a satellite";

  // A city.
  await tabTo(page, FIELD);
  await keys.type("longye");
  await page.clock.runFor(32);
  await keys.press("Enter");
  await answered(page);
  await expect(page.getByRole("heading", { name: "Longyearbyen" })).toBeVisible();

  // 72 h: hundreds of rows, and one stop for the Tab key.
  await tabTo(page, "72 h");
  await keys.press("Enter");
  await answered(page);
  const count = await list.getByRole("button").count();
  expect(count).toBeGreaterThan(300);
  await tabTo(page, FIELD);
  await tabTo(page, "Back to the examples");
  await keys.press("Tab");
  const first = await focus(page);
  expect(first).toMatch(/^(about )?\d\d:\d\d, /);
  await keys.press("Tab");
  expect(await focus(page)).toMatch(LINE);
  await keys.press("Shift+Tab");
  expect(await focus(page)).toBe(first);
  const at = () => page.evaluate(() => Number((document.activeElement as HTMLElement).dataset.row));
  await keys.press("ArrowDown");
  await keys.press("ArrowDown");
  expect(await at()).toBe(2);
  await keys.press("ArrowUp");
  expect(await at()).toBe(1);
  await keys.press("End");
  expect(await at()).toBe(count - 1);
  await focus(page);
  await keys.press("Home");
  expect(await at()).toBe(0);
  await focus(page);
  await keys.press("ArrowDown");

  // A chance.
  await keys.press("Enter");
  await page.clock.runFor(32);
  await expect(chosen).toHaveCount(1);
  await expect(chosen).toHaveAttribute("data-row", "1");
  await keys.press("Tab");
  expect(await focus(page)).toMatch(LINE);

  // Its details, and every page behind them. The focus goes in, and the arrow gives it back.
  const panel = page.locator(".panel");
  const title = panel.getByRole("heading", { level: 2 });
  await keys.press("Enter");
  expect(await focus(page)).toBe("facts");
  for (const [way, name] of [
    ["How it is worked out", "How it is worked out"],
    [/^Why not the other \d+/, "Why not"],
  ] as const) {
    await tabTo(page, way);
    await keys.press("Enter");
    expect(await focus(page)).toBe("facts");
    await expect(title).toHaveText(name);
    // Everything on it can be reached.
    await keys.press("Tab");
    expect(await page.evaluate(() => document.activeElement!.closest(".facts") !== null)).toBe(true);
    await focus(page);
    await tabTo(page, "Back to Details", "Shift+Tab");
    await keys.press("Enter");
    await expect(title).toHaveText("Details");
    expect(await focus(page)).toMatch(way);
  }
  await keys.press("Enter");
  await expect(title).toHaveText("Why not");
  await keys.press("Escape");
  await expect(panel).toHaveCount(0);
  expect(await focus(page)).toMatch(LINE);
  // The same by its cross.
  await keys.press("Enter");
  await focus(page);
  await keys.press("Shift+Tab");
  expect(await focus(page)).toBe("Close");
  await keys.press("Enter");
  await expect(panel).toHaveCount(0);
  expect(await focus(page)).toMatch(LINE);

  // A panel that changes because a chance was chosen takes nothing.
  await keys.press("Enter");
  await expect(panel.getByRole("heading", { level: 3 }).first()).toContainText("ICEYE");
  const before = await panel.getByRole("heading", { level: 3 }).first().textContent();
  await tabTo(page, /^(about )?\d\d:\d\d, /, "Shift+Tab");
  await keys.press("ArrowDown");
  await keys.press("Enter");
  await page.clock.runFor(32);
  await expect(panel.getByRole("heading", { level: 3 }).first()).not.toHaveText(before!);
  expect(await at()).toBe(2);
  await focus(page);
  await keys.press("Escape");
  await expect(panel).toHaveCount(0);
  expect(await at()).toBe(2);

  // Time.
  await tabTo(page, "Moment on the map");
  const moment = () => page.getByLabel("Time on the map").textContent();
  const was = await moment();
  await keys.press("ArrowRight");
  await page.clock.runFor(32);
  expect(await moment()).not.toBe(was);
  await keys.press("PageUp");
  await keys.press("Home");
  await page.clock.runFor(32);
  await expect(page.getByRole("slider")).toHaveAttribute("aria-valuenow", "0");

  // The sources, and everything in them.
  await tabTo(page, "Qhawaq: sources and checks");
  await keys.press("Enter");
  expect(await focus(page)).toBe("facts");
  for (const link of ["88%, target 95%: missed", "CC BY 4.0", "OpenStreetMap", "OFL"]) await tabTo(page, link);
  await keys.press("Escape");
  expect(await focus(page)).toBe("Qhawaq: sources and checks");

  // The switches.
  await tabTo(page, "Use the light theme", "Shift+Tab");
  await keys.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await tabTo(page, "City names", "Shift+Tab");
  await keys.press("Space");
  await expect(page.getByRole("button", { name: "City names" })).toHaveAttribute("aria-pressed", "true");

  // A satellite. Its panel gives the focus back to the field that opened it.
  await tabTo(page, FIELD);
  await keys.type("x63");
  await page.clock.runFor(32);
  await keys.press("Enter");
  expect(await focus(page)).toBe("facts");
  await expect(page.getByRole("region", { name: "ICEYE-X63" })).toBeVisible();
  await keys.press("Escape");
  await expect(panel).toHaveCount(0);
  expect(await focus(page)).toBe(FIELD);

  // Back to the examples. What was pressed is gone, and the focus is not lost.
  await tabTo(page, "Back to the examples");
  await keys.press("Enter");
  await expect(page.getByRole("button", { name: /Tenerife/ })).toBeVisible();
  expect(await focus(page)).toBe(FIELD);
  await tabTo(page, /^Tenerife/);
  await keys.press("Enter");
  await answered(page);
  await focus(page);
});

test("a panel whose opener is gone gives the focus to the field", async ({ page }) => {
  await open(page);
  await choose(page, typed(PLACES.helsinki));
  await line(page).focus();
  await page.keyboard.press("Enter");
  await page.clock.runFor(32);
  // The place is let go while its details are open, and the sources are opened from there.
  await page.getByRole("button", { name: "Back to the examples" }).click();
  await page.clock.runFor(32);
  await expect(page.locator(".panel")).toHaveCount(0);
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.getByRole("button", { name: "Qhawaq: sources and checks" }).evaluate((b: HTMLElement) => {
    b.click();
  });
  await page.evaluate(() => document.querySelector("footer .name")!.remove());
  await page.keyboard.press("Escape");
  await page.clock.runFor(32);
  expect(await page.evaluate(() => document.activeElement?.getAttribute("aria-label"))).toBe(
    "Find a place or a satellite",
  );
});

test("a screen reader hears each row whole", async ({ page }) => {
  await open(page);
  await choose(page, typed(PLACES.helsinki));
  const [result] = native([PLACES.helsinki], 24);
  const [days] = calls([["day_and_night", ...PLACES.helsinki, NOW, 24]]);
  const tools = await page.context().newCDPSession(page);
  const { nodes } = await tools.send("Accessibility.getFullAXTree");
  const buttons = nodes.filter((n) => !n.ignored && n.role?.value === "button").map((n) => plain(String(n.name?.value)));
  const rows = buttons.filter((n) => /^(about )?\d\d:\d\d, /.test(n));
  const wanted = expected(result, days, ZONE).filter((l) => /, (by day|at night)$/.test(l));
  expect(rows.map((r) => r.split(", ").slice(0, 3).join(", "))).toEqual(wanted);
  expect(rows[0]).toMatch(/, in .*(min|h)$/);
  for (const row of rows.slice(1)) expect(row).toMatch(/, (\d+ h)? ?(\d+ min)? after the one before$/);
  await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(3).click();
  await page.clock.runFor(32);
  await expect(page.locator(".chance[aria-pressed=true]")).toHaveAttribute(
    "aria-label",
    /, (by day|at night), time error (\d+(\.\d)?\ss|not measured), (on its way|now|passed)$/,
  );
});

test("without motion a chosen chance is its moment, held still", async ({ page }) => {
  await open(page);
  await choose(page, typed(PLACES.helsinki));
  const chance = chancesOf(native([PLACES.helsinki], 24)[0])[3];
  await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(3).click();
  await page.clock.runFor(32);
  const shown = async () => (await page.getByLabel("Time on the map").textContent())!.split(" ")[3];
  const time = new Date(Math.floor(chance.o.shown.time) * 1000).toLocaleTimeString("en-GB", { timeZone: ZONE });
  expect(await shown()).toBe(time);
  // The sphere is drawn a little less often.
  await page.clock.runFor(300);
  const picture = await page.screenshot();
  await page.clock.runFor(3000);
  expect(await shown()).toBe(time);
  expect((await page.screenshot()).equals(picture)).toBe(true);
});

// ---- Contrast, from the page's own colours ----

/** A colour with its own opacity, over another. */
const laid = (colour: string, ground: Rgb): Rgb =>
  over(rgb(colour), colour.length > 7 ? Number.parseInt(colour.slice(7), 16) / 255 : 1, ground);

/** Sea and land from full day to the deepest night, with the Sun's elevation in steps of 0.1 deg. */
function grounds(t: Theme): { elevation: number; ground: Rgb; marks: Marks }[] {
  return Array.from({ length: 200 }, (_, i) => 5 - i / 10).flatMap((elevation) =>
    [t.sea, t.land].map((g) => ({
      elevation,
      ground: over(rgb(t.night), t.nightOpacity * depth(elevation, LIMIT), rgb(g)),
      marks: marks(t, elevation),
    })),
  );
}
/** Where the engine says that the day ends. */
const LIMIT = (native([PLACES.quito], 24)[0].satellites.flatMap((s) =>
  s.outcome.kind === "opportunities" ? [s.outcome.list[0].daylight.limit.value] : [],
))[0];

for (const name of ["dark", "light"] as const) {
  test(`everything stands out, ${name}`, () => {
    const t = THEMES[name];
    const all = grounds(t);
    const worst: Record<string, number> = {};
    const see = (what: string, value: number) => {
      worst[what] = Math.min(worst[what] ?? 99, value);
    };
    // Text on glass, over every ground, and where a row under the pointer or the field lies on it.
    const glass = all.map((g) => laid(t.card, g.ground));
    for (const plainGlass of glass) {
      for (const ground of [plainGlass, laid(t.hover, plainGlass)]) {
        for (const c of ["text", "strong", "soft", "accent"] as const) see("text", contrast(rgb(t[c]), ground));
        for (const c of ["good", "lower"] as const) see("the list's bars", contrast(rgb(t[c]), ground));
      }
      see("text", contrast(rgb(t.strip.chosen), plainGlass));
    }
    see("text", contrast(rgb(t.onAccent), rgb(t.accent)));
    for (const c of ["text", "strong", "soft", "accent"] as const) see("text", contrast(rgb(t[c]), rgb(t.footer)));

    for (const { ground, marks: m } of all) {
      see("names on the map", contrast(rgb(m.name), laid(m.halo, ground)));
      const best = (colour: string, under: Rgb, outline: string | null = OUTLINE) =>
        Math.max(contrast(rgb(colour), under), outline ? contrast(rgb(outline), under) : 0);
      see("satellites", best(m.satellite, ground, m.round));
      see("satellites", best(m.followed, ground, m.round));
      for (const under of [ground, over(rgb(m.good), m.fill, ground), over(rgb(m.lower), m.fill, ground)]) {
        see("the place", best(m.place, under));
        see("the areas' edges", best(m.good, under));
        see("the areas' edges", best(m.lower, under));
      }
    }

    const s = t.strip;
    for (const [ground, good, lower] of [
      [s.day, s.goodByDay, s.lowerByDay],
      [s.night, s.goodByNight, s.lowerByNight],
    ]) {
      see("the strip's marks", contrast(rgb(good), rgb(ground)));
      see("the strip's marks", contrast(rgb(lower), rgb(ground)));
      const handle = Math.max(contrast(rgb(s.chosen), rgb(ground)), contrast(rgb(s.round), rgb(ground)));
      see("the strip's handle", handle);
    }
    console.log(`${name}: ${Object.entries(worst).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(", ")}`);
    for (const [what, value] of Object.entries(worst)) {
      expect(value, what).toBeGreaterThanOrEqual(/text|names/.test(what) ? 4.5 : 3);
    }
  });
}

for (const name of ["dark", "light"] as const) {
  test(`the panel has those colours and no others, ${name}`, async ({ page }) => {
    const t = THEMES[name];
    await page.addInitScript((theme) => localStorage.setItem("qhawaq.theme", theme), name);
    await open(page);
    await choose(page, typed(PLACES.helsinki));
    await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(2).click();
    await page.clock.runFor(32);
    await line(page).click();
    const texts = new Set<string>();
    const look = async () => {
      const found = await page.locator(".panel, .panel *").evaluateAll((all) =>
        all
          .filter((e) => [...e.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()))
          .map((e) => {
            const grounds: string[] = [];
            for (let at: Element | null = e; at && !at.classList.contains("panel"); at = at.parentElement) {
              const ground = getComputedStyle(at).backgroundColor;
              if (ground !== "rgba(0, 0, 0, 0)") grounds.push(ground);
            }
            return `${getComputedStyle(e).color} on ${grounds.join(", ") || "glass"}`;
          }),
      );
      for (const text of found) texts.add(text);
    };
    await look();
    for (const to of ["how", "why"] as const) {
      await way(page, to).click();
      await expect(page.locator(".panel .assumed").first()).toBeVisible();
      await look();
      await back(page).click();
    }
    const css = (colour: string) => `rgb(${rgb(colour).join(", ")})`;
    const [hover, alpha] = [rgb(t.hover).join(", "), Number.parseInt(t.hover.slice(7), 16) / 255];
    const known = [t.text, t.strong, t.soft, t.accent].map(css);
    for (const text of texts) {
      const [colour, ground] = text.split(" on ");
      expect(known, text).toContain(colour);
      if (ground === "glass") continue;
      expect(ground, text).toContain(hover);
      expect(Math.abs(Number(ground.match(/([\d.]+)\)$/)![1]) - alpha), text).toBeLessThan(0.01);
    }
    console.log(`${texts.size} kinds of text`);
  });
}

test("nothing is told by colour alone", async ({ page }) => {
  await open(page);
  await choose(page, typed(PLACES.helsinki));
  const bars = await page.locator(".chance .soft:has(.bar)").evaluateAll((all) =>
    all.map((e) => ({ word: e.textContent!.trim(), height: e.querySelector(".bar")!.getBoundingClientRect().height })),
  );
  expect(new Set(bars.map((b) => b.word))).toEqual(new Set(["good", "lower"]));
  for (const { word, height } of bars) expect(height).toBe(word === "good" ? 13 : 7);
  const suns = await page.locator(".turn [role=img]").evaluateAll((all) =>
    all.map((e) => [e.getAttribute("aria-label"), e.querySelector("svg")!.innerHTML]),
  );
  expect(new Set(suns.map(([a]) => a)).size).toBe(2);
  expect(new Set(suns.map(([, b]) => b)).size).toBe(2);
  const names = page.getByRole("button", { name: "City names" });
  const off = await names.innerHTML();
  await names.click();
  await page.clock.runFor(32);
  expect(await names.innerHTML()).not.toBe(off);
});

test("at phone size everything answers to a thumb", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page);
  const seen = new Set<string>();
  const check = async (state: string) => {
    await page.clock.runFor(32);
    const all = await page.evaluate(() =>
      [...document.querySelectorAll("button, a, input, [role=option], [role=slider]")]
        .filter((e) => e.checkVisibility({ visibilityProperty: true }))
        .map((e) => ({
          name: e.getAttribute("aria-label") ?? e.textContent!,
          height: Math.min(...[...e.getClientRects()].map((r) => r.height)),
        })),
    );
    for (const { name } of all) seen.add(name);
    expect(all.filter((e) => e.height < 44), state).toEqual([]);
  };
  await check("the start");
  await page.getByLabel("Find a place or a satellite").fill("san");
  await check("search results");
  await choose(page, typed(PLACES.longyearbyen));
  await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(2).click();
  await check("an answer");
  await line(page).click();
  await check("details");
  for (const to of ["how", "why"] as const) {
    await way(page, to).click();
    await check(`details, ${to}`);
    await back(page).click();
  }
  await page.getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Qhawaq: sources and checks" }).click();
  await check("the sources");
  console.log(`${seen.size} things to press`);
});
