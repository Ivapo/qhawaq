// Gate B7: how much there is to read. A word is anything between two spaces with a letter or a digit in
// it. What stands on the map, the strip and the sphere is not counted.

import type { Page } from "@playwright/test";

import { chancesOf } from "./answers";
import { answered, choose, expect, HOUR_MS, native, open, PLACES, ready, test, type, typed } from "./setup";

test.use({ stepped: true });

const LATE_MS = Date.parse("2027-01-05T21:36:00Z");

/** The text in sight inside some parts, without others. Two elements are apart as if by a space. */
const textOf = (page: Page, within: string, without = "nothing") =>
  page.evaluate(
    ([within, without]) => {
      const texts: string[] = [];
      for (const root of document.querySelectorAll(within)) {
        const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let last: Node | null = null;
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          const parent = node.parentElement!;
          if (!parent.checkVisibility({ visibilityProperty: true }) || parent.closest(without)) continue;
          texts.push(last?.parentNode === parent ? "" : " ", node.textContent!);
          last = node;
        }
        for (const field of root.querySelectorAll("input")) texts.push(" ", field.value || field.placeholder);
      }
      return texts.join("");
    },
    [within, without] as const,
  );

const words = (text: string) => text.split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length;

const MAP = ".map-name, .strip, .sphere";

/** Every run of text in sight, but for Phase 1's working. */
async function sentences(page: Page): Promise<string[]> {
  const runs = await page.evaluate((map) => {
    const hidden = [...document.querySelectorAll<HTMLElement>(`${map}, .working`)];
    for (const h of hidden) h.style.display = "none";
    const text = [...document.querySelectorAll<HTMLElement>("main, footer")].map((e) => e.innerText).join("\n");
    for (const h of hidden) h.style.display = "";
    return text.split(/[\n\t]+/);
  }, MAP);
  return runs
    .filter((run) => /\.\s*$/.test(run) || words(run) > 9)
    .filter((run) => !/^Orbits [\d.]+\s(h|days) old\. Details and what is not known$/.test(run));
}

type Counts = Record<string, number>;

class Count {
  readonly most: Counts = {};
  constructor(private readonly page: Page) {}

  private keep(what: string, count: number) {
    this.most[what] = Math.max(this.most[what] ?? 0, count);
  }

  async calm(state: string) {
    expect(await sentences(this.page), state).toEqual([]);
  }

  async start() {
    this.keep("before", words(await textOf(this.page, "main, footer", `${MAP}, .examples`)));
    for (const text of await this.page.locator(".examples button").allTextContents()) this.keep("row", words(text));
    await expect(this.page.getByRole("heading")).toHaveCount(0);
    await this.calm("before a place");
  }

  async answer() {
    this.keep("answer", words(await textOf(this.page, "main, footer", `${MAP}, .list, .none, .panel`)));
    const parts = await this.page.evaluate(() => {
      const spoken = (e: Element) => [...e.querySelectorAll("span")].map((s) => s.textContent).join(" ");
      return {
        rows: [...document.querySelectorAll(".chance")].map(spoken),
        lines: [...document.querySelectorAll(".turn, .date, .none")].map((e) => e.textContent!),
      };
    });
    for (const text of parts.rows) this.keep("row", words(text));
    for (const text of parts.lines) this.keep("line", words(text));
    await this.calm("an answer");
  }

  async panel(what: string) {
    await this.page.clock.runFor(32);
    this.keep(what, words(await textOf(this.page, ".panel")));
    for (const text of await this.values()) this.keep("value", words(text));
    await this.calm(what);
  }

  private async values() {
    return this.page.locator(".panel .fact > dd:not(.opened), .panel .opened li > span").allTextContents();
  }
}

const line = (page: Page) => page.getByRole("button", { name: /Details and what is not known$/ });
const close = (page: Page) => page.getByRole("button", { name: "Close" });
const openLists = async (page: Page) => {
  for (const more of await page.locator(".panel .fact > dd > .opens").all()) await more.click();
};

async function walk(page: Page, count: Count, texts: string[], row: number) {
  for (const text of texts) {
    if (text === "South Pole") {
      await page.getByRole("button", { name: /South Pole/ }).click();
      await answered(page);
    } else await choose(page, text);
    await page.mouse.move(800, 420);
    await page.clock.runFor(32);
    await count.answer();
    await line(page).click();
    await count.panel("details");
    await openLists(page);
    await count.calm("details, opened");
    await close(page).click();
    const rows = page.getByRole("group", { name: "Chances" }).getByRole("button");
    if (await rows.count()) {
      await rows.nth(row).click();
      await page.clock.runFor(32);
      await count.answer();
      await line(page).click();
      await count.panel("details");
      await close(page).click();
    }
    await type(page, "x63");
    await count.panel("satellite");
    await close(page).click();
    await page.getByRole("button", { name: "Back to the examples" }).click();
    await page.clock.runFor(32);
  }
}

const LIMITS = {
  usual: { before: 25, answer: 43, row: 9, line: 5, details: 86, satellite: 30, name: 80, value: 9 },
  longest: { before: 25, answer: 52, row: 9, line: 5, details: 110, satellite: 30, name: 80, value: 9 },
};

function judge(name: keyof typeof LIMITS, { most }: Count) {
  console.log(`${name}: ${Object.entries(LIMITS[name]).map(([k, limit]) => `${k} ${most[k]} of ${limit}`).join(", ")}`);
  for (const [what, limit] of Object.entries(LIMITS[name])) expect(most[what], what).toBeLessThanOrEqual(limit);
}

test("the usual state", async ({ page }) => {
  await open(page);
  const count = new Count(page);
  await page.mouse.move(800, 420);
  await page.clock.runFor(32);
  await expect(page.getByText("not in 24 h")).toBeVisible();
  await count.start();
  await page.getByRole("button", { name: "Qhawaq: sources and checks" }).click();
  await count.panel("name");
  await close(page).click();
  const names = ["Quito", "Cape Town", "Helsinki", "Longyearbyen", "Suva", "South Pole"];
  await walk(page, count, names, 1);
  await walk(page, count, Object.values(PLACES).map(typed), 1);
  judge("usual", count);
});

test.describe("in UTC", () => {
  test.use({ timezoneId: "UTC" });

  test("the longest state", async ({ page, celestrak }) => {
    const place = [27.7, 85.3] as const;
    const chances = chancesOf(native([place], 24, new Date(LATE_MS).toISOString())[0]);
    const rough = chances.flatMap((c, i) => (c.o.less_sure ? [i] : []));
    const after = rough.map((i) => ((chances[i].start - LATE_MS / 1000) / 3600).toFixed(2));
    console.log(`"~" on ${rough.length} of ${chances.length} chances, ${after} h after the start`);

    await open(page, LATE_MS - 7 * HOUR_MS);
    celestrak.answer = { status: 403, body: "Forbidden" };
    await page.clock.fastForward(7 * HOUR_MS - 60_000);
    await page.clock.resume();
    await page.reload();
    await ready(page, LATE_MS);
    const count = new Count(page);
    await page.mouse.move(800, 420);
    await page.clock.runFor(32);
    await count.start();
    await page.getByRole("button", { name: "Qhawaq: sources and checks" }).click();
    await count.panel("name");
    await expect(page.locator(".panel")).toContainText("error 403, next ");
    await close(page).click();
    expect(rough).toHaveLength(1);
    await walk(page, count, ["27.70 N 85.30 E"], rough[0]);
    judge("longest", count);
    expect(celestrak.requests).toBe(2);
  });
});

