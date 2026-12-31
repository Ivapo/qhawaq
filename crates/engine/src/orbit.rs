//! Where a satellite is at a given moment.
//!
//! The one part of the physics that is not written here. Public orbits are not positions: they
//! are *mean elements*, six numbers that describe an averaged orbit, plus one for drag. Only the
//! recipe that averaged them, SGP4, can turn them back into a position. It is some hundred terms
//! long, for the Earth's uneven gravity and the thin air, and any other recipe gives a wrong
//! answer with the right-looking numbers. So it comes from the `sgp4` crate.
//!
//! One choice matters. The elements were fitted with the gravity constants of 1972 (WGS72), so
//! they must be read with those, not with the better modern ones. The crate's plain
//! `from_elements` uses the modern ones, and drifts up to 0.17 km away in 72 h.

use std::fmt;

use serde::Serialize;

use crate::earth::GroundPoint;
use crate::frames::{to_earth_fixed, FixedState, TemeState};
use crate::limits::ELEMENTS_AGE_MAX;
use crate::sourced::Check;
use crate::time::{Utc, SECONDS_PER_DAY};
use crate::vector::Vec3;

/// Why there is no position.
#[derive(Clone, Debug, PartialEq)]
pub enum OrbitError {
    /// The recipe refused the elements, or broke down at this moment.
    Model(String),
    /// It gave a position under the ground, so the satellite has come down by then. The `sgp4`
    /// crate does not look for this. The reference SGP4 code does, and calls it error 6.
    BelowGround { radius_km: f64 },
}

impl fmt::Display for OrbitError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Model(text) => write!(f, "{text}"),
            Self::BelowGround { radius_km } => write!(
                f,
                "The orbit model puts the satellite below the ground, {radius_km:.0} km from the \
                 Earth's centre"
            ),
        }
    }
}

impl Serialize for OrbitError {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(self)
    }
}

/// What a result says about the satellite and its elements.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Identity {
    pub name: String,
    pub norad_id: u64,
    /// The moment the elements describe. Predictions get worse as they move away from it.
    pub epoch: Utc,
    pub inclination_deg: f64,
}

impl Identity {
    /// Age of the elements at a moment, in days.
    pub fn age_days(&self, utc: Utc) -> f64 {
        (utc - self.epoch) / SECONDS_PER_DAY
    }

    /// That age against its limit.
    pub fn age_check(&self, utc: Utc) -> Check {
        Check::at_most("age of the elements", self.age_days(utc), ELEMENTS_AGE_MAX)
    }
}

/// A satellite: who it is, and its orbit made ready to use.
pub struct Satellite {
    pub identity: Identity,
    model: Result<sgp4::Constants, OrbitError>,
}

impl Satellite {
    pub fn new(elements: &sgp4::Elements) -> Self {
        let epoch = elements.datetime.and_utc();
        Self {
            identity: Identity {
                name: elements
                    .object_name
                    .clone()
                    .unwrap_or_else(|| format!("Object {}", elements.norad_id)),
                norad_id: elements.norad_id,
                epoch: epoch.timestamp() as f64 + f64::from(epoch.timestamp_subsec_nanos()) / 1e9,
                inclination_deg: elements.inclination,
            },
            model: sgp4::Constants::from_elements_afspc_compatibility_mode(elements)
                .map_err(|e| OrbitError::Model(e.to_string())),
        }
    }

    /// Position and velocity in TEME.
    pub fn teme_state(&self, utc: Utc) -> Result<TemeState, OrbitError> {
        let model = self.model.as_ref().map_err(Clone::clone)?;
        let minutes = sgp4::MinutesSinceEpoch((utc - self.identity.epoch) / 60.0);
        let p = model
            .propagate(minutes)
            .map_err(|e| OrbitError::Model(e.to_string()))?;
        let [x, y, z] = p.position;
        let position = Vec3::new(x, y, z);
        let radius_km = position.length();
        if radius_km < sgp4::WGS72.ae {
            return Err(OrbitError::BelowGround { radius_km });
        }
        let [vx, vy, vz] = p.velocity;
        Ok(TemeState {
            position,
            velocity: Vec3::new(vx, vy, vz),
        })
    }

    /// Position and velocity as seen from the turning Earth.
    pub fn state(&self, utc: Utc) -> Result<FixedState, OrbitError> {
        Ok(to_earth_fixed(self.teme_state(utc)?, utc))
    }

    /// The point of the ground straight below it, and its height.
    pub fn ground_point(&self, utc: Utc) -> Result<GroundPoint, OrbitError> {
        Ok(GroundPoint::below(self.state(utc)?.position))
    }

