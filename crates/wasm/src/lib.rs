//! The engine for the browser. It converts types and contains no physics.
//!
//! Results cross as JSON text, written by the engine's own types. So the page gets exactly what
//! the native engine gives, and no other library is needed for the crossing.

use qhawaq_engine::earth::{Target, NOT_A_PLACE};
use qhawaq_engine::limits::PAGE_CONSTANTS;
use qhawaq_engine::orbit::Fleet;
use qhawaq_engine::search::search_fleet;
use qhawaq_engine::{reach, sun};
use wasm_bindgen::prelude::wasm_bindgen;

/// A list of satellites, ready to be asked.
#[wasm_bindgen]
pub struct Engine {
    fleet: Fleet,
}

#[wasm_bindgen]
impl Engine {
    /// Reads CelesTrak's JSON list. Fails if the text is not one, or holds no satellite.
    #[wasm_bindgen(constructor)]
    pub fn new(elements: &str) -> Result<Engine, String> {
        let fleet = Fleet::from_json(elements)?;
        if fleet.satellites.is_empty() {
            return Err("The list holds no satellite that can be read".to_owned());
        }
        Ok(Self { fleet })
    }

    /// Names, in the order that `positions` uses, as JSON.
    pub fn names(&self) -> String {
        let names: Vec<_> = self
            .fleet
            .satellites
            .iter()
            .map(|s| &s.identity.name)
            .collect();
        serde_json::json!(names).to_string()
    }

    /// Earth-fixed positions at a moment, in km: x, y, z of the first satellite, then of the
    /// next. A satellite with no position gives three NaN.
    pub fn positions(&self, utc_s: f64) -> Vec<f64> {
        self.fleet
            .satellites
            .iter()
            .flat_map(|s| match s.state(utc_s) {
                Ok(state) => [state.position.x, state.position.y, state.position.z],
                Err(_) => [f64::NAN; 3],
            })
            .collect()
    }

    /// Every satellite's opportunities for a place, or its reason for having none, as JSON.
    pub fn search(
        &self,
        latitude_deg: f64,
        longitude_deg: f64,
        height_m: f64,
        from_utc_s: f64,
        hours: f64,
    ) -> Result<String, String> {
        let target = Target::new(latitude_deg, longitude_deg, height_m);
        if !target.is_valid() {
            return Err(NOT_A_PLACE.to_owned());
        }
        let result = search_fleet(&self.fleet, &target, from_utc_s, hours);
        serde_json::to_string(&result).map_err(|e| e.to_string())
    }

    /// Latitude and longitude below every satellite in degrees and its height in km, three numbers
    /// each, in the order of `names`. A satellite with no position gives three NaN.
    pub fn ground_points(&self, utc_s: f64) -> Vec<f64> {
        self.fleet.ground_points(utc_s)
    }

    /// The same three numbers for one satellite, at `count` moments, `step_s` seconds apart.
    pub fn ground_track(
        &self,
        satellite: usize,
        from_utc_s: f64,
        step_s: f64,
        count: usize,
    ) -> Result<Vec<f64>, String> {
        self.fleet
            .ground_track(satellite, from_utc_s, step_s, count)
    }

    /// The Sun's elevation in degrees: for each latitude in turn, at every longitude.
    pub fn sun_elevations(
        &self,
        utc_s: f64,
        latitudes_deg: &[f64],
        longitudes_deg: &[f64],
    ) -> Result<Vec<f64>, String> {
        sun::elevations(utc_s, latitudes_deg, longitudes_deg)
    }

    /// The Sun's elevation at single points: latitude, longitude, latitude, longitude, and so on.
    pub fn sun_elevations_at(&self, utc_s: f64, points_deg: &[f64]) -> Result<Vec<f64>, String> {
        sun::elevations_at(utc_s, points_deg)
    }

    /// The days and nights of a place, as JSON.
    pub fn day_and_night(
        &self,
        latitude_deg: f64,
        longitude_deg: f64,
        from_utc_s: f64,
        hours: f64,
    ) -> Result<String, String> {
        let found = sun::day_and_night(latitude_deg, longitude_deg, from_utc_s, hours)?;
        serde_json::to_string(&found).map_err(|e| e.to_string())
    }

    /// The areas that one satellite can reach, as JSON. `null` where it has no position.
    pub fn reach(&self, satellite: usize, utc_s: f64) -> Result<String, String> {
        let found = reach::of_satellite(&self.fleet, satellite, utc_s)?;
        serde_json::to_string(&found).map_err(|e| e.to_string())
    }
}

/// The constants the page needs before it has a result, each with its origin, as JSON.
#[wasm_bindgen]
pub fn page_constants() -> String {
    serde_json::json!(PAGE_CONSTANTS).to_string()
}
