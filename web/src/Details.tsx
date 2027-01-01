// "Details", and the two pages behind it: how the chosen chance was worked out, and why the other
// satellites have none. What explains a value stands on its model page, and its name leads there.

import { type Ref, useRef, useState } from "react";
import { flushSync } from "react-dom";

import type { Answer, Chance } from "./chances";
import type { PageConstants } from "./engine";
import { inReach, kilometres, type LeftOut, leftOut, longestWait, PAGES, stoppedEarly, wayToLeftOut } from "./facts";
import { age, clock, degrees, errorOf, minute } from "./format";
import { type Live, useLive } from "./live";
import { Assumed, Explained, Fact, Panel, Part } from "./Panel";

type Page = "how" | "why";

const HOW = "How it is worked out";
const SPACE = "\u00a0";

export function Details({ live }: { live: Live }) {
  const answer = useLive(live, (l) => l.answer);
  const chosen = useLive(live, (l) => l.chosen);
  const [page, setPage] = useState<Page | null>(null);
  const facts = useRef<HTMLDivElement>(null);
  const ways = { how: useRef<HTMLButtonElement>(null), why: useRef<HTMLButtonElement>(null) };
  const { constants } = live;
  const out = answer ? leftOut(answer) : [];

  // A page with nothing left to show gives way to the first.
  if ((page === "how" && !(answer && chosen)) || (page === "why" && out.length === 0)) setPage(null);

  const open = (to: Page) => {
    flushSync(() => setPage(to));
    facts.current!.focus({ preventScroll: true });
  };
  const back = () => {
    const from = page!;
    flushSync(() => setPage(null));
    (ways[from].current ?? facts.current!).focus();
  };

  if (page === "how" && answer && chosen) {
    return (
      <Panel live={live} title={HOW} back={back} facts={facts}>
        <Working answer={answer} chance={chosen} constants={constants} />
      </Panel>
    );
  }
  if (page === "why") {
    return (
      <Panel live={live} title="Why not" back={back} facts={facts}>
        {out.map((reason) => (
          <Reason key={`${reason.title} ${reason.what}`} reason={reason} />
        ))}
      </Panel>
    );
  }
  return (
    <Panel live={live} title="Details" foot="Not known: if working, busy or for sale" facts={facts}>
      {answer && chosen && (
        <>
          <ChancePart chance={chosen} />
          <Way to={HOW} ref={ways.how} onClick={() => open("how")} />
        </>
      )}
      {answer && <PeriodPart answer={answer} constants={constants} />}
      {answer && out.length > 0 && <Way to={wayToLeftOut(answer)} ref={ways.why} onClick={() => open("why")} />}
    </Panel>
  );
}

/** Opens a page behind this one. */
function Way({ to, ref, onClick }: { to: string; ref: Ref<HTMLButtonElement>; onClick: () => void }) {
  return (
    <button type="button" className="way" ref={ref} onClick={onClick}>
      {to}
    </button>
  );
}

function ChancePart({ chance: { o, name, start } }: { chance: Chance }) {
  const { timing } = o;
  return (
    <Part title={`${minute(start)}, ${name}`}>
      <Fact name="Quality" value={`${o.in_quality_range ? "good" : "lower"}, at ${degrees(o.shown.incidence_deg)}`} />
      <Fact name="Distance" value={`${kilometres(o.ground.distance_km)}, to its ${o.shown.side}`} />
      <Fact name="In reach" value={inReach(o)} />
      <Fact
        name="Time error"
        value={timing.kind === "measured" ? `±${errorOf(timing.spread.error.value)}` : "not measured"}
      />
    </Part>
  );
}

function PeriodPart({ answer, constants }: { answer: Answer; constants: PageConstants }) {
  const { chances, result, hours } = answer;
  const title = `Next ${hours} hours`;
  const old = `${age(answer.age)} old`;
  if (result.all_too_old) {
    return (
      <Part title={title}>
        <Fact name="Orbits" value={`${old}, limit ${constants.elements_age_max.value}`} />
      </Part>
    );
  }
  const good = chances.filter((c) => c.o.in_quality_range).length;
  const able = new Set(chances.map((c) => c.satellite)).size;
  const stopped = stoppedEarly(result.satellites).length;
  return (
    <Part title={title}>
      <Fact name="Chances" value={chances.length ? `${chances.length}, ${good} good` : "none"} />
      <Fact name="Longest wait" value={longestWait(answer)} />
      <Fact name="Satellites" value={`${able} of ${result.satellites.length}`} />
      <Fact name="Orbits" value={old} />
      {stopped > 0 && <Fact name="Stopped early" value={stopped} />}
    </Part>
  );
}

