// What both browser gates share: a fixed clock, a stub in place of CelesTrak, and a guard that
// fails the test if the page asks any other host for anything.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { test as base, type Page } from "@playwright/test";

import type { FleetResult } from "../src/engine";

export { expect } from "@playwright/test";

const repo = resolve(import.meta.dirname, "../..");
const LIST = "fixtures/iceye-2026-12-30.json";
export const elements = readFileSync(resolve(repo, LIST), "utf8");

/** The start of gate A1's period. */
export const START = "2026-12-30T16:00:00Z";
export const START_MS = Date.parse(START);
export const HOUR_MS = 3_600_000;

export const PLACES = {
  quito: [-0.2, -78.5],
  capeTown: [-33.9, 18.4],
  helsinki: [60.17, 24.94],
  longyearbyen: [78.2, 15.6],
  suva: [-18.1, 178.4],
  southPole: [-90, 0],
} as const;

type Answer = { status: number; body: string } | "dropped";

export interface CelesTrak {
  requests: number;
  answer: Answer;
}

export const test = base.extend<{ celestrak: CelesTrak; foreign: string[]; running: boolean }>({
  // Playwright's stand-in clock also replaces `performance`, and then no duration is recorded. A
  // test that measures one sets this: the page's clock then runs, from the same start.
  running: [false, { option: true }],
  celestrak: async ({}, use) => use({ requests: 0, answer: { status: 200, body: elements } }),
  foreign: async ({}, use) => use([]),
  page: async ({ page, baseURL, celestrak, foreign, running }, use) => {
    await page.context().route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin === new URL(baseURL!).origin) return route.continue();
      if (url.protocol === "blob:" || url.protocol === "data:") return route.continue();
      if (url.hostname !== "celestrak.org") {
        foreign.push(url.href);
        return route.abort();
      }
      celestrak.requests++;
      if (celestrak.answer === "dropped") return route.abort("connectionreset");
      return route.fulfill({
        ...celestrak.answer,
        contentType: "application/json",
        headers: { "access-control-allow-origin": "*" },
      });
    });
    if (running) {
      const tools = await page.context().newCDPSession(page);
      await tools.send("Page.enable");
      await tools.send("Page.addScriptToEvaluateOnNewDocument", {
        source: `{ const real = Date.now.bind(Date), ahead = ${START_MS} - real();
          Date.now = () => real() + ahead; }`,
      });
    } else {
      await page.clock.setFixedTime(START_MS);
    }
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(String(e)));
    await use(page);
    base.expect(foreign, "requests to other hosts").toEqual([]);
    base.expect(problems, "errors on the page").toEqual([]);
  },
});

export async function askFor(page: Page, [latitude, longitude]: readonly [number, number]) {
  await page.getByLabel("Latitude").fill(String(latitude));
  await page.getByLabel("Longitude").fill(String(longitude));
  await page.getByRole("button", { name: "Find opportunities" }).click();
}

/** The native engine's answers to the same questions. */
export function native(places: readonly (readonly [number, number])[]): FleetResult[] {
  const args = ["run", "-q", "--offline", "--example", "results", "--", LIST, START, "72"];
  const text = execFileSync("cargo", [...args, ...places.map((p) => p.join(","))], {
    cwd: repo,
    maxBuffer: 1 << 28,
    encoding: "utf8",
  });
  return JSON.parse(text);
}
