// The page's side of the worker.

import type { DayAndNight, FleetResult, PageConstants, Utc } from "./engine";
import type { Question, Start } from "./worker";

export interface Reply {
  result: FleetResult;
  days: DayAndNight;
}

export type Ask = (latitude: number, longitude: number, from: Utc, hours: number) => Promise<Reply>;

export function startWorker(module: WebAssembly.Module, orbits: string, constants: PageConstants): Ask {
  const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  const waiting = new Map<number, (reply: Reply) => void>();
  let last = 0;
  worker.onmessage = ({ data }: MessageEvent<Reply & { id: number }>) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  worker.postMessage({ module, orbits, constants } satisfies Start);
  return (latitude, longitude, from, hours) =>
    new Promise((resolve) => {
      const id = ++last;
      waiting.set(id, resolve);
      worker.postMessage({ id, latitude, longitude, from, hours } satisfies Question);
    });
}
