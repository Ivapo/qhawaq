// Gate B9: motion is smooth. Run it with `npm run test:speed`, on a machine that does nothing else.
//
// The test measures and not the page: it wraps `requestAnimationFrame` before the page loads. An empty
// page is measured just before and just after. If that one is not smooth either, the run was disturbed:
// it is printed, does not count, and is made again.

import type { Page } from "@playwright/test";

import { expect, PLACES, test, type, typed } from "./setup";

test.use({ running: true });

const FRAMES = 600;
const RUNS = 3;

/** One frame: when it began, how long its call took, that with what React then did, and the sphere. */
type Frame = [start: number, drawing: number, withReact: number, sphere: boolean];

declare global {
  interface Window {
    drawn: Frame[];
    long: number[];
  }
}

/** Runs in the page before anything else does. */
function watch() {
  window.drawn = [];
  window.long = [];
  new PerformanceObserver((list) => {
    for (const task of list.getEntries()) window.long.push(task.duration);
  }).observe({ type: "longtask" });

  let sphere = false;
  const context = HTMLCanvasElement.prototype.getContext as (...a: unknown[]) => unknown;
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...a: unknown[]) {
    const g = context.apply(this, a);
    if (this.closest(".sphere") && g instanceof CanvasRenderingContext2D && !Object.hasOwn(g, "drawImage")) {
      const draw = g.drawImage;
      g.drawImage = function (...image: unknown[]) {
        sphere = true;
        return (draw as (...a: unknown[]) => void).apply(g, image);
      };
    }
    return g;
  } as typeof HTMLCanvasElement.prototype.getContext;

  const request = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    request((at) => {
      sphere = false;
      const start = performance.now();
      callback(at);
      const drawing = performance.now() - start;
      const frame: Frame = [start, drawing, drawing, sphere];
      window.drawn.push(frame);
      // What React draws after a change waits in this queue.
      queueMicrotask(() => (frame[2] = performance.now() - start));
    });
}

const part = (all: number[], share: number) => [...all].sort((a, b) => a - b)[Math.ceil(share * all.length) - 1];
const gaps = (frames: Frame[]) => frames.slice(1).map((f, i) => f[0] - frames[i][0]);
const late = (all: number[]) => all.filter((g) => g > 25).length / all.length;
const ms = (value: number) => `${value.toFixed(2)} ms`;
const percent = (value: number) => `${(100 * value).toFixed(1)}%`;

/** The next frames of the page as it is. */
async function record(page: Page, count = FRAMES) {
  await page.evaluate(() => void (window.drawn = []));
  await page.waitForFunction((n) => window.drawn.length > n, count, { timeout: 120_000, polling: 250 });
  return page.evaluate((n) => window.drawn.slice(0, n + 1), count);
}

/** A page with nothing on it, at every frame. */
async function empty(page: Page) {
  await page.goto("about:blank");
  await page.evaluate(() => {
    const next = () => void requestAnimationFrame(next);
    next();
  });
  const all = gaps(await record(page));
  const rate = 1000 / part(all, 0.5);
  return { rate, late: late(all) };
}

/** Measures until a run was not disturbed, three times at most. */
async function undisturbed<T>(page: Page, name: string, measure: () => Promise<[T, string]>): Promise<T> {
  for (let run = 1; run <= RUNS; run++) {
    const before = await empty(page);
    expect(Math.abs(before.rate - 60), `the screen shows ${before.rate.toFixed(1)} pictures a second`).toBeLessThan(1);
    const [result, text] = await measure();
    const after = await empty(page);
    const disturbed = Math.max(before.late, after.late) > 0.01;
    console.log(
      `${name}, run ${run}${disturbed ? ", DISTURBED, does not count" : ""}: ${text}` +
        ` | empty page: ${before.rate.toFixed(1)} Hz, late ${percent(before.late)} before, ${percent(after.late)} after`,
    );
    if (!disturbed) return result;
  }
  throw new Error("Three disturbed runs. This is no result: ask the owner.");
}

