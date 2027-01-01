// The card: the search field, and under it the examples or the answer for the chosen place.

import { useId, useMemo, useRef, useState } from "react";

import { until } from "./chances";
import { age, minuteIn, minutes } from "./format";
import { ClockFace, Cross } from "./icons";
import { List } from "./List";
import { type Live, now, useLive } from "./live";
import { EXAMPLES, find, type Found, type Place } from "./places";
import { ahead, zoneOf } from "./zones";

export function Card({ live }: { live: Live }) {
  const place = useLive(live, (l) => l.place);
  const none = useLive(live, (l) => l.answer?.chances.length === 0);
  const [text, setText] = useState("");
  const searching = text.trim().length > 1;
  return (
    <section className={`card glass${place ? " answered" : ""}${none ? " short" : ""}`} aria-label="Place">
      <Search live={live} text={text} setText={setText} />
      {place ? <Answered live={live} place={place} /> : !searching && <Examples live={live} />}
    </section>
  );
}

function Search(props: { live: Live; text: string; setText: (text: string) => void }) {
  const { live, text, setText } = props;
  const [active, setActive] = useState(0);
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const found = useMemo(() => find(text, live.world, live.satellites), [text, live]);
  const searching = text.trim().length > 1;
  const open = searching && found.length > 0;

  function write(next: string) {
    setText(next);
    setActive(0);
  }

  function take(choice: Found | undefined) {
    if (!choice) return;
    write("");
    if (choice.kind === "place") live.choose(choice.place, true);
    else live.findSatellite(choice.index);
  }

  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && open) {
      event.preventDefault();
      setActive((active + step + found.length) % found.length);
    } else if (event.key === "Enter") take(found[active]);
    else if (event.key === "Escape" && text) {
      event.stopPropagation();
      write("");
    }
  }

  return (
    <>
      <input
        ref={field}
        type="text"
        role="combobox"
        aria-label="Find a place or a satellite"
        aria-expanded={open}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        placeholder="Find a place, or click the map"
        autoComplete="off"
        spellCheck={false}
        value={text}
        onChange={(e) => write(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="found" id={id} role="listbox" aria-label="Found" hidden={!open}>
        {found.map((choice, i) => (
          <div
            key={`${choice.kind} ${i}`}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === active}
            className="row"
            // Before the field loses the focus.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => take(choice)}
          >
            <span>{choice.kind === "place" ? choice.place.name : choice.name}</span>
            <span className="soft">{choice.kind === "place" ? choice.country : "satellite"}</span>
          </div>
        ))}
      </div>
      {searching && !open && (
        <p className="row soft" role="status">
          Not found
        </p>
      )}
    </>
  );
}

/** Three places to try, each with the time to its next chance. */
function Examples({ live }: { live: Live }) {
  return (
    <div className="examples">
      {EXAMPLES.map((place, i) => (
        <Example key={place.name} live={live} place={place} index={i} />
      ))}
    </div>
  );
}

/** The button that was pressed is gone with the press. By keyboard, the field is the next place to be. */
function toField(press: React.MouseEvent) {
  if (press.detail === 0) document.querySelector<HTMLInputElement>(".card input")!.focus();
}

function Example({ live, place, index }: { live: Live; place: Place; index: number }) {
  const next = useLive(live, ({ examples }) => {
    if (!examples) return "";
    const next = examples.next[index];
    if (next === "old") return "orbits too old";
    return next ? until(next, now()) : "not in 24 h";
  });
  return (
    <button
      type="button"
      className="row"
      onClick={(e) => {
        live.choose(place, true);
        toField(e);
      }}
    >
      <span>{place.name}</span>
      <span className="soft">{next}</span>
    </button>
  );
}

function Answered({ live, place }: { live: Live; place: Place }) {
  const answer = useLive(live, (l) => l.answer);
  const open = useLive(live, (l) => l.panel === "details");
  const { zone, sure } = useMemo(() => zoneOf(place), [place]);
  const clock = useLive(live, () => minuteIn(now(), zone));
  const difference = useLive(live, () => {
    const count = ahead(Math.floor(now() / 60) * 60, zone);
    return count === 0 ? "" : `${count > 0 ? "+" : "−"}${minutes(Math.abs(count))}`;
  });
  const old = answer && answer.age * 24 > live.constants.orbits_old_after.value;
  return (
    <>
      <div className="head">
        <h2>{place.name}</h2>
        <p className="soft">
          <span role="img" aria-label="Local time">
            <ClockFace />
          </span>{" "}
          {!sure && "~"}
          {clock} {difference}
        </p>
        <button
          type="button"
          className="cross"
          aria-label="Back to the examples"
          onClick={(e) => {
            live.leave();
            toField(e);
          }}
        >
          <Cross />
        </button>
      </div>
      <List live={live} answer={answer} />
      <button
        type="button"
        className="more"
        aria-expanded={open}
        onClick={(e) => {
          e.currentTarget.focus(); // Safari does not.
          live.toggle("details");
        }}
      >
        {old && `Orbits ${age(answer.age)} old. `}Details and what is not known
      </button>
    </>
  );
}

