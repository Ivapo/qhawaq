//! The engine for the browser. It converts types and contains no physics.
//!
//! Results cross as JSON text, written by the engine's own types. So the page gets exactly what
//! the native engine gives, and no other library is needed for the crossing.

use qhawaq_engine::earth::Target;
use qhawaq_engine::limits::PAGE_CONSTANTS;
use qhawaq_engine::orbit::Fleet;
use qhawaq_engine::search::search_fleet;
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
            return Err("Latitude goes from -90 to 90, longitude from -180 to 180".to_owned());
        }
        let result = search_fleet(&self.fleet, &target, from_utc_s, hours);
        serde_json::to_string(&result).map_err(|e| e.to_string())
    }
}

/// The constants the page needs before it has a result, each with its origin, as JSON.
#[wasm_bindgen]
pub fn page_constants() -> String {
    serde_json::json!(PAGE_CONSTANTS).to_string()
}
