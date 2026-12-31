import { useEffect, useMemo, useRef, useState } from "react";

import { type FleetResult, type Moment, type PageConstants, search, type Utc, type Vector } from "./engine";
import { ago, dayAndClock, place } from "./format";
import { Globe } from "./globe";
import type { Orbits } from "./orbits";
import { Results } from "./Results";

const now = (): Utc => Date.now() / 1000;

/** Seconds of path drawn on each side of the moment shown. */
const TRACK = 150;

/** The moment the globe shows: the real one, or one held still. */
type Clock = { mode: "live" } | { mode: "held"; time: Utc };

export interface Chosen {
  norad: number;
  moment: Moment;
}

export function App({ constants, orbits }: { constants: PageConstants; orbits: Orbits }) {
  const { engine } = orbits;
  const [result, setResult] = useState<FleetResult | null>(null);
  const [clock, setClock] = useState<Clock>({ mode: "live" });
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const container = useRef<HTMLDivElement>(null);
  const globe = useRef<Globe | null>(null);
  const names = useMemo(() => JSON.parse(engine.names()) as string[], [engine]);

  // The globe asks for the time at every picture, so it reads it from here and not from React.
  const time = useRef<() => Utc>(now);
  time.current = clock.mode === "live" ? now : () => clock.time;

  function ask(latitude: number, longitude: number, move: boolean) {
    backToNow();
    setResult(search(engine, constants, latitude, longitude, now(), constants.search_length.value));
    globe.current?.setTarget(latitude, longitude, move);
  }

  function backToNow() {
    setClock({ mode: "live" });
    setChosen(null);
    globe.current?.choose(null);
  }

  function choose(norad: number, index: number, moment: Moment) {
    if (chosen?.norad === norad) return backToNow();
    setClock({ mode: "held", time: moment.time });
    setChosen({ norad, moment });
    const track: Vector[] = [];
    for (let t = moment.time - TRACK; t <= moment.time + TRACK; t += 15) {
      const [x, y, z] = engine.positions(t).subarray(3 * index, 3 * index + 3);
      if (!Number.isNaN(x)) track.push([x, y, z]);
    }
    globe.current?.choose({ index, name: names[index], moment, track });
  }

  const askRef = useRef(ask);
  askRef.current = ask;
  useEffect(() => {
    globe.current = new Globe(
      container.current!,
      names.length,
      () => engine.positions(time.current()),
      (latitude, longitude) => askRef.current(latitude, longitude, false),
    );
  }, [engine, names]);

  useEffect(() => {
    if (result) globe.current?.setCan(result.satellites.map((s) => s.outcome.kind === "opportunities"));
  }, [result]);

  // An opportunity that is over is no longer the next one. When the first of those listed ends,
  // ask again, unless the clock is held on one of them.
  useEffect(() => {
    if (!result || clock.mode === "held") return;
    const ends = result.satellites.flatMap((s) =>
      s.outcome.kind === "opportunities" ? [s.outcome.list[0].end.time] : [],
    );
    if (ends.length === 0) return;
    const wait = Math.max(1, Math.min(...ends) - now());
    const { latitude_deg, longitude_deg } = result.target;
    const timer = setTimeout(
      () => setResult(search(engine, constants, latitude_deg, longitude_deg, now(), constants.search_length.value)),
      Math.min(wait * 1000, 3_600_000),
    );
    return () => clearTimeout(timer);
  }, [result, clock, engine, constants]);

  return (
    <>
      <div className="globe" ref={container} />
      <GlobeClock clock={clock} onBack={backToNow} />
      <main className="panel">
        <header>
          <h1>qhawaq</h1>
          <p>Pick a place. See which real radar satellite can image it next, and why the others cannot.</p>
          <TargetForm result={result} onAsk={(la, lo) => ask(la, lo, true)} />
        </header>
        <p className="claim" data-testid="claim">
          Geometry from public orbits. Not known: whether a satellite is working, busy or for sale.
        </p>
        <Source orbits={orbits} />
        {result ? (
          <Results result={result} constants={constants} chosen={chosen} onChoose={choose} />
        ) : (
          <p className="empty">Click the globe, or type a latitude and a longitude.</p>
        )}
      </main>
      <footer className="credit" data-testid="credit">
        <span>
          Made with Natural Earth. Orbits: USSPACECOM, from Space-Track.org, via CelesTrak.
        </span>{" "}
        <span>Independent project, not affiliated with ICEYE.</span>
      </footer>
    </>
  );
}

function GlobeClock({ clock, onBack }: { clock: Clock; onBack: () => void }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const held = clock.mode === "held";
  return (
    <div className="clock">
      <output data-testid="clock">{dayAndClock(held ? clock.time : now())} UTC</output>
      {held ? <button onClick={onBack}>Back to now</button> : <span>now</span>}
    </div>
  );
}

function TargetForm(props: { result: FleetResult | null; onAsk: (la: number, lo: number) => void }) {
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [problem, setProblem] = useState("");
  const target = props.result?.target;

  // A click on the globe fills the boxes too, so the coordinates can always be read.
  useEffect(() => {
    if (!target) return;
    setLatitude(String(Number(target.latitude_deg.toFixed(4))));
    setLongitude(String(Number(target.longitude_deg.toFixed(4))));
    setProblem("");
  }, [target?.latitude_deg, target?.longitude_deg]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const read = (text: string, most: number) => {
      const value = text.trim() === "" ? NaN : Number(text.replace(",", "."));
      return Math.abs(value) <= most ? value : null;
    };
    const la = read(latitude, 90);
    const lo = read(longitude, 180);
    if (la === null) return setProblem("Latitude is a number from -90 (south) to 90 (north).");
    if (lo === null) return setProblem("Longitude is a number from -180 (west) to 180 (east).");
    setProblem("");
    props.onAsk(la, lo);
  }

  return (
    <form onSubmit={submit} noValidate>
      <label>
        Latitude
        <input
          inputMode="text"
          placeholder="60.17"
          value={latitude}
          onChange={(e) => setLatitude(e.target.value)}
        />
      </label>
      <label>
        Longitude
        <input
          inputMode="text"
          placeholder="24.94"
          value={longitude}
          onChange={(e) => setLongitude(e.target.value)}
        />
      </label>
      <button type="submit">Find opportunities</button>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {target && !problem && (
        <p className="target" data-testid="target">
          Target {place(target.latitude_deg, target.longitude_deg)}
        </p>
      )}
    </form>
  );
}

/** Where the orbits came from and when. Always shown. */
function Source({ orbits }: { orbits: Orbits }) {
  const when = `${dayAndClock(orbits.fetchedAt)} UTC, ${ago(now() - orbits.fetchedAt)}`;
  const from = {
    fetched: "just fetched from CelesTrak",
    stored: "from CelesTrak, stored in this browser",
    snapshot: "snapshot built into this page",
  }[orbits.source];
  return (
    <p className="source" data-testid="source">
      Orbits: {from} ({when}).
      {orbits.failure && <strong> {orbits.failure.what}</strong>}
    </p>
  );
}
