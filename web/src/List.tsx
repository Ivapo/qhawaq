// Every chance of the period, under the line of its day or night. One stop for the Tab key: the
// arrows, Home and End move in it.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { type Answer, type Chance, gap, stateOf, stretches, until } from "./chances";
import { age, errorOf, minute } from "./format";
import { Moon, Sun } from "./icons";
import { type Live, now, useLive } from "./live";

export function List({ live, answer }: { live: Live; answer: Answer | null }) {
  const place = useLive(live, (l) => l.place);
  const hours = useLive(live, (l) => l.hours);
  const shown = answer?.place === place ? answer : null;
  if (shown?.result.all_too_old) {
    const limit = live.constants.elements_age_max.value;
    return (
      <p className="none">
        Orbits too old: {age(shown.age)}, limit {limit}
      </p>
    );
  }
  if (shown?.chances.length === 0) return <p className="none">No chance in {shown.hours} h</p>;
  // Another place or period starts at the top again. A new search of the same one does not.
  return <Rows key={`${place?.name} ${hours}`} live={live} answer={shown} />;
}

function Rows({ live, answer }: { live: Live; answer: Answer | null }) {
  const hours = useLive(live, (l) => l.hours);
  const chosen = useLive(live, (l) => l.chosen);
  const state = useLive(live, (l) => (l.chosen ? stateOf(l.chosen, l.clock.time) : ""));
  const wait = useLive(live, () => (answer?.chances[0] ? until(answer.chances[0], now()) : ""));
  const box = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState(0);
  const parts = useMemo(() => (answer ? stretches(answer) : []), [answer]);
  const count = answer?.chances.length ?? 0;
  const tab = Math.min(stop, count - 1);

  useEffect(() => {
    if (chosen) setStop(chosen.index);
  }, [chosen]);

  useLayoutEffect(() => hideUnderTurns(box.current!), [parts]);

  useLayoutEffect(() => {
    if (chosen) row(box.current!, chosen.index)?.scrollIntoView({ block: "nearest" });
  }, [chosen]);

  function onKeyDown(event: React.KeyboardEvent) {
    const last = count - 1;
    const to = {
      ArrowDown: Math.min(last, tab + 1),
      ArrowUp: Math.max(0, tab - 1),
      Home: 0,
      End: last,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    setStop(to);
    row(box.current!, to)?.focus();
  }

  return (
    <div
      className="list"
      ref={box}
      role="group"
      aria-label="Chances"
      // Until the answer for another period is there, the one before stays.
      aria-busy={answer?.hours !== hours}
      onKeyDown={onKeyDown}
      onScroll={(e) => hideUnderTurns(e.currentTarget)}
    >
      {answer &&
        parts.map((part) => (
          <div key={part.from ?? 0} className={part.day ? "stretch day" : "stretch night"}>
            <p className="turn">
              <span role="img" aria-label={part.day ? "Day" : "Night"}>
                {part.day ? <Sun size={13} /> : <Moon size={13} />}
              </span>
              {part.from !== null && minute(part.from)}
            </p>
            <div className="rows">
              {part.lines.map((line) => {
                if (line.kind === "date") {
                  return (
                    <p key={line.text} className="date">
                      {line.text}
                    </p>
                  );
                }
                const { chance } = line;
                const { index, satellite, start, o } = chance;
                const props = { live, chance, tab: index === tab, first: index === 0 };
                const key = `${satellite} ${Math.round(start)}`;
                // One kind of element for all, so that a row which is chosen keeps the focus.
                if (chance === chosen) {
                  const { timing } = o;
                  const error = timing.kind === "measured" ? errorOf(timing.spread.error.value) : null;
                  const note = error ? `±${error}` : "not measured";
                  const spoken = error ? `time error ${error}, ${state}` : `time error not measured, ${state}`;
                  return <Row key={key} {...props} chosen note={note} right={state} spoken={spoken} />;
                }
                if (index === 0) return <Row key={key} {...props} right={wait} spoken={wait} />;
                const after = gap(answer.chances, index);
                return <Row key={key} {...props} right={`+${after}`} spoken={`${after} after the one before`} />;
              })}
            </div>
          </div>
        ))}
    </div>
  );
}

/** As high as the line of the Sun, which stays at the top while its rows scroll. */
const TURN = 22;

/** Rows are cut off where that line begins, so that it needs no ground of its own over the glass. */
function hideUnderTurns(list: HTMLElement) {
  const from = list.scrollTop + TURN;
  for (const rows of list.querySelectorAll<HTMLElement>(".rows")) {
    const hidden = Math.min(rows.offsetHeight, from - rows.offsetTop);
    rows.style.clipPath = hidden > 0 ? `inset(${hidden}px 0 0 0)` : "";
  }
}

const row = (box: HTMLElement, index: number) =>
  box.querySelector<HTMLButtonElement>(`[data-row="${index}"]`);

const Row = memo(function Row(props: {
  live: Live;
  chance: Chance;
  /** The one that the Tab key reaches. */
  tab: boolean;
  first: boolean;
  right: string;
  spoken: string;
  chosen?: boolean;
  note?: string;
}) {
  const { live, chance, tab, first, right, spoken, chosen = false, note } = props;
  const { start, index, o } = chance;
  const time = minute(start);
  const quality = o.in_quality_range ? "good" : "lower";
  const label = [
    o.less_sure ? `about ${time}` : time,
    quality,
    o.daylight.passed ? "by day" : "at night",
    spoken,
  ].join(", ");
  return (
    <button
      type="button"
      className={o.daylight.passed ? "chance day" : "chance night"}
      data-row={index}
      tabIndex={tab ? 0 : -1}
      aria-pressed={chosen}
      aria-label={label}
      onClick={() => live.play(chance)}
    >
      <span className="start">
        {o.less_sure && "~"}
        {time}
      </span>
      <span className="soft">
        <i className={`bar ${quality}`} />
        {quality} {note}
      </span>
      <span className={first && !chosen ? "first" : "soft"}>{right}</span>
    </button>
  );
});
