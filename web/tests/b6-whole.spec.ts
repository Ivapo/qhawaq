// Gate B6, point 9, and that nothing overlaps: the sphere, and every state of the page.

import type { Page } from "@playwright/test";

import { dragTo, firstView, look, middle, type Point, rgb, same, turn, up, type View } from "./look";
import { answered, choose, expect, HOUR_MS, open, PLACES, START_MS, test, type, typed } from "./setup";

test.use({ stepped: true });

const PINK = rgb("#ff8abb");
const small = (page: Page) => page.viewportSize()!.width < 500;
/** Long enough for the sphere to be drawn again. */
const settle = (page: Page) => page.clock.runFor(260);

async function sphereBox(page: Page) {
  const box = (await page.locator(".sphere canvas").boundingBox())!;
  return { ...box, middle: [box.x + box.width / 2, box.y + box.height / 2] as Point };
}

/** The middle of all pixels of the place's colour on the sphere, and how many there are. */
async function pink(page: Page) {
  const box = await sphereBox(page);
  const picture = await look(page);
  const [square] = await picture.around([box.middle], box.width / 2);
  let [x, y, count] = [0, 0, 0];
  for (const [i, pixel] of square.pixels.entries()) {
    if (!same(pixel, PINK)) continue;
    x += (i % square.side) - (square.side - 1) / 2;
    y += Math.floor(i / square.side) - (square.side - 1) / 2;
    count++;
  }
  return { count, off: count ? Math.hypot(x, y) / count / picture.ratio : Number.NaN };
}

test("9: the sphere has the middle of the map in its middle", async ({ page }) => {
  await open(page);
  if (small(page)) {
    await expect(page.locator(".sphere")).toBeHidden();
    return;
  }
  for (const name of ["quito", "capeTown", "helsinki", "suva", "longyearbyen"] as const) {
    const [latitude, longitude] = PLACES[name];
    await choose(page, typed(PLACES[name]));
    // The place was brought to the middle of what is free, at twice the smallest scale.
    const first = await firstView(page);
    const card = (await page.getByRole("region", { name: "Place" }).boundingBox())!;
    const time = (await page.getByRole("region", { name: "Time" }).boundingBox())!;
    const k = (2 * first.w) / 360;
    const half = first.h / 2 / k;
    const most = up(90) - half + Math.min(60, 0.7 * half);
    const aim = up(latitude) + (time.y / 2 - first.h / 2) / k;
    let view: View = {
      ...first,
      k,
      lon: turn(longitude - ((card.x + card.width + first.w) / 2 - first.w / 2) / k),
      y: Math.max(-most, Math.min(most, aim)),
    };
    view = await dragTo(page, view, latitude, longitude, [view.w / 2, view.h / 2]);
    await page.mouse.move(view.w / 2, 5);
    await settle(page);
    const at = await pink(page);
    expect(at.count, name).toBeGreaterThan(8);
    expect(at.off, name).toBeLessThan(2);
    // The other side of the Earth in the middle.
    view = await dragTo(page, view, -latitude, longitude + 180, [view.w / 2, view.h / 2]);
    await settle(page);
    expect((await pink(page)).count, name).toBe(0);
    console.log(`${name}: ${at.count} pixels, ${at.off.toFixed(2)} from the middle`);
    await page.getByRole("button", { name: "Show the whole world" }).click();
    await page.clock.runFor(32);
  }
});

test("9: its night is the map's", async ({ page, browser }) => {
  test.skip(small(page), "there is none on a phone");
  const values: number[] = [];
  for (const at of [START_MS, START_MS + 12 * HOUR_MS]) {
    await open(page, at);
    await settle(page);
    const { middle: where } = await sphereBox(page);
    values.push(middle((await (await look(page)).around([where], 3))[0]));
    await page.evaluate(() => localStorage.clear());
  }
  console.log(`${browser.version()}: by day ${values[0].toFixed(4)}, at night ${values[1].toFixed(4)}`);
  expect(values[1]).toBeLessThan(0.7 * values[0]);
});

