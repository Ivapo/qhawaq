// The searches. They take up to half a second, which would stop a moving map, so they run here, with
// an engine of their own: the same compiled module and the same orbits as the page's.

import { dayAndNight, Engine, type PageConstants, search, startEngine, type Utc } from "./engine";

export type Start = { module: WebAssembly.Module; orbits: string; constants: PageConstants };
export type Question = {
  id: number;
  latitude: number;
  longitude: number;
  from: Utc;
  hours: number;
};

let engine: Engine;
let constants: PageConstants;

self.onmessage = ({ data }: MessageEvent<Start | Question>) => {
  if ("module" in data) {
    startEngine(data.module);
    engine = new Engine(data.orbits);
    constants = data.constants;
    return;
  }
  const { id, latitude, longitude, from, hours } = data;
  const result = search(engine, constants, latitude, longitude, from, hours);
  const days = dayAndNight(engine, latitude, longitude, from, hours);
  self.postMessage({ id, result, days });
};
