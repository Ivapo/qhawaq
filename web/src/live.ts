// The state of the page: the moment, the view, the place and its answer, what is followed and what is
// open. It lives outside React, because the map moves at every frame and most of the page does not.
// A component reads what it needs with `useLive`, and is drawn again only when that changes.

import { useSyncExternalStore } from "react";

import type { Ask } from "./ask";
import { type Answer, type Chance, nextChance, readAnswer } from "./chances";
import { advance, BEFORE, type Clock, LIVE } from "./clock";
import { type PageConstants, type Reach, reach, type Utc } from "./engine";
import type { Orbits } from "./orbits";
import { EXAMPLES, type Place, type World } from "./places";
import {
  between,
  closeScale,
  filling,
  firstView,
  hold,
  LARGEST,
  type Size,
  smallest,
  up,
  type View,
  zoomed,
} from "./projection";
import { remember, remembered, STORED, type ThemeName } from "./theme";

export const now = (): Utc => Date.now() / 1000;

/** Seconds that a move of the map takes. */
const MOVE = 1.1;
/** Seconds after which a search of the present is made again, if no chance has ended before. */
const RENEW = 600;
const EXAMPLE_HOURS = 24;
const ZOOM_STEP = 1.6;
/** Farther from the equator than this a place is not brought to the middle. */
const FARTHEST = { chosen: 80, played: 84 };

export type Panel = "details" | "satellite" | "about";

/** The next chance of an example. `null`: none. `"old"`: every satellite's orbit is too old. */
export type Next = { start: Utc; end: Utc } | null | "old";