test("9: it is a picture and not a control", async ({ page }) => {
  test.skip(small(page), "there is none on a phone");
  await open(page);
  await settle(page);
  const { middle: at } = await sphereBox(page);
  await expect(page.getByText("not in 24 h")).toBeVisible();
  const before = await page.locator("body").innerText();
  await page.mouse.move(...at);
  const cursor = await page.evaluate(([x, y]) => getComputedStyle(document.elementFromPoint(x, y)!).cursor, at);
  expect(["default", "auto"]).toContain(cursor);
  await page.mouse.click(...at);
  await page.mouse.dblclick(at[0] + 20, at[1]);
  await settle(page);
  await expect(page.getByRole("heading")).toHaveCount(0);
  const clock = /\d\d:\d\d:\d\d/;
  expect((await page.locator("body").innerText()).replace(clock, "")).toBe(before.replace(clock, ""));

  for (let i = 0; i < 25; i++) {
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => !!document.activeElement?.closest(".sphere"))).toBe(false);
  }
  const tools = await page.context().newCDPSession(page);
  const { root } = await tools.send("DOM.getDocument");
  for (const selector of [".sphere", ".sphere canvas"]) {
    const { nodeId } = await tools.send("DOM.querySelector", { nodeId: root.nodeId, selector });
    const { nodes } = await tools.send("Accessibility.getPartialAXTree", { nodeId, fetchRelatives: false });
    expect(nodes.every((n) => n.ignored)).toBe(true);
  }
});

const PARTS = [".card", ".panel", ".time", ".zoom", ".sphere", "footer"];

/** Each part whole in the window, and none touching another. Gives what is wrong. */
async function wrong(page: Page): Promise<string[]> {
  await page.clock.runFor(48);
  return page.evaluate((parts) => {
    const all = parts.flatMap((name) => {
      const found = document.querySelector(name);
      if (!found || !found.checkVisibility({ visibilityProperty: true })) return [];
      const { left, top, right, bottom } = found.getBoundingClientRect();
      return [{ name, left, top, right, bottom }];
    });
    const faults: string[] = [];
    for (const [i, a] of all.entries()) {
      if (a.left < 0 || a.top < 0 || a.right > innerWidth + 0.5 || a.bottom > innerHeight + 0.5) {
        faults.push(`${a.name} is not whole`);
      }
      for (const b of all.slice(i + 1)) {
        const apart = a.right < b.left || b.right < a.left || a.bottom < b.top || b.bottom < a.top;
        if (!apart) faults.push(`${a.name} and ${b.name}`);
      }
    }
    const name = document.querySelector("footer .name")!.getBoundingClientRect();
    const top = document.elementFromPoint(name.left + 20, name.top + name.height / 2);
    if (name.right > innerWidth || name.bottom > innerHeight || !top?.closest("footer .name")) {
      faults.push("the name is not in sight");
    }
    if (document.querySelectorAll(".panel").length > 1) faults.push("two panels");
    return faults;
  }, PARTS);
}

for (const old of [false, true]) {
  test(`nothing overlaps, in any state${old ? ", with orbits over 24 h old" : ""}`, async ({ page }) => {
    test.slow();
    await open(page, START_MS + (old ? 30 * HOUR_MS : 0));
    const states: string[] = [];
    const check = async (state: string) => {
      expect(await wrong(page), state).toEqual([]);
      states.push(state);
    };
    const field = page.getByLabel("Find a place or a satellite");
    const close = page.getByRole("button", { name: "Close" });
    const line = page.getByRole("button", { name: /Details and what/ });
    const name = page.getByRole("button", { name: "Qhawaq: sources and checks" });
    const openAll = async () => {
      for (const more of await page.locator(".facts > button.opens, .facts > section .fact > dd > .opens").all()) {
        await more.click();
      }
      // In each list one working is open at a time.
      for (const list of await page.locator(".opened > ul").all()) await list.locator(".opens").last().click();
    };
    await check("the start");
    await field.fill("san");
    await expect(page.getByRole("option")).toHaveCount(6);
    await check("search results");
    await field.fill("");
    await name.click();
    await check("the sources, before a place");
    await close.click();
    await type(page, "x63");
    await check("a satellite, before a place");
    await close.click();

    await choose(page, typed(PLACES.helsinki));
    await check("an answer");
    await field.fill("san");
    await check("search results over an answer");
    await field.fill("");
    await page.getByRole("button", { name: "City names" }).click();
    await check("city names");
    await page.getByRole("button", { name: "72 h" }).click();
    await answered(page);
    await page.getByRole("group", { name: "Chances" }).getByRole("button").nth(3).click();
    await check("a chance");
    await line.click();
    await check("its details");
    await openAll();
    await check("its details, opened");
    await name.click();
    await check("the sources");
    await close.click();
    await type(page, "x63");
    await check("a satellite");
    await close.click();
    await choose(page, typed(PLACES.longyearbyen));
    await check("72 h at Longyearbyen");
    await line.click();
    await openAll();
    await check("its details, opened");
    await close.click();
    await choose(page, typed(PLACES.southPole));
    await check("no chance");
    await line.click();
    await openAll();
    await check("its details, opened");
    await close.click();
    // The longest name there is puts the clock under it.
    await choose(page, "Amundsen–Scott South Pole Station");
    await check("a long name");
    console.log(`${states.length} states`);
  });
}
