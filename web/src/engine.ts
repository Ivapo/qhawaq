// The engine's answers, as they cross from WebAssembly. The Rust types in crates/engine are the
// original: `search.rs`, `sourced.rs`, `orbit.rs`, `sun.rs`, `reach.rs`, `time.rs` and `limits.rs`.
// Nothing is worked out here.

import { Engine, initSync, page_constants } from "../../crates/wasm/pkg/qhawaq_wasm.js";
import address from "../../crates/wasm/pkg/qhawaq_wasm_bg.wasm?url";

export { Engine };

/** Seconds since 1970, UTC. */
export type Utc = number;
export type Vector = [number, number, number];

export type Origin =
  | { kind: "published"; source: string; url: string }
  | { kind: "measured"; data: string }
  | { kind: "assumed"; reason: string };

export interface Sourced {
  value: number;
  unit: string;
  origin: Origin;
  assumed_part: string | null;
}

export interface Check {
  quantity: string;
  measured: number;
  rule: "at_least" | "at_most";
  limit: Sourced;
  passed: boolean;
}

export interface Moment {
  time: Utc;
  satellite_position_km: Vector;
  satellite_velocity_km_s: Vector;
  target_position_km: Vector;
  vertical: Vector;
  line_of_sight: Vector;
  distance_km: number;
  incidence_deg: number;
  squint_deg: number;
  side: "left" | "right";
  elements_epoch: Utc;
  elements_age_days: number;
}

export interface Edge {
  time: Utc;
  cut: boolean;
}

/** How far off the times can be. */
export type TimingError =
  | {
      kind: "measured";
      spread: { error: Sourced; images: number };
      sets_from_hours: number;
      low: boolean;
      split: Sourced;
    }
  | { kind: "not_measured"; lowest_tested: Sourced };

export interface Opportunity {
  start: Edge;
  end: Edge;
  length_s: number;
  shown: Moment;
  limits: [Check, Check, Check];
  quality: [Check, Check];
  in_quality_range: boolean;
  closest_approach: { time: Utc; distance_km: number; incidence_deg: number } | null;
  timing: TimingError;
  /** The Sun's elevation at `start`. Passed means by day. */
  daylight: Check;
  /** At the moment shown: the point below the satellite, and how far it is from there to the place. */
  ground: {
    latitude_deg: number;
    longitude_deg: number;
    height_km: number;
    distance_km: number;
    radius: Sourced;
  };
  /** The mark "~": the error of the times is over 30 s, or not measured. */
  less_sure: boolean;
}

export type Reason =
  | { kind: "orbit_model_fails"; error: string; age_days: number }
  | { kind: "elements_too_old"; age: Check }
  | {
      kind: "never_rises";
      elevation: Check;
      at: Moment;
      inclination_deg: number;
      target_latitude_deg: number;
    }
  | { kind: "too_far_to_the_side"; incidence: Check; at: Moment }
  | {
      kind: "squint_beyond_limit";
      squint: { check: Check; at: Moment } | null;
      least_incidence: Check;
      least_incidence_time: Utc;
    };

export type Stop =
  | { kind: "end_of_period" }
  | { kind: "elements_age_out"; age: Check }
  | { kind: "orbit_model_fails"; error: string };

export interface SatelliteResult {
  satellite: { name: string; norad_id: number; epoch: Utc; inclination_deg: number };
  elements_age_days: number;
  searched_to: Utc;
  stopped_by: Stop;
  outcome: { kind: "opportunities"; list: Opportunity[] } | { kind: "none"; reason: Reason };
}

export interface FleetResult {
  target: { latitude_deg: number; longitude_deg: number; height_m: number };
  from: Utc;
  to: Utc;
  all_too_old: boolean;
  /** The longest time with no opportunity open. `null` when `all_too_old`. */
  longest_wait: { start: Edge; end: Edge; length_s: number } | null;
  satellites: SatelliteResult[];
  unreadable: { name: string; error: string }[];
}

export interface PageConstants {
  search_length: Sourced;
  refetch_after: Sourced;
  elements_age_max: Sourced;
  target_height: Sourced;
  daylight_limit: Sourced;
  /** 24, 48 and 72 h. */
  periods: Sourced[];
  less_sure_over: Sourced;
  orbits_old_after: Sourced;
}

export interface DayAndNight {
  limit: Sourced;
  /** In order, with no gap. The first start and the last end are cut. */
  periods: { day: boolean; start: Edge; end: Edge }[];
}

export type Corner = [latitude: number, longitude: number];

/** Closed outlines: the last corner joins the first. `null` when one holds a pole, and when the
 * elements are too old. Longitudes run on from the satellite's own, so they can pass 180. */
export interface Area {
  left: Corner[] | null;
  right: Corner[] | null;
}

export interface Reach {
  time: Utc;
  elements_age: Check;
  height_km: number;
  /** From the point below the satellite, straight out to the right, along the ground. */
  nearest_km: number;
  farthest_km: number;
  radius: Sourced;
  limits: { allowed: [Sourced, Sourced]; good: [Sourced, Sourced]; squint: Sourced };
  allowed: Area;
  good: Area;
}

/** Loads and compiles the WebAssembly, once. The worker is handed the compiled module. */
export async function loadEngine(): Promise<{ module: WebAssembly.Module; constants: PageConstants }> {
  const answer = await fetch(address);
  if (!answer.ok) throw new Error(`the engine did not load (${answer.status})`);
  const module = await WebAssembly.compile(await answer.arrayBuffer());
  startEngine(module);
  return { module, constants: JSON.parse(page_constants()) };
}

export function startEngine(module: WebAssembly.Module) {
  initSync({ module });
}

/** Takes up to half a second for 72 h: the page asks its worker for it. */
export function search(
  engine: Engine,
  constants: PageConstants,
  latitude: number,
  longitude: number,
  from: Utc,
  hours: number,
): FleetResult {
  return JSON.parse(engine.search(latitude, longitude, constants.target_height.value, from, hours));
}

// `ground_points`, `ground_track`, `sun_elevations` and `sun_elevations_at` give a Float64Array and are
// called on `Engine` itself. These two give JSON.

export function dayAndNight(
  engine: Engine,
  latitude: number,
  longitude: number,
  from: Utc,
  hours: number,
): DayAndNight {
  return JSON.parse(engine.day_and_night(latitude, longitude, from, hours));
}

/** `satellite` is its place in `names`. `null` where it has no position. */
export function reach(engine: Engine, satellite: number, utc: Utc): Reach | null {
  return JSON.parse(engine.reach(satellite, utc));
}
