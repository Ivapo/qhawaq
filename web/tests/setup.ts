// What the browser gates share: a fixed clock, a stub in place of CelesTrak, and a guard that
// fails the test if the page asks any other host for anything.

import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { test as base, expect, type Page } from "@playwright/test";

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

/** Longer than the page takes to load. Until then its clock runs. */
const LOADING_MS = 60_000;

/** Opens the page and stops its clock. A place chosen now is searched from exactly this moment. */
export async function open(page: Page, at = START_MS) {
  await page.clock.install({ time: at - LOADING_MS });
  await page.goto("");
  await ready(page, at);
}

/** After a load: waits until the page is there, and stops its clock at a moment. */
export async function ready(page: Page, at: number) {
  await page.locator("footer").waitFor();
  await page.clock.pauseAt(at - 48);
  await page.clock.runFor(48);
}

/** Types into the search field and takes the first thing that it offers. */
export async function type(page: Page, text: string) {
  await page.getByLabel("Find a place or a satellite").fill(text);
  await page.getByRole("option").first().waitFor();
  await page.keyboard.press("Enter");
}

export const typed = ([latitude, longitude]: readonly [number, number]) => `${latitude}, ${longitude}`;

/** Chooses a place and waits for its answer. */
export async function choose(page: Page, text: string) {
  await type(page, text);
  await answered(page);
}

export async function answered(page: Page) {
  await page.clock.runFor(32);
  await expect(page.locator(".list[aria-busy=false], .none")).toBeVisible();
  await page.clock.runFor(32);
}

type Answer = { status: number; body: string } | "dropped";

export interface CelesTrak {
  requests: number;
  answer: Answer;
}

export const test = base.extend<{
  celestrak: CelesTrak;
  foreign: string[];
  images: string[];
  running: boolean;
  stepped: boolean;
}>({
  // Playwright's stand-in clock also replaces `performance`, and then no duration is recorded. A
  // test that measures one sets this: the page's clock then runs, from the same start.
  running: [false, { option: true }],
  /** The test sets the page's clock itself, with `open`. */
  stepped: [false, { option: true }],
  celestrak: async ({}, use) => use({ requests: 0, answer: { status: 200, body: elements } }),
  foreign: async ({}, use) => use([]),
  /** Every image file that the page asked for: there should be none. */
  images: async ({}, use) => use([]),
  page: async ({ page, baseURL, celestrak, foreign, images, running, stepped }, use) => {
    page.on("request", (r) => {
      if (r.resourceType() === "image" && !r.url().startsWith("data:")) images.push(r.url());
    });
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
    } else if (!stepped) {
      await page.clock.setFixedTime(START_MS);
    }
    const problems: string[] = [];
    page.on("pageerror", (e) => problems.push(String(e)));
    await use(page);
    expect(foreign, "requests to other hosts").toEqual([]);
    expect(problems, "errors on the page").toEqual([]);
  },
});

function cargo(example: string, args: string[], input?: string) {
  const text = execFileSync("cargo", ["run", "-q", "--offline", "--example", example, "--", ...args], {
    cwd: repo,
    input,
    maxBuffer: 1 << 28,
    encoding: "utf8",
  });
  return JSON.parse(text);
}

/** The native engine's answers to the same questions. */
export function native(
  places: readonly (readonly [number, number])[],
  hours = 72,
  from = START,
  list = LIST,
): FleetResult[] {
  return cargo("results", [list, from, String(hours), ...places.map((p) => p.join(","))]);
}

/** The native engine's answers to calls of the live map: a name, then the arguments. */
export function calls(list: readonly (readonly [string, ...unknown[]])[], elements = LIST) {
  return cargo("live", [elements], JSON.stringify(list));
}

/** The line under the list. Over 24 h of age it begins with the age of the orbits. */
export const LINE = /^(Orbits .+ old\. )?Details$/;
export const line = (page: Page) => page.getByRole("button", { name: LINE });
/** The ways from "Details" to the two pages behind it, and back. */
export const way = (page: Page, to: "how" | "why") =>
  page.getByRole("button", { name: to === "how" ? "How it is worked out" : /^(Why not the other|Why none of the) \d+$/ });
export const back = (page: Page) => page.getByRole("button", { name: "Back to Details" });