export interface Examples {
  from: Utc;
  next: Next[];
}

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export class Live {
  clock: Clock = { ...LIVE, time: now() };
  size: Size = { w: 1, h: 1 };
  view: View = firstView(this.size);
  theme: ThemeName;
  cityNames: boolean;

  place: Place | null = null;
  hours = EXAMPLE_HOURS;
  answer: Answer | null = null;
  chosen: Chance | null = null;
  followed: number | null = null;
  panel: Panel | null = null;
  examples: Examples | null = null;

  /** Where the pointer is over the map, in pixels. */
  pointer: { x: number; y: number } | null = null;

  /** The middle of what the card and the time controls leave free. The page sets it. */
  middle: () => { x: number; y: number } = () => ({ x: this.size.w / 2, y: this.size.h / 2 });

  /** The map was moved, by the visitor or for a place. Until then it shows the first view. */
  private moved = false;
  private flight: { from: View; to: View; way: number } | null = null;
  /** What is to be brought to the middle. For a place it is worked out again when the card changes its
   * size. A satellite is brought there once. */
  private aim: { latitude: number; longitude: number; scale: number; once: boolean; stale: boolean } | null = null;
  private reached: { satellite: number; time: Utc; reach: Reach | null } | null = null;
  private question = 0;
  private asked = false;
  private askedExamples = false;
  private lastFrame = 0;
  private readonly readers = new Set<() => void>();

  constructor(
    readonly orbits: Orbits,
    readonly world: World,
    readonly constants: PageConstants,
    readonly satellites: string[],
    private readonly ask: Ask,
  ) {
    this.theme = remembered(STORED.theme) === "light" ? "light" : "dark";
    this.cityNames = remembered(STORED.names) === "on";
  }

  readonly subscribe = (reader: () => void) => {
    this.readers.add(reader);
    return () => this.readers.delete(reader);
  };

  private tell() {
    for (const reader of this.readers) reader();
  }

  /** One frame: moves the clock and the map, and asks again when an answer is no longer the present. */
  frame(at: number) {
    // A window that was hidden does not jump ahead.
    const seconds = Math.min(0.1, Math.max(0, at - this.lastFrame) / 1000);
    this.lastFrame = at;
    this.clock = advance(this.clock, seconds, now(), this.stop());
    this.renew();
    if (this.aim?.stale) this.follow(this.aim);
    if (this.flight) {
      const { from, to } = this.flight;
      const way = Math.min(1, this.flight.way + seconds / MOVE);
      this.view = hold(between(from, to, way), this.size, true, Math.max(Math.abs(from.y), Math.abs(to.y)));
      this.flight = way < 1 ? { from, to, way } : null;
    }
    this.tell();
  }

  /** The last moment that a fast clock reaches. */
  private stop(): Utc {
    if (this.place) return this.answer?.to ?? now() + this.hours * 3600;
    return now() + this.constants.search_length.value * 3600;
  }

  private renew() {
    const time = now();
    if (!this.place) {
      const ended = this.examples?.next.some((n) => n && n !== "old" && time > n.end);
      if (!this.examples || ended || time - this.examples.from > RENEW) this.searchExamples();
      return;
    }
    if (!this.clock.live || this.chosen || !this.answer) return;
    const first = this.answer.chances[0];
    if ((first && time > first.end) || time - this.answer.from > RENEW) this.search();
  }

  private async searchExamples() {
    if (this.askedExamples) return;
    this.askedExamples = true;
    const from = now();
    const replies = await Promise.all(
      EXAMPLES.map((p) => this.ask(p.latitude, p.longitude, from, EXAMPLE_HOURS)),
    );
    const next = replies.map(({ result }, i): Next => {
      if (result.all_too_old) return "old";
      const { chances } = readAnswer(EXAMPLES[i], EXAMPLE_HOURS, result, replies[i].days);
      return chances[0] ? { start: chances[0].start, end: chances[0].end } : null;
    });
    this.examples = { from, next };
    this.askedExamples = false;
    this.tell();
  }

  private async search(again = true) {
    const { place, hours } = this;
    if (!place || (again && this.asked)) return;
    this.asked = true;
    const question = ++this.question;
    const { result, days } = await this.ask(place.latitude, place.longitude, now(), hours);
    if (question !== this.question) return; // Another place or period was asked for since.
    this.asked = false;
    // A chance was chosen meanwhile: its list stays.
    if (again && (this.chosen || !this.clock.live)) return;
    this.answer = readAnswer(place, hours, result, days);
    // A chance chosen from the list before this one is the same chance in the new list. Where its
    // period began inside it, its start is now another one, but its end is not.
    if (this.chosen) {
      const { satellite, end } = this.chosen;
      const same = this.answer.chances.find((c) => c.satellite === satellite && Math.abs(c.end - end) < 1);
      if (same) this.chosen = same;
      else this.present();
    }
    if (this.aim) this.aim.stale = true;
    this.tell();
  }

  // ---- What a visitor can do ----

  /** Chooses a place. `move` brings it to the middle: not for a click on the map. */
  choose(place: Place, move: boolean) {
    this.present();
    this.place = place;
    this.answer = null;
    this.aim = null;
    if (move) this.bring(place, Math.max(this.view.k, 2 * smallest(this.size)), FARTHEST.chosen);
    this.search(false);
    this.tell();
  }

  setHours(hours: number) {
    this.present();
    this.hours = hours;
    this.search(false);
    this.tell();
  }

  /** The cross on the card: back to the examples. */
  leave() {
    this.present();
    this.place = null;
    this.answer = null;
    this.aim = null;
    this.question++;
    this.asked = false;
    if (this.panel === "details") this.panel = null;
    this.tell();
  }

  /** Back to now, with nothing chosen and nothing followed. */
  private present() {
    this.clock = { ...LIVE, time: now() };
    this.chosen = null;
    this.followed = null;
    if (this.panel === "satellite") this.panel = null;
  }

  /** Opens a panel in place of the one that is open, or closes it. */
  toggle(panel: "details" | "about") {
    const open = this.panel === panel;
    this.closePanel();
    if (!open) this.panel = panel;
    this.tell();
  }

  /** With the panel of a satellite goes the satellite: nothing else would let go of it. */
  closePanel() {
    if (this.panel === "satellite") this.followed = null;
    this.panel = null;
    this.tell();
  }

  live() {
    this.present();
    if (this.place) this.search(false);
    this.tell();
  }

  run(speed: number) {
    this.clock = { time: this.clock.time, live: false, speed, play: null };
    this.tell();
  }

  pause() {
    const { time, speed } = this.clock;
    if (speed > 0) this.clock = { time, live: false, speed: 0, play: null };
    else if (this.chosen && time < this.chosen.end && !still()) this.clock = this.playing(time, this.chosen);
    else this.clock = { time, live: false, speed: 60, play: null };
    this.tell();
  }

  /** The strip was dragged or clicked. */
  setTime(time: Utc) {
    this.clock = { time, live: false, speed: 0, play: null };
    this.tell();
  }

  private playing = (time: Utc, { start, end }: Chance): Clock => ({
    time,
    live: false,
    speed: 1,
    play: { start, end },
  });

  play(chance: Chance) {
    this.chosen = chance;
    this.followed = chance.satellite;
    if (this.panel === "satellite") this.panel = null;
    // With reduced motion nothing plays: the moment that the working describes, held still.
    this.clock = still()
      ? { time: chance.o.shown.time, live: false, speed: 0, play: null }
      : this.playing(chance.start - BEFORE, chance);
    if (this.place) this.bring(this.place, closeScale(this.size, this.place.latitude), FARTHEST.played);
    this.tell();
  }

  playNext() {
    const chance = this.answer && nextChance(this.answer.chances, this.chosen, this.clock.time);
    if (chance) this.play(chance);
  }

  /** A click on it moves nothing. */
  followSatellite(satellite: number) {
    this.followed = satellite;
    this.chosen = null;
    this.panel = "satellite";
    if (this.clock.play) this.clock = { ...this.clock, play: null, speed: 1 };
    this.tell();
  }

  /** Found by its name, it may be anywhere: the map goes there once. */
  findSatellite(satellite: number) {
    this.followSatellite(satellite);
    const { time, speed, live } = this.clock;
    // Where it will be when the map arrives.
    const then = still() ? time : Math.min(this.stop(), time + MOVE * (live ? 1 : speed));
    const [latitude, longitude] = this.orbits.engine.ground_track(satellite, then, 1, 1);
    if (Number.isNaN(latitude)) return;
    this.aim = { latitude, longitude, scale: this.view.k, once: true, stale: true };
  }

  /** The areas of the satellite that is followed, at the moment on the map. */
  reach(): Reach | null {
    const { followed: satellite, clock } = this;
    if (satellite === null) return null;
    if (this.reached?.satellite !== satellite || this.reached.time !== clock.time) {
      this.reached = { satellite, time: clock.time, reach: reach(this.orbits.engine, satellite, clock.time) };
    }
    return this.reached.reach;
  }

  setTheme(theme: ThemeName) {
    this.theme = theme;
    document.documentElement.dataset.theme = theme;
    remember(STORED.theme, theme);
    this.tell();
  }

  setCityNames(on: boolean) {
    this.cityNames = on;
    remember(STORED.names, on ? "on" : "off");
    this.tell();
  }

  // ---- The view ----

  resize(size: Size) {
    this.size = size;
    this.view = this.moved ? hold(this.view, size, true, this.view.y) : firstView(size);
    if (this.aim) this.aim.stale = true;
    this.tell();
  }

  /** The visitor moved the map: it is no longer brought anywhere. */
  private take(view: View) {
    this.moved = true;
    this.flight = null;
    this.aim = null;
    this.view = view;
  }

  point(at: { x: number; y: number } | null) {
    this.pointer = at;
    this.tell();
  }

  pan(dx: number, dy: number) {
    const { lon, y, k } = this.view;
    this.take(hold({ lon: lon - dx / k, y: y + dy / k, k }, this.size, true, y));
  }

  zoomAt(factor: number, x: number, y: number) {
    this.take(zoomed(this.view, this.size, factor, x, y));
  }

  zoom(direction: 1 | -1) {
    this.zoomAt(ZOOM_STEP ** direction, this.size.w / 2, this.size.h / 2);
  }

  wholeWorld() {
    this.aim = null;
    this.go({ lon: this.view.lon, y: 0, k: filling(this.size) });
  }

  private bring(place: Place, scale: number, farthest: number) {
    const k = Math.max(smallest(this.size), Math.min(LARGEST, scale));
    const latitude = Math.max(-farthest, Math.min(farthest, place.latitude));
    this.aim = { latitude, longitude: place.longitude, scale: k, once: false, stale: true };
  }

  /** Where the map must be for it to stand in the middle of what is free. */
  private follow(aim: NonNullable<Live["aim"]>) {
    aim.stale = false;
    if (aim.once) this.aim = null;
    const { w, h } = this.size;
    const { x, y } = this.middle();
    const k = aim.scale;
    const view = { lon: aim.longitude - (x - w / 2) / k, y: up(aim.latitude) + (y - h / 2) / k, k };
    // Satellites are often near a pole. One that was asked for is not left behind the card for that.
    this.go(view, aim.once ? view.y : 0);
  }

  private go(view: View, far = 0) {
    const to = hold(view, this.size, true, far);
    this.moved = true;
    const known = this.flight?.to ?? this.view;
    if (Math.abs(to.lon - known.lon) + Math.abs(to.y - known.y) + Math.abs(to.k - known.k) < 1e-6) return;
    if (still()) {
      this.view = to;
      this.flight = null;
    } else this.flight = { from: this.view, to, way: 0 };
  }

  /** The chosen chance is open at the moment on the map. */
  get lit(): boolean {
    const { chosen, clock } = this;
    return chosen !== null && clock.time >= chosen.start && clock.time <= chosen.end;
  }
}

/** Reads something from the state. It must give the same thing while nothing has changed: a number, a
 * text, or an object that the state itself holds. */
export function useLive<T>(live: Live, read: (live: Live) => T): T {
  return useSyncExternalStore(live.subscribe, () => read(live));
}