// ---- How it is worked out ----

function Working(props: { answer: Answer; chance: Chance; constants: PageConstants }) {
  const { chances } = props.answer;
  const { shown, limits, quality, start, end, timing: t, ground } = props.chance.o;
  const { elements_age_max: oldest, target_height: height, less_sure_over: over } = props.constants;
  const marked = chances.filter((c) => c.o.less_sure).length;
  const squint = limits[2];
  const { origin } = limits[1].limit;
  const range = ([least, most]: { limit: { value: number } }[]) => `${least.limit.value}° to ${most.limit.value}°`;
  const cut = [start.cut && "where the search began", end.cut && "where it stopped"].filter(Boolean).join(", ");
  return (
    <>
      <Part title={`The angle, at ${clock(shown.time)}`}>
        <Fact name="From overhead" page={PAGES.incidence} value={degrees(shown.incidence_deg, 2)} />
        <Fact name="Allowed" page={PAGES.limits} value={range(limits)} from={[limits[0].limit, limits[1].limit]} />
        <Fact name="Good" page={PAGES.quality} value={range(quality)} from={quality.map((c) => c.limit)} />
        <Fact
          name="Off side-on"
          page={PAGES.squint}
          value={`${degrees(squint.measured, 2)}, up to ${squint.limit.value}°`}
          from={[squint.limit]}
        />
        {origin.kind === "published" && (
          <Fact
            name="Limits from"
            page={PAGES.limits}
            value={
              <a href={origin.url} target="_blank" rel="noreferrer" title={origin.source}>
                ICEYE specification
              </a>
            }
          />
        )}
      </Part>
      <Part title="The time">
        <Fact name="In reach" page={PAGES.edges} value={`${clock(start.time)} to ${clock(end.time)}`} />
        {cut && <Fact name="Cut" page={PAGES.edges} value={cut} />}
        {t.kind === "measured" ? (
          <>
            <Fact
              name="Error"
              page={PAGES.timing}
              value={`±${errorOf(t.spread.error.value)}, ${t.spread.images} images`}
              from={[t.spread.error]}
            />
            <Fact
              name="For orbits"
              page={PAGES.timing}
              value={`${t.low ? "under" : "above"} ${t.split.value}${SPACE}${t.split.unit}`}
              from={[t.split]}
            />
          </>
        ) : (
          <>
            <Fact name="Error" page={PAGES.timing} value="not measured" />
            <Fact
              name="Lowest tested"
              page={PAGES.timing}
              value={`${t.lowest_tested.value}${SPACE}${t.lowest_tested.unit}`}
              from={[t.lowest_tested]}
            />
          </>
        )}
        {marked > 0 && (
          <>
            <Fact name="Marked ~" page={PAGES.timing} value={`${marked} of ${chances.length} chances`} />
            <Fact
              name="~ means"
              page={PAGES.timing}
              value={`time error over ${over.value}${SPACE}${over.unit}, or not known`}
              from={[over]}
            />
          </>
        )}
      </Part>
      <Part title="The positions">
        <Fact name="Orbit data" page={PAGES.age} value={`${age(shown.elements_age_days)} old`} />
        <Fact name="Used up to" page={PAGES.age} value={`${oldest.value}${SPACE}${oldest.unit}`} from={[oldest]} />
        <Fact name="Satellite height" page={PAGES.below} value={kilometres(ground.height_km)} />
        <Fact
          name="Place's height"
          page={PAGES.height}
          value={`${height.value}${SPACE}${height.unit}`}
          from={[height]}
        />
        <Fact
          name="Earth's radius"
          page={PAGES.ground}
          value={`${ground.radius.value.toLocaleString("en-US")}${SPACE}${ground.radius.unit}`}
          from={[ground.radius]}
        />
      </Part>
    </>
  );
}

// ---- Why not ----

function Reason({ reason }: { reason: LeftOut }) {
  const { title, what, page, then, limit, list } = reason;
  return (
    <section>
      <h3>{`${title}: ${list.length}`}</h3>
      <p className="missed">
        <Explained by={page}>{what}</Explained>
        {then && `, ${then}`}
        {limit && <Assumed of={[limit]} />}
      </p>
      <ul className="satellites">
        {list.map(([name, number], i) => (
          <li key={`${name} ${i}`}>
            <span>{name}</span> <span>{number}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
