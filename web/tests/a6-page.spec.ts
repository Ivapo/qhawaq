// Gate A6: the built page in a real browser gives the native engine's answers.

import { askFor, expect, native, PLACES, START, test } from "./setup";

/** `14:07:31`, written here again so that a mistake in the page's own function shows. */
const clock = (utc: number) => new Date(Math.round(utc) * 1000).toISOString().slice(11, 19);

const NAMES = ["quito", "helsinki", "longyearbyen", "southPole"] as const;

test("a typed target gives the same satellites, times and angles as the native engine", async ({
  page,
}) => {
  const answers = native(NAMES.map((n) => PLACES[n]));
  await page.goto("");
  for (const [i, name] of NAMES.entries()) {
    await askFor(page, PLACES[name]);
    const expected = answers[i].satellites.flatMap((s) =>
      s.outcome.kind === "opportunities" ? [{ s, next: s.outcome.list[0] }] : [],
    );
    expected.sort((a, b) => a.next.start.time - b.next.start.time);
    const rows = page.getByTestId("opportunity");
    await expect(rows).toHaveCount(expected.length);
    const shown = (await rows.allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
    for (const [j, { s, next }] of expected.entries()) {
      for (const part of [
        s.satellite.name,
        `${clock(next.start.time)} – ${clock(next.end.time)}`,
        next.shown.side,
        `${next.shown.incidence_deg.toFixed(1)}°`,
        next.in_quality_range ? /(?<!outside )quality range/ : "outside quality range",
      ]) {
        if (typeof part === "string") expect(shown[j]).toContain(part);
        else expect(shown[j]).toMatch(part);
      }
    }

    // The list has its headings, on a phone too. At the South Pole there is no list.
    const heads = page.getByTestId("heads");
    await expect(heads).toHaveCount(expected.length > 0 ? 1 : 0);
    if (expected.length > 0) {
      const words = ["Satellite", "Time (UTC)", "Look", "Incidence"];
      const wide = page.viewportSize()!;
      for (const size of [{ width: 390, height: 844 }, wide]) {
        await page.setViewportSize(size);
        for (const word of words) await expect(heads.getByText(word, { exact: true })).toBeVisible();
      }
    }

    // Every one of them says how good its times are, with the engine's figure.
    const timings = await page.getByTestId("timing").allInnerTexts();
    expect(timings).toHaveLength(expected.length);
    for (const [j, { next }] of expected.entries()) {
      const { timing: t } = next;
      expect(timings[j]).toBe(
        t.kind === "measured"
          ? `Times good to about ${t.spread.error.value.toFixed(t.spread.error.value < 10 ? 1 : 0)} s, 95%`
          : "Error of the times: not measured, larger",
      );
    }

    // And one reason for each of the others, with its number.
    const none = answers[i].satellites.flatMap((s) =>
      s.outcome.kind === "none" ? [{ s, reason: s.outcome.reason }] : [],
    );
    const reasons = page.getByTestId("rejection");
    await expect(page.getByTestId("search-length")).toContainText("assumed");
    await expect(reasons).toHaveCount(none.length);
    const texts = (await reasons.allInnerTexts()).map((t) => t.replace(/\s+/g, " "));
    for (const [j, { s, reason }] of none.entries()) {
      expect(texts[j]).toContain(s.satellite.name);
      const number =
        reason.kind === "never_rises"
          ? reason.elevation.measured
          : reason.kind === "too_far_to_the_side"
            ? reason.incidence.measured
            : reason.kind === "squint_beyond_limit"
              ? reason.squint!.check.measured
              : null;
      expect(number).not.toBeNull();
      expect(texts[j]).toContain(`${number!.toFixed(1)}°`);
    }
    console.log(`${name}: ${expected.length} opportunities and ${none.length} reasons agree`);
  }
});

test("a click on the globe sets a target", async ({ page }) => {
  await page.goto("");
  const canvas = page.locator(".globe canvas");
  const box = (await canvas.boundingBox())!;
  // The camera starts straight above 25 N, 10 E, so that is what the middle of the globe is.
  await expect(async () => {
    await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
    await expect(page.getByTestId("target")).toBeVisible({ timeout: 1000 });
  }).toPass();
  const latitude = Number(await page.getByLabel("Latitude").inputValue());
  const longitude = Number(await page.getByLabel("Longitude").inputValue());
  expect(Math.abs(latitude - 25)).toBeLessThan(0.3);
  expect(Math.abs(longitude - 10)).toBeLessThan(0.3);
  expect(await page.getByTestId("opportunity").count()).toBeGreaterThan(20);
  // The sky is no target.
  await canvas.click({ position: { x: box.width - 5, y: 5 } });
  expect(Number(await page.getByLabel("Latitude").inputValue())).toBe(latitude);
});

test("a click on a row moves the clock to it, and back", async ({ page }) => {
  const [answer] = native([PLACES.helsinki]);
  await page.goto("");
  await askFor(page, PLACES.helsinki);
  await expect(page.getByTestId("clock")).toHaveText("30 Dec 16:00:00 UTC");
  const row = page.getByTestId("opportunity").nth(2);
  const name = (await row.locator(".name").innerText()).trim();
  const { outcome } = answer.satellites.find((s) => s.satellite.name === name)!;
  if (outcome.kind !== "opportunities") throw new Error("not an opportunity");
  await row.click();
  await expect(page.getByTestId("clock")).toContainText(clock(outcome.list[0].shown.time));
  await expect(page.getByTestId("working")).toContainText(`How ${name} was worked out`);
  await expect(page.getByTestId("working")).toContainText("The split at 500 km: assumed");
  await page.getByRole("button", { name: "Back to now" }).click();
  await expect(page.getByTestId("clock")).toHaveText("30 Dec 16:00:00 UTC");
  await expect(page.getByTestId("working")).toHaveCount(0);
});

test("the limit of the claim and the credits are in sight in every state", async ({ page }) => {
  const inSight = async () => {
    const claim = page.getByTestId("claim");
    await expect(claim).toBeInViewport({ ratio: 1 });
    await expect(claim).toHaveText(
      "Geometry from public orbits. Not known: whether a satellite is working, busy or for sale.",
    );
    const credit = page.getByTestId("credit");
    await expect(credit).toBeInViewport({ ratio: 1 });
    await expect(credit).toContainText(
      "Made with Natural Earth. Orbits: USSPACECOM, from Space-Track.org, via CelesTrak.",
    );
  };
  await page.goto("");
  await inSight(); // No target.
  await askFor(page, PLACES.longyearbyen);
  await expect(page.getByTestId("opportunity").first()).toBeVisible();
  await inSight(); // Results.
  await page.getByTestId("rejection").last().scrollIntoViewIfNeeded();
  await inSight(); // Results, scrolled to the end.
  await askFor(page, PLACES.southPole);
  await expect(page.getByTestId("none")).toBeVisible();
  await inSight(); // No result.
  await page.setViewportSize({ width: 420, height: 800 });
  await inSight(); // A narrow window.
});

test("every value in a working leads to a section of a model page", async ({ page, request }) => {
  await page.goto("");
  const addresses = new Set<string>();
  for (const [place, id] of [
    ["helsinki", "opportunity"],
    ["helsinki", "rejection"],
    ["longyearbyen", "rejection"],
    ["southPole", "rejection"],
  ] as const) {
    await askFor(page, PLACES[place]);
    const row = page.getByTestId(id).first();
    await row.click();
    const lines = page.locator(".working .line");
    await expect(lines.first()).toBeVisible();
    const links = page.locator(".working .line dt a");
    expect(await links.count()).toBe(await lines.count());
    for (const link of await links.all()) {
      addresses.add(new URL((await link.getAttribute("href"))!, page.url()).href);
    }
  }
  expect(addresses.size).toBeGreaterThan(10);
  for (const address of addresses) {
    const { hash } = new URL(address);
    const answer = await request.get(address);
    expect(answer.ok(), address).toBe(true);
    expect(await answer.text(), address).toContain(`id="${hash.slice(1)}"`);
  }
});

test.describe("with a running clock", () => {
  test.use({ running: true });

  test("PR4: a search of the whole fleet takes under a second", async ({ page }) => {
    await page.goto("");
    for (const place of Object.values(PLACES)) {
      await askFor(page, place);
      await expect(page.getByTestId("target")).toBeVisible();
    }
    // The last place, the South Pole, has a reason for each satellite: the searches were real.
    await expect(page.getByTestId("rejection")).toHaveCount(64);
    const times = await page.evaluate(() =>
      performance.getEntriesByName("search").map((e) => Math.round(e.duration)),
    );
    console.log(`72 h, whole fleet, from ${START}, one place at a time: ${times.join(", ")} ms`);
    expect(times).toHaveLength(6);
    expect(Math.max(...times)).toBeLessThan(1000);
  });
});
