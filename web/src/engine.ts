// The engine's answers, as they cross from WebAssembly. The Rust types in crates/engine are the
// original: `search.rs`, `sourced.rs` and `orbit.rs`. Nothing is worked out here.

import start, { Engine, page_constants } from "../../crates/wasm/pkg/qhawaq_wasm.js";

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
  satellites: SatelliteResult[];
  unreadable: { name: string; error: string }[];
}

export interface PageConstants {
  search_length: Sourced;
  refetch_after: Sourced;
  elements_age_max: Sourced;
  target_height: Sourced;
}

/** Loads the WebAssembly, once, and gives the constants the page needs. */
export async function loadEngine(): Promise<PageConstants> {
  await start();
  return JSON.parse(page_constants());
}

export function search(
  engine: Engine,
  constants: PageConstants,
  latitude: number,
  longitude: number,
  from: Utc,
): FleetResult {
  performance.mark("search-start");
  const text = engine.search(
    latitude,
    longitude,
    constants.target_height.value,
    from,
    constants.search_length.value,
  );
  const result = JSON.parse(text) as FleetResult;
  performance.measure("search", "search-start");
  return result;
}
