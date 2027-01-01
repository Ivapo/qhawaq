// The strip: the day and the night of the place, a mark for each chance, and the moment on the map.

import type { Answer, Chance } from "./chances";
import type { Utc } from "./engine";
import type { Theme } from "./theme";

/** In pixels of the page, from the top. */
export const STRIP = { height: 78, top: 17, ground: 42 };
const MARK = { good: 32, lower: 16, width: 2 };

export const xOf = (answer: Answer, width: number, time: Utc) =>
  ((time - answer.from) / (answer.to - answer.from)) * width;

export interface StripScene {
  answer: Answer;
  chosen: Chance | null;
  time: Utc;
  width: number;
  ratio: number;
  theme: Theme;
}

export function drawStrip(canvas: HTMLCanvasElement, scene: StripScene) {
  const { answer, chosen, time, width, ratio, theme } = scene;
  const [w, h] = [Math.round(width * ratio), Math.round(STRIP.height * ratio)];
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
  const g = canvas.getContext("2d")!;
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, width, STRIP.height);
  const colours = theme.strip;
  /** On a whole pixel of the screen, so that a thin mark is not half a colour. */
  const x = (at: Utc) => Math.round(xOf(answer, width, at) * ratio) / ratio;
  const bottom = STRIP.top + STRIP.ground;

  for (const { day, start, end } of answer.days.periods) {
    g.fillStyle = day ? colours.day : colours.night;
    g.fillRect(x(start.time), STRIP.top, x(end.time) - x(start.time), STRIP.ground);
  }

  const mark = (chance: Chance, colour: string, grow: number) => {
    const height = chance.o.in_quality_range ? MARK.good : MARK.lower;
    g.fillStyle = colour;
    g.fillRect(x(chance.start) - MARK.width / 2 - grow, bottom - height - grow, MARK.width + 2 * grow, height + grow);
  };
  // The short ones over the tall ones: two chances can start within a pixel of each other.
  for (const good of [true, false]) {
    for (const chance of answer.chances) {
      if (chance.o.in_quality_range !== good || chance === chosen) continue;
      const day = chance.o.daylight.passed;
      if (good) mark(chance, day ? colours.goodByDay : colours.goodByNight, 0);
      else mark(chance, day ? colours.lowerByDay : colours.lowerByNight, 0);
    }
  }
  if (chosen) {
    mark(chosen, colours.round, 1.5);
    mark(chosen, colours.chosen, 0.5);
  }

  const at = Math.min(width - 1.5, Math.max(1.5, x(time)));
  g.fillStyle = colours.round;
  g.fillRect(at - 1.75, STRIP.top - 3, 3.5, STRIP.ground + 3);
  g.fillStyle = colours.chosen;
  g.fillRect(at - 0.75, STRIP.top - 3, 1.5, STRIP.ground + 3);
}

/** The hours under the strip, on the visitor's clock. Midnight has its date. */
export function hoursOf(answer: Answer, width: number): { time: Utc; text: string }[] {
  const long = answer.hours > 24;
  const step = long ? (width < 600 ? 12 : 6) : width < 600 ? 6 : width < 900 ? 3 : 2;
  const list: { time: Utc; text: string }[] = [];
  const at = new Date(answer.from * 1000);
  at.setHours(0, 0, 0, 0);
  while (at.getTime() / 1000 < answer.to) {
    const time = at.getTime() / 1000;
    const x = xOf(answer, width, time);
    if (x > 18 && x < width - 18) {
      const hour = at.getHours();
      const day = at.toLocaleDateString("en-GB", { weekday: "short", day: "numeric" });
      list.push({ time, text: hour === 0 ? day : `${String(hour).padStart(2, "0")}:00` });
    }
    at.setHours(at.getHours() + step);
  }
  return list;
}