/** The chip that draws, and that the whole window is on the screen. Otherwise nothing is measured. */
async function fit(page: Page) {
  const found = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl")!;
    const chip = gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")!.UNMASKED_RENDERER_WEBGL) as string;
    return { chip, inner: [innerWidth, innerHeight, devicePixelRatio], seen: document.visibilityState };
  });
  const tools = await page.context().newCDPSession(page);
  const { bounds } = await tools.send("Browser.getWindowForTarget");
  const { screenInfos } = (await tools.send("Emulation.getScreenInfos" as never)) as unknown as {
    screenInfos: { availWidth: number; availHeight: number; left: number; top: number; devicePixelRatio: number }[];
  };
  console.log(`${found.chip}; page ${found.inner.join(" x ")}; window ${JSON.stringify(bounds)}; screen ${JSON.stringify(screenInfos[0])}`);
  expect(found.chip).not.toMatch(/software|swiftshader|llvmpipe|basic render/i);
  expect(found.seen).toBe("visible");
  return { bounds, screen: screenInfos[0] };
}

async function load(page: Page, theme: string) {
  await page.addInitScript((theme) => {
    if (location.protocol === "about:") return;
    localStorage.setItem("qhawaq.theme", theme);
  }, theme);
  await page.goto("");
  await page.locator("footer").waitFor();
  await page.bringToFront();
}

/** The heaviest picture that the page can show. */
async function heaviest(page: Page, theme: string) {
  await load(page, theme);
  const names = page.getByRole("button", { name: "City names" });
  if ((await names.getAttribute("aria-pressed")) !== "true") await names.click();
  await type(page, typed(PLACES.longyearbyen));
  await page.getByRole("button", { name: "72 h" }).click();
  await expect(page.locator(".list[aria-busy=false]")).toBeVisible({ timeout: 60_000 });
  const rows = page.getByRole("group", { name: "Chances" }).getByRole("button");
  expect(await rows.count()).toBeGreaterThan(800);
  await rows.nth(3).click();
  await page.getByRole("button", { name: /Details and what is not known$/ }).click();
  await page.getByRole("button", { name: "300×" }).click();
  // Until the map has arrived.
  await page.waitForTimeout(1500);
  await expect(page.locator(".panel h3").first()).toContainText("ICEYE-");
}

function summary(frames: Frame[]) {
  const counted = frames.slice(0, FRAMES);
  const drawing = counted.map((f) => f[1]);
  const spheres = counted.filter((f) => f[3]);
  const between = gaps(frames);
  const seconds = (frames.at(-1)![0] - frames[0][0]) / 1000;
  const result = {
    drawing: part(drawing, 0.95),
    sphere: spheres.length ? part(spheres.map((f) => f[1]), 0.95) : null,
    spheres: spheres.length / seconds,
    late: late(between),
  };
  const text =
    `drawing ${ms(part(drawing, 0.5))} in the middle, ${ms(result.drawing)} at 95%, ${ms(Math.max(...drawing))} at most;` +
    ` with React ${ms(part(counted.map((f) => f[2]), 0.95))} at 95%;` +
    (result.sphere === null ? " no sphere;" : ` with the sphere ${ms(result.sphere)} at 95% of ${spheres.length}, ${result.spheres.toFixed(1)} a second;`) +
    ` ${percent(result.late)} later than 25 ms, ${ms(part(between, 0.5))} apart`;
  return [result, text] as [typeof result, string];
}

