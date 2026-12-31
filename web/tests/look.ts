// How a test sees a canvas: a picture of the window, as the browser shows it, decoded in an empty page
// of the same browser. Where to look is worked out here, with a projection of the test's own.

import type { Page } from "@playwright/test";

export type Rgb = [number, number, number];
export type Point = [x: number, y: number];

/** `#rrggbb`. */
export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16)) as Rgb;

/** A colour laid over another. */
export const over = (top: Rgb, alpha: number, ground: Rgb): Rgb =>
  top.map((c, i) => c * alpha + ground[i] * (1 - alpha)) as Rgb;

/** The gates' measure of "the same colour": 12 of 255 in each channel. */
export const same = (a: Rgb, b: Rgb, within = 12) => a.every((c, i) => Math.abs(c - b[i]) <= within);

export function luminance(colour: Rgb): number {
  const [r, g, b] = colour.map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: Rgb, b: Rgb): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const eyes = new WeakMap<Page, Page>();
let count = 0;
/** So many pictures are kept to look at. A test never needs more than its last two. */
const KEPT = 3;

/** Squares of pixels from one picture. */
export interface Square {
  /** Pixels of the screen, row by row. */
  pixels: Rgb[];
  side: number;
}

export class Picture {
  constructor(
    private readonly eye: Page,
    private readonly key: number,
    readonly ratio: number,
  ) {}

  /** For each point, the pixels at most `reach` away to each side. All in pixels of the page. */
  async around(points: Point[], reach: number): Promise<Square[]> {
    const half = Math.round(reach * this.ratio);
    const side = 2 * half + 1;
    const flat = await this.eye.evaluate(
      ([points, half, ratio, key]) => {
        const { pictures } = globalThis as unknown as { pictures: Map<number, ImageData> };
        const { width, height, data } = pictures.get(key)!;
        return points.map(([x, y]) => {
          const [cx, cy] = [Math.round(x * ratio - 0.5), Math.round(y * ratio - 0.5)];
          const found: number[] = [];
          for (let j = -half; j <= half; j++) {
            for (let i = -half; i <= half; i++) {
              const px = Math.min(width - 1, Math.max(0, cx + i));
              const py = Math.min(height - 1, Math.max(0, cy + j));
              const at = 4 * (py * width + px);
              found.push(data[at], data[at + 1], data[at + 2]);
            }
          }
          return found;
        });
      },
      [points, half, this.ratio, this.key] as const,
    );
    return flat.map((numbers) => ({
      side,
      pixels: Array.from({ length: numbers.length / 3 }, (_, i) => numbers.slice(3 * i, 3 * i + 3) as Rgb),
    }));
  }

  async at(points: Point[]): Promise<Rgb[]> {
    return (await this.around(points, 0)).map((s) => s.pixels[0]);
  }

  /** Whether a colour stands within `reach` of each point. */
  async has(points: Point[], colour: Rgb, reach: number): Promise<boolean[]> {
    return (await this.around(points, reach)).map((s) => s.pixels.some((p) => same(p, colour)));
  }

  /** One row of the picture, from the left edge of a box to its right. */
  async row(x: number, y: number, width: number): Promise<Rgb[]> {
    const count = Math.round(width * this.ratio);
    const points = Array.from({ length: count }, (_, i): Point => [x + (i + 0.5) / this.ratio, y]);
    return this.at(points);
  }
}

/** Takes a picture of the window and opens it in the empty page. */
export async function look(page: Page): Promise<Picture> {
  const bytes = await page.screenshot({ animations: "allow", caret: "initial" });
  return show(page, bytes.toString("base64"));
}

