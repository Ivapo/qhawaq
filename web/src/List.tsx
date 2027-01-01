// Every chance of the period, under the line of its day or night. One stop for the Tab key: the
// arrows, Home and End move in it.

import { memo, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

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
  const chosen = useLive(live, (l) => l.chosen);
  const box = useRef<HTMLDivElement>(null);
  const [stop, setStop] = useState(0);
  const parts = useMemo(() => (answer ? stretches(answer) : []), [answer]);
  const count = answer?.chances.length ?? 0;
  const tab = Math.min(stop, count - 1);

  useEffect(() => {
    if (chosen) setStop(chosen.index);
  }, [chosen]);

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
    <div className="list" ref={box} role="group" aria-label="Chances" aria-busy={!answer} onKeyDown={onKeyDown}>
      {answer &&
        parts.map((part) => (
          <div key={part.from ?? 0} className={part.day ? "stretch day" : "stretch night"}>
            <p className="turn">
              <span role="img" aria-label={part.day ? "Day" : "Night"}>
                {part.day ? <Sun size={13} /> : <Moon size={13} />}
              </span>
              {part.from !== null && minute(part.from)}
            </p>
            {part.lines.map((line) => {
              if (line.kind === "date") {
                return (
                  <p key={line.text} className="date">
                    {line.text}
                  </p>
                );
              }
              const { chance } = line;
              const { index, satellite, start } = chance;
              const props = { live, chance, tab: index === tab };
              const key = `${satellite} ${Math.round(start)}`;
              if (chance === chosen) return <ChosenRow key={key} {...props} />;
              if (index === 0) return <FirstRow key={key} {...props} />;
              const after = gap(answer.chances, index);
              return (
                <Row key={key} {...props} right={`+${after}`} spoken={`${after} after the one before`} />
              );
            })}
          </div>
        ))}
    </div>
  );
}

const row = (box: HTMLElement, index: number) =>
  box.querySelector<HTMLButtonElement>(`[data-row="${index}"]`);

interface RowProps {
  live: Live;
  chance: Chance;
  tab: boolean;
}

function FirstRow(props: RowProps) {
  const { live, chance } = props;
  const right = useLive(live, () => until(chance, now()));
  return <Row {...props} right={right} spoken={right} first />;
}

function ChosenRow(props: RowProps) {
  const { live, chance } = props;
  const state = useLive(live, (l) => stateOf(chance, l.clock.time));
  const { timing } = chance.o;
  const known = timing.kind === "measured";
  const error = known ? errorOf(timing.spread.error.value) : "";
  return (
    <Row
      {...props}
      chosen
      note={known ? `±${error}` : "not measured"}
      right={state}
      spoken={`${known ? `time error ${error}` : "time error not measured"}, ${state}`}
    />
  );
}

const Row = memo(function Row(
  props: RowProps & { right: string; spoken: string; note?: ReactNode; chosen?: boolean; first?: boolean },
) {
  const { live, chance, tab, right, spoken, note, chosen = false, first } = props;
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
      <span className={first ? "first" : "soft"}>{right}</span>
    </button>
  );
});