// Both themes: the slower one has to pass, and so has the other.
for (const theme of ["dark", "light"]) {
  test.describe("at 1440 x 900", () => {
    test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

    test(`a frame takes under 10 ms, ${theme}`, async ({ page }) => {
      await page.addInitScript(watch);
      await page.goto("about:blank");
      const { bounds, screen } = await fit(page);
      // What lies outside the screen is not drawn, and the glass of the time controls is at the bottom.
      expect(bounds.left! + bounds.width!, "the window is on the screen").toBeLessThanOrEqual(screen.left + screen.availWidth);
      expect(bounds.top! + bounds.height!, "the window is on the screen").toBeLessThanOrEqual(screen.top + screen.availHeight);
      const result = await undisturbed(page, `1440 x 900, ${theme}`, async () => {
        await heaviest(page, theme);
        return summary(await record(page));
      });
      expect(result.drawing).toBeLessThan(10);
      expect(result.sphere!).toBeLessThan(10);
      expect(result.spheres).toBeGreaterThanOrEqual(5);
      expect(result.late).toBeLessThanOrEqual(0.05);
    });
  });

  test.describe("at 390 x 844", () => {
    test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });

    test(`a frame takes under 33 ms on a slow phone, ${theme}`, async ({ page }) => {
      await page.addInitScript(watch);
      await page.goto("about:blank");
      await fit(page);
      const tools = await page.context().newCDPSession(page);
      const result = await undisturbed(page, `390 x 844, 4 times slower, ${theme}`, async () => {
        await heaviest(page, theme);
        await tools.send("Emulation.setCPUThrottlingRate", { rate: 4 });
        const frames = await record(page);
        await tools.send("Emulation.setCPUThrottlingRate", { rate: 1 });
        return summary(frames);
      });
      expect(result.sphere).toBeNull();
      expect(result.drawing).toBeLessThan(33);
    });
  });
}

/** Asks for 72 h and waits for the answer. Gives how long it took and the frames in that time. */
async function searching(page: Page) {
  await type(page, typed(PLACES.longyearbyen));
  await expect(page.locator(".list[aria-busy=false]")).toBeVisible({ timeout: 60_000 });
  await page.waitForTimeout(1500);
  return page.evaluate(async () => {
    const button = [...document.querySelectorAll("button")].find((b) => b.textContent!.replace(/\s/g, " ") === "72 h")!;
    window.drawn = [];
    window.long = [];
    const start = performance.now();
    button.click();
    // Looked up each time: an answer for another period gets a list of its own.
    const busy = () => document.querySelectorAll(".list[aria-busy=false] button").length < 500;
    await new Promise<void>((done) => {
      const look = () => (busy() ? void setTimeout(look, 5) : done());
      setTimeout(look, 20);
    });
    const took = performance.now() - start;
    await new Promise((done) => setTimeout(done, 300));
    return { took, frames: window.drawn, long: window.long };
  });
}

test.describe("while 72 h are searched", () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });

  test("no task takes over 100 ms", async ({ page }) => {
    await page.addInitScript(watch);
    const longest = await undisturbed(page, "a 72 h search", async () => {
      await load(page, "dark");
      const { took, frames, long } = await searching(page);
      const worst = Math.max(0, ...long);
      const text = `${took.toFixed(0)} ms; longest task ${worst.toFixed(0)} ms (0: none over 50); frames at most ${ms(Math.max(...gaps(frames)))} apart`;
      return [worst, text];
    });
    expect(longest).toBeLessThanOrEqual(100);
  });
});

// PR11 is a prediction and no gate: this prints what came of it.
test.describe("on a slow phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 });

  test("a 72 h search, for the record", async ({ page }) => {
    await page.addInitScript(watch);
    const tools = await page.context().newCDPSession(page);
    await undisturbed(page, "a 72 h search on a phone whose page is 4 times slower", async () => {
      await load(page, "dark");
      await tools.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      // That slows the page and not its worker, which searches: add 3 times what gate B12 prints for it.
      const { took, frames } = await searching(page);
      await tools.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      const between = gaps(frames);
      return [null, `${took.toFixed(0)} ms, frames at most ${ms(Math.max(...between))} apart, ${ms(part(between, 0.5))} in the middle`];
    });
  });
});
