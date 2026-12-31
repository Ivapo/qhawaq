// The orbit data: from CelesTrak at most once every 6 hours, else what this browser stored, else
// the snapshot built into the page.
//
// CelesTrak is a shared service. Its policy asks for one download for each update, and for software
// to stop when it gets an error. So every attempt is written down *before* it is made, whatever
// comes of it, and nothing is asked again until the time has passed: not on a reload, not after
// an error, and not when the page was closed half way.

import { Engine, type Utc } from "./engine";
import snapshot from "./snapshot/iceye.json?raw";

const ADDRESS = "https://celestrak.org/NORAD/elements/gp.php?NAME=ICEYE&FORMAT=json";
const STORED = "qhawaq.orbits";
const ATTEMPT = "qhawaq.attempt";
const SNAPSHOT_FETCHED: Utc = Date.parse("2026-12-30T15:36:39Z") / 1000;
const TIMEOUT_MS = 20_000;

export interface Orbits {
  engine: Engine;
  /** The list itself, from which the worker makes its own engine. */
  text: string;
  source: "fetched" | "stored" | "snapshot";
  fetchedAt: Utc;
  /** What went wrong with the last attempt, in two or three words, and when the next one may be. */
  failure: { what: string; next: Utc | null } | null;
}

interface Stored {
  text: string;
  fetchedAt: Utc;
}

interface Attempt {
  at: Utc;
  failure: string | null;
}

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

/** False when the browser keeps nothing, as in some private windows. */
function write(key: string, value: Stored | Attempt): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export async function loadOrbits(refetchAfterHours: number): Promise<Orbits> {
  const now: Utc = Date.now() / 1000;
  const wait = refetchAfterHours * 3600;
  const last = read<Attempt>(ATTEMPT);
  // The size of the difference, so that a clock that was once set ahead does not block for ever.
  if (last && Math.abs(now - last.at) < wait) return fromHere(last.failure, last.at + wait);

  if (!write(ATTEMPT, { at: now, failure: "broken off" })) {
    return fromHere("not made, nothing stored here", null);
  }

  const { orbits, failure } = await ask(now);
  write(ATTEMPT, { at: now, failure });
  return orbits ?? fromHere(failure, now + wait);
}

async function ask(now: Utc): Promise<{ orbits?: Orbits; failure: string | null }> {
  let answer: Response;
  let text: string;
  try {
    answer = await fetch(ADDRESS, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    text = await answer.text();
  } catch {
    return { failure: "not reached" };
  }
  if (answer.status !== 200) {
    return { failure: `error ${answer.status}` };
  }
  try {
    const engine = new Engine(text); // Fails if it is not a list of elements.
    write(STORED, { text, fetchedAt: now });
    const orbits: Orbits = { engine, text, source: "fetched", fetchedAt: now, failure: null };
    return { orbits, failure: null };
  } catch {
    return { failure: "no list" };
  }
}

/** The newer of what is stored and what is built in. */
function fromHere(what: string | null, next: Utc | null): Orbits {
  const failure = what === null ? null : { what, next };
  const stored = read<Stored>(STORED);
  if (stored && stored.fetchedAt > SNAPSHOT_FETCHED) {
    try {
      const engine = new Engine(stored.text);
      const { text, fetchedAt } = stored;
      return { engine, text, source: "stored", fetchedAt, failure };
    } catch {
      // Damaged. The snapshot is there for this.
    }
  }
  const engine = new Engine(snapshot);
  return { engine, text: snapshot, source: "snapshot", fetchedAt: SNAPSHOT_FETCHED, failure };
}
