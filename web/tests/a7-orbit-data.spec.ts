// Gate A7: CelesTrak is asked at most once in 6 hours, whatever it answers, and the page always
// says where its orbits come from.

import { askFor, expect, HOUR_MS, PLACES, START_MS, test } from "./setup";

test("two loads within 6 hours make one request, and a later one makes one more", async ({
  page,
  celestrak,
}) => {
  const source = page.getByTestId("source");
  await page.goto("");
  await expect(source).toContainText("just fetched from CelesTrak (30 Dec 16:00:00 UTC");
  expect(celestrak.requests).toBe(1);

  await page.clock.setFixedTime(START_MS + 5.9 * HOUR_MS);
  await page.reload();
  await expect(source).toContainText("stored in this browser (30 Dec 16:00:00 UTC, 6 h ago)");
  expect(celestrak.requests).toBe(1);

  await page.clock.setFixedTime(START_MS + 6.1 * HOUR_MS);
  await page.reload();
  await expect(source).toContainText("just fetched from CelesTrak (30 Dec 22:06:00 UTC");
  expect(celestrak.requests).toBe(2);
});

for (const [name, answer, words] of [
  ["a 403", { status: 403, body: "Forbidden" }, "CelesTrak answered with an error (403)."],
  ["a dropped connection", "dropped", "CelesTrak could not be reached."],
  ["a 200 that is no list", { status: 200, body: "No GP data found" }, "was not a list of orbits."],
] as const) {
  test(`${name} is not asked again on reload, and the stored orbits are shown`, async ({
    page,
    celestrak,
  }) => {
    const source = page.getByTestId("source");
    await page.goto("");
    await expect(source).toContainText("just fetched");
    celestrak.answer = answer;
    await page.clock.setFixedTime(START_MS + 7 * HOUR_MS);
    for (let load = 0; load < 3; load++) {
      await page.reload();
      await expect(source).toContainText("stored in this browser (30 Dec 16:00:00 UTC, 7 h ago)");
      await expect(source).toContainText(`${words} Next try after 05:00:00 UTC.`);
      expect(celestrak.requests).toBe(2);
    }
    // The stored orbits still answer, and each result says how old its own are.
    await askFor(page, PLACES.helsinki);
    await page.getByTestId("opportunity").first().click();
    await expect(page.getByTestId("working")).toContainText(/Orbit data\s*[\d.]+ (h|days) old/);
  });
}

test("with nothing stored, the built-in snapshot is used and named", async ({ page, celestrak }) => {
  celestrak.answer = "dropped";
  await page.goto("");
  const source = page.getByTestId("source");
  await expect(source).toContainText("snapshot built into this page (30 Dec 15:36:39 UTC");
  await expect(source).toContainText("CelesTrak could not be reached.");
  await page.reload();
  await expect(source).toContainText("snapshot built into this page");
  expect(celestrak.requests).toBe(1);
});

test("a load that was broken off counts as one", async ({ page, celestrak }) => {
  await page.goto("models/orbit.html"); // The page's own origin, without the page.
  await page.evaluate((at) => {
    localStorage.setItem("qhawaq.attempt", JSON.stringify({ at, failure: "Interrupted." }));
  }, START_MS / 1000 - 60);
  await page.goto("");
  await expect(page.getByTestId("source")).toContainText("snapshot built into this page");
  expect(celestrak.requests).toBe(0);
});

test("with orbits over 7 days old, nothing is listed and the page says why", async ({
  page,
  celestrak,
}) => {
  celestrak.answer = "dropped";
  await page.clock.setFixedTime(START_MS + 8 * 24 * HOUR_MS);
  await page.goto("");
  await askFor(page, PLACES.helsinki);
  await expect(page.getByTestId("too-old")).toContainText("This orbit data is too old.");
  await expect(page.getByTestId("too-old")).toContainText("more than 7 days old");
  await expect(page.getByTestId("opportunity")).toHaveCount(0);
  await expect(page.getByTestId("claim")).toBeInViewport({ ratio: 1 });
});