export async function show(page: Page, base64: string, type = "png"): Promise<Picture> {
  let eye = eyes.get(page);
  if (!eye) {
    // Its own context, so that it has the browser's real clock.
    eye = await (await page.context().browser()!.newContext()).newPage();
    eyes.set(page, eye);
    page.once("close", () => eye!.context().close());
  }
  const key = ++count;
  const width = await eye.evaluate(
    async ([base64, type, key, kept]) => {
      const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: `image/${type}` }));
      const g = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
      g.drawImage(image, 0, 0);
      const all = globalThis as unknown as { pictures?: Map<number, ImageData> };
      all.pictures ??= new Map();
      all.pictures.set(key, g.getImageData(0, 0, image.width, image.height));
      for (const old of all.pictures.keys()) if (all.pictures.size > kept) all.pictures.delete(old);
      return image.width;
    },
    [base64, type, key, KEPT] as const,
  );
  return new Picture(eye, key, width / page.viewportSize()!.width);
}

/** The middle value of a square, by brightness. */
export function middle({ pixels }: Square): number {
  const all = pixels.map(luminance).sort((a, b) => a - b);
  return all[Math.floor(all.length / 2)];
}

// ---- The projection, written here again ----

const DEG = Math.PI / 180;
/** Miller: 1.25 ln tan(45 deg + 0.4 x latitude), in degrees. */
export const up = (latitude: number) =>
  (1.25 * Math.log(Math.tan(45 * DEG + 0.4 * latitude * DEG))) / DEG;
export const latitudeAt = (height: number) => (Math.atan(Math.exp((height * DEG) / 1.25)) / DEG - 45) / 0.4;

export interface View {
  /** The map's box in the window. */
  w: number;
  h: number;
  lon: number;
  y: number;
  /** Pixels to a degree of longitude. */
  k: number;
}

export const turn = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;

export const place = (v: View, latitude: number, longitude: number): Point => [
  v.w / 2 + turn(longitude - v.lon) * v.k,
  v.h / 2 - (up(latitude) - v.y) * v.k,
];

export const under = (v: View, [x, y]: Point): [latitude: number, longitude: number] => [
  latitudeAt(v.y - (y - v.h / 2) / v.k),
  turn(v.lon + (x - v.w / 2) / v.k),
];

/** The view of a first visit, from "How the map moves". */
export async function firstView(page: Page): Promise<View> {
  const { width: w, height: h } = (await page.locator("canvas.map").boundingBox())!;
  const k = Math.max(w / 360, h / (2 * up(90)));
  const most = Math.max(0, up(90) - h / 2 / k);
  return { w, h, lon: 12, y: Math.min(most, Math.max(-most, up(14))), k };
}

/** The boxes that float over the map. What lies under them cannot be seen. */
export async function boxes(page: Page) {
  const found = await page.locator("main .glass:visible").all();
  return Promise.all(found.map(async (l) => (await l.boundingBox())!));
}

export const clear = (all: Awaited<ReturnType<typeof boxes>>, [x, y]: Point, margin: number) =>
  all.every((b) => x < b.x - margin || x > b.x + b.width + margin || y < b.y - margin || y > b.y + b.height + margin);

/** Drags the map until a point of the globe is within a pixel of a place in the window. In whole pixels,
 * because the browser cuts off the rest. */
export async function dragTo(page: Page, view: View, latitude: number, longitude: number, to: Point): Promise<View> {
  const from = place(view, latitude, longitude);
  const start = [Math.round(view.w / 2), Math.round(view.h / 2)];
  const whole = [Math.round(to[0] - from[0]), Math.round(to[1] - from[1])];
  const most = [Math.floor(0.45 * view.w), Math.floor(0.35 * view.h)];
  const left = [...whole];
  while (left[0] || left[1]) {
    const step = left.map((d, i) => Math.max(-most[i], Math.min(most[i], d)));
    // Under 5 pixels it would be a click.
    if (Math.hypot(...step) < 5) break;
    await page.mouse.move(start[0], start[1]);
    await page.mouse.down();
    await page.mouse.move(start[0] + step[0], start[1] + step[1]);
    await page.mouse.up();
    left[0] -= step[0];
    left[1] -= step[1];
  }
  const [dx, dy] = [whole[0] - left[0], whole[1] - left[1]];
  return { ...view, lon: turn(view.lon - dx / view.k), y: view.y + dy / view.k };
}
