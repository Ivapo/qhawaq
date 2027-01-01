// Gate A7: CelesTrak is asked at most once in 6 hours, whatever it answers, and the page says where its
// orbits come from, behind its name.

import type { Page } from "@playwright/test";

import { plain } from "./answers";
import { choose, expect, HOUR_MS, line, open, PLACES, ready, START_MS, test, typed, way } from "./setup";

test.use({ stepped: true });

/** The facts about the source of the orbits. */
async function source(page: Page): Promise<Record<string, string>> {
  await page.getByRole("button", { name: "Qhawaq: sources and checks" }).click();
  const facts = await page
    .locator(".panel .fact")
    .evaluateAll((all) => all.map((f) => [f.querySelector("dt")!.textContent!, f.querySelector("dd")!.textContent!]));
  await page.getByRole("button", { name: "Close" }).click();
  return Object.fromEntries(facts.slice(4).map(([name, value]) => [name, plain(value)]));
}

/** Loads the page again at a later moment, and stops its clock there. */
async function again(page: Page, at: number) {
  await page.clock.install({ time: at - 60_000 });
  await page.reload();
  await ready(page, at);
}

test("two loads within 6 hours make one request, and a later one makes one more", async ({
  page,
  celestrak,
}) => {
  // Madrid is an hour ahead, and a page loads in the minute before.
  await open(page);
  expect(await source(page)).toMatchObject({ Fetched: "30 Dec 16:59, from CelesTrak" });
  expect(celestrak.requests).toBe(1);

  await again(page, START_MS + 5.9 * HOUR_MS);
  const later = await source(page);
  expect(later.Fetched).toBe("30 Dec 16:59, stored here");
  expect(later["Last try"]).toBeUndefined();
  expect(celestrak.requests).toBe(1);

  await again(page, START_MS + 6.1 * HOUR_MS);
  expect(await source(page)).toMatchObject({ Fetched: "30 Dec 23:05, from CelesTrak" });
  expect(celestrak.requests).toBe(2);
});

for (const [name, answer, words] of [
  ["a 403", { status: 403, body: "Forbidden" }, "error 403"],
  ["a dropped connection", "dropped", "not reached"],
  ["a 200 that is no list", { status: 200, body: "No GP data found" }, "no list"],
] as const) {
  test(`${name} is not asked again on reload, and the stored orbits are shown`, async ({
    page,
    celestrak,
  }) => {
    await open(page);
    expect((await source(page)).Fetched).toContain("from CelesTrak");
    celestrak.answer = answer;
    for (let load = 0; load < 3; load++) {
      await again(page, START_MS + 7 * HOUR_MS);
      expect(await source(page)).toMatchObject({
        Fetched: "30 Dec 16:59, stored here",
        "Last try": `${words}, next 05:59`,
      });
      expect(celestrak.requests).toBe(2);
    }
    // The stored orbits still answer, "Details" says how old they are, and the page behind it how old the satellite's own.
    await choose(page, typed(PLACES.helsinki));
    await page.getByRole("group", { name: "Chances" }).getByRole("button").first().click();
    await page.clock.runFor(32);
    await line(page).click();
    await expect(page.getByRole("region", { name: "Details" }).getByText(/^\d+\sh old$/)).toBeVisible();
    await way(page, "how").click();
    const own = page.getByRole("region", { name: "How it is worked out" }).locator(".fact", { hasText: "Orbit data" });
    await expect(own).toHaveText(/^Orbit data\d+ h old$/);
  });
}

test("with nothing stored, the built-in snapshot is used and named", async ({ page, celestrak }) => {
  celestrak.answer = "dropped";
  await open(page);
  for (let load = 0; load < 2; load++) {
    const shown = await source(page);
    expect(shown.Fetched).toBe("30 Dec 16:36, built in");
    expect(shown["Last try"]).toBe("not reached, next 22:59");
    await again(page, START_MS + HOUR_MS);
  }
  expect(celestrak.requests).toBe(1);
});

test("a load that was broken off counts as one", async ({ page, celestrak }) => {
  await page.goto("models/orbit.html"); // The page's own origin, without the page.
  await page.evaluate((at) => {
    localStorage.setItem("qhawaq.attempt", JSON.stringify({ at, failure: "broken off" }));
  }, START_MS / 1000 - 120);
  await open(page);
  expect(await source(page)).toMatchObject({
    Fetched: "30 Dec 16:36, built in",
    "Last try": "broken off, next 22:58",
  });
  expect(celestrak.requests).toBe(0);
});

test("with orbits over 7 days old, nothing is listed and the page says why", async ({
  page,
  celestrak,
}) => {
  celestrak.answer = "dropped";
  await open(page, START_MS + 8 * 24 * HOUR_MS);
  await choose(page, typed(PLACES.helsinki));
  await expect(page.locator(".none")).toHaveText(/^Orbits too old: 8\.\d\sdays, limit 7$/);
  await expect(page.locator(".chance")).toHaveCount(0);
  await expect(line(page)).toHaveText(/^Orbits 8\.\d\sdays old\. Details$/);
  await expect(line(page)).toBeInViewport({ ratio: 1 });
  await line(page).click();
  await expect(page.getByRole("region", { name: "Details" }).getByText(/^8\.\d\sdays old, limit 7$/)).toBeVisible();
});