    /// The same as three numbers, or three NaN where there is no position.
    fn ground_numbers(&self, utc: Utc) -> [f64; 3] {
        match self.ground_point(utc) {
            Ok(p) => [p.latitude_deg, p.longitude_deg, p.height_km],
            Err(_) => [f64::NAN; 3],
        }
    }
}

/// A list of satellites, and the records in it that could not be read.
pub struct Fleet {
    pub satellites: Vec<Satellite>,
    pub unreadable: Vec<Unreadable>,
}

/// A record that is not a set of elements at all, so it has no epoch and no orbit.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Unreadable {
    pub name: String,
    pub error: String,
}

impl Fleet {
    /// Reads CelesTrak's JSON list (orbit mean-elements messages, OMM). One bad record is set
    /// aside and does not lose the others. Text that is not a list is an error.
    pub fn from_json(text: &str) -> Result<Self, String> {
        let records: Vec<serde_json::Value> =
            serde_json::from_str(text).map_err(|e| format!("Not a list of elements: {e}"))?;
        let mut fleet = Self {
            satellites: Vec::with_capacity(records.len()),
            unreadable: Vec::new(),
        };
        for record in records {
            let name = record["OBJECT_NAME"]
                .as_str()
                .unwrap_or("unnamed")
                .to_owned();
            match serde_json::from_value::<sgp4::Elements>(record) {
                Ok(elements) => fleet.satellites.push(Satellite::new(&elements)),
                Err(e) => fleet.unreadable.push(Unreadable {
                    name,
                    error: e.to_string(),
                }),
            }
        }
        Ok(fleet)
    }

    /// One satellite, by its place in the list.
    pub fn satellite(&self, index: usize) -> Result<&Satellite, String> {
        self.satellites
            .get(index)
            .ok_or_else(|| format!("There is no satellite number {index} in the list"))
    }

    /// Latitude, longitude and height in km below every satellite, one after the other. NaN where
    /// a satellite has no position.
    pub fn ground_points(&self, utc: Utc) -> Vec<f64> {
        self.satellites
            .iter()
            .flat_map(|s| s.ground_numbers(utc))
            .collect()
    }

    /// The same three numbers for one satellite, at `count` moments, `step_s` seconds apart.
    pub fn ground_track(
        &self,
        satellite: usize,
        from: Utc,
        step_s: f64,
        count: usize,
    ) -> Result<Vec<f64>, String> {
        let satellite = self.satellite(satellite)?;
        Ok((0..count)
            .flat_map(|i| satellite.ground_numbers(from + i as f64 * step_s))
            .collect())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::time::parse_utc;

    const ONE: &str = r#"{"OBJECT_NAME":"ICEYE-X2","OBJECT_ID":"2018-099AU",
        "EPOCH":"2026-12-30T07:28:07.639392","MEAN_MOTION":15.20712379,"ECCENTRICITY":0.00091619,
        "INCLINATION":97.4098,"RA_OF_ASC_NODE":54.7519,"ARG_OF_PERICENTER":347.0439,
        "MEAN_ANOMALY":13.056,"EPHEMERIS_TYPE":0,"CLASSIFICATION_TYPE":"U","NORAD_CAT_ID":43800,
        "ELEMENT_SET_NO":999,"REV_AT_EPOCH":44259,"BSTAR":0.00039907791,
        "MEAN_MOTION_DOT":8.719e-5,"MEAN_MOTION_DDOT":0}"#;

    #[test]
    fn a_satellite_is_where_a_low_orbit_is() {
        let fleet = Fleet::from_json(&format!("[{ONE}]")).unwrap();
        let sat = &fleet.satellites[0];
        // The epoch read by the crate and by the calendar of `time.rs` are the same moment.
        let epoch = parse_utc("2026-12-30T07:28:07.639392").unwrap();
        assert!((sat.identity.epoch - epoch).abs() < 1e-6);
        let state = sat.teme_state(epoch).unwrap();
        let height = state.position.length() - 6_371.0;
        assert!((400.0..700.0).contains(&height), "{height}");
        assert!((7.4..7.8).contains(&state.velocity.length()));
    }

    #[test]
    fn a_bad_record_does_not_lose_the_others() {
        let text = format!(r#"[{{"OBJECT_NAME":"BROKEN"}},{ONE}]"#);
        let fleet = Fleet::from_json(&text).unwrap();
        assert_eq!(fleet.satellites.len(), 1);
        assert_eq!(fleet.unreadable[0].name, "BROKEN");
        assert!(Fleet::from_json("No GP data found").is_err());
    }
}
