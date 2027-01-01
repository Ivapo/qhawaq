// Time, at the bottom: the controls from the start, and the strip once a place is chosen.

import { useEffect, useMemo, useRef, useState } from "react";

import { minute, second } from "./format";
import { Pause, Play } from "./icons";
import { type Live, useLive } from "./live";
import type { Painter } from "./MapView";
import { drawStrip, hoursOf, xOf } from "./strip";
import { THEMES } from "./theme";

export function Time({ live, painters }: { live: Live; painters: Set<Painter> }) {
  const place = useLive(live, (l) => l.place !== null);
  const none = useLive(live, (l) => !l.answer?.chances.length);
  const hours = useLive(live, (l) => l.hours);
  const isLive = useLive(live, (l) => l.clock.live);
  // 0 while a chance is played, whose speed is not one of the buttons'.
  const speed = useLive(live, ({ clock }) => (clock.play || clock.live ? 0 : clock.speed));
  const still = useLive(live, (l) => l.clock.speed === 0);
  return (
    <section className={place ? "time glass wide" : "time glass"} aria-label="Time">
      <div className="controls">
        <button type="button" aria-label={still ? "Play" : "Pause"} onClick={() => live.pause()}>
          {still ? <Play /> : <Pause />}
        </button>
        <button type="button" aria-pressed={isLive} onClick={() => live.live()}>
          Live
        </button>
        {[60, 300].map((times) => (
          <button key={times} type="button" aria-pressed={speed === times} onClick={() => live.run(times)}>
            {times}×
          </button>
        ))}
        <Clock live={live} />
        {place && (
          <>
            <button type="button" className="next" disabled={none} onClick={() => live.playNext()}>
              Next chance
            </button>
            <div className="periods" role="group" aria-label="How far ahead">
              {live.constants.periods.map(({ value, unit }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === hours}
                  onClick={() => live.setHours(value)}
                >
                  {value} {unit}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      {place && <Strip live={live} painters={painters} />}
    </section>
  );
}

function Clock({ live }: { live: Live }) {
  const text = useLive(live, (l) => second(l.clock.time));
  return (
    <time className="clock" aria-label="Time on the map">
      {text}
    </time>
  );
}

/** Nearer than this to a mark, in pixels, a click plays its chance. */
const NEAR = 7;
/** Farther than this a press is a drag. */
const STILL = 3;

function Strip({ live, painters }: { live: Live; painters: Set<Painter> }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const handle = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState(0);
  const answer = useLive(live, (l) => l.answer);
  const at = useLive(live, (l) => minute(l.clock.time));
  const minutesIn = useLive(live, ({ answer, clock }) =>
    answer ? Math.floor((Math.min(answer.to, Math.max(answer.from, clock.time)) - answer.from) / 60) : 0,
  );
  const hours = useMemo(() => (answer && width ? hoursOf(answer, width) : []), [answer, width]);

  useEffect(() => {
    const measure = () => setWidth(box.current!.clientWidth);
    const size = new ResizeObserver(measure);
    size.observe(box.current!);
    measure();
    return () => size.disconnect();
  }, []);

  useEffect(() => {
    let key = "";
    let drawn: unknown[] = [];
    const paint = () => {
      const { answer, chosen, clock, theme } = live;
      if (!answer || !width) return;
      const x = Math.min(width, Math.max(0, xOf(answer, width, clock.time)));
      const next = [Math.round(x * devicePixelRatio), width, devicePixelRatio, theme].join();
      if (next === key && drawn[0] === answer && drawn[1] === chosen) return;
      key = next;
      drawn = [answer, chosen];
      const scene = { answer, chosen, time: clock.time, width, ratio: devicePixelRatio, theme: THEMES[theme] };
      drawStrip(canvas.current!, scene);
      handle.current!.style.transform = `translateX(calc(${Math.min(width - 17, Math.max(17, x)).toFixed(1)}px - 50%))`;
    };
    painters.add(paint);
    return () => {
      painters.delete(paint);
    };
  }, [live, painters, width]);

  const press = useRef<{ x: number; dragged: boolean } | null>(null);
  const where = (event: React.PointerEvent) => event.clientX - box.current!.getBoundingClientRect().left;

  function setTo(x: number) {
    if (!answer) return;
    const part = Math.min(1, Math.max(0, x / width));
    live.setTime(answer.from + part * (answer.to - answer.from));
  }

  function onPointerMove(event: React.PointerEvent) {
    if (!press.current) return;
    const x = where(event);
    if (Math.abs(x - press.current.x) > STILL) press.current.dragged = true;
    if (press.current.dragged) setTo(x);
  }

  function onPointerUp(event: React.PointerEvent) {
    const was = press.current;
    press.current = null;
    if (!was || was.dragged || !answer) return;
    const x = where(event);
    const far = (start: number) => Math.abs(xOf(answer, width, start) - x);
    const [nearest] = [...answer.chances].sort((a, b) => far(a.start) - far(b.start));
    if (nearest && far(nearest.start) < NEAR) live.play(nearest);
    else setTo(x);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    if (!answer) return;
    const { time } = live.clock;
    const to = {
      ArrowRight: time + 60,
      ArrowUp: time + 60,
      ArrowLeft: time - 60,
      ArrowDown: time - 60,
      PageUp: time + 3600,
      PageDown: time - 3600,
      Home: answer.from,
      End: answer.to,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    live.setTime(Math.min(answer.to, Math.max(answer.from, to)));
  }

  return (
    <div
      className="strip"
      ref={box}
      role="slider"
      tabIndex={0}
      aria-label="Moment on the map"
      aria-valuemin={0}
      aria-valuemax={answer ? answer.hours * 60 : 0}
      aria-valuenow={minutesIn}
      aria-valuetext={at}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        press.current = { x: where(e), dragged: false };
      }}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        press.current = null;
      }}
      onKeyDown={onKeyDown}
    >
      <canvas ref={canvas} />
      <span className="handle" ref={handle}>
        {answer && at}
      </span>
      {answer &&
        hours.map(({ time, text }) => (
          <span key={time} className="hour" style={{ left: xOf(answer, width, time) }}>
            {text}
          </span>
        ))}
    </div>
  );
}
