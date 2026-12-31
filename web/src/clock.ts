// The moment on the map. It is the real one, or it runs faster, stands still, or plays one chance.

import type { Utc } from "./engine";

export interface Clock {
  time: Utc;
  /** `time` is the real moment. */
  live: boolean;
  /** Seconds of the map to a real one. 0 stands still. */
  speed: number;
  /** The chance that is played. The speed then follows from the moment. */
  play: { start: Utc; end: Utc } | null;
}

export const LIVE: Clock = { time: 0, live: true, speed: 1, play: null };

/** A play begins this long before its chance, and goes on this long after it. */
export const BEFORE = 120;
export const AFTER = 100;
const ON_ITS_WAY = 40;
const OPEN = 9;

/** The clock `seconds` later. `stop` is the last moment that a clock which is not playing reaches. */
export function advance(clock: Clock, seconds: number, now: Utc, stop: Utc): Clock {
  if (clock.live) return { ...clock, time: now };
  if (clock.speed === 0) return clock;
  if (!clock.play) {
    const time = clock.time + seconds * clock.speed;
    return time < stop ? { ...clock, time } : { ...clock, time: Math.max(clock.time, stop), speed: 0 };
  }
  // The speed changes at the start and at the end, so each stretch is walked on its own.
  const { start, end } = clock.play;
  let { time } = clock;
  let left = seconds;
  for (const [until, speed] of [
    [start, ON_ITS_WAY],
    [end, OPEN],
    [end + AFTER, ON_ITS_WAY],
  ]) {
    if (time >= until) continue;
    const needed = (until - time) / speed;
    if (needed > left) return { ...clock, time: time + left * speed };
    time = until;
    left -= needed;
  }
  return { time, live: false, speed: 0, play: null };
}
