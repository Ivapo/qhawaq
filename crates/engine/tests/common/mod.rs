//! What the tests share: the frozen list, the reference, and gate A1's comparison.
#![allow(dead_code)]

pub mod images;
pub mod manoeuvre;

use std::path::PathBuf;

use qhawaq_engine::earth::Target;
use qhawaq_engine::frames::FixedState;
use qhawaq_engine::geometry::{range_rate, view, Side};
use qhawaq_engine::orbit::{Fleet, OrbitError, Satellite};
use qhawaq_engine::search::{search, SatelliteResult};
use qhawaq_engine::time::{parse_utc, Utc};
use serde_json::Value;

pub const HOURS: f64 = 72.0;

pub fn fixture(name: &str) -> String {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../fixtures")
        .join(name);
    std::fs::read_to_string(&path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

pub fn frozen_fleet() -> Fleet {
    Fleet::from_json(&fixture("iceye-2026-12-30.json")).unwrap()
}

pub fn satellite<'a>(fleet: &'a Fleet, name: &str) -> &'a Satellite {
    fleet
        .satellites
        .iter()
        .find(|s| s.identity.name == name)
        .unwrap()
}

pub fn start() -> Utc {
    parse_utc("2026-12-30T16:00:00Z").unwrap()
}

/// What gate A1 compares with the reference: normally the engine as it is. Gate A4 builds one with
/// a fault in it and sends it through the same comparison.
pub struct Subject<'a> {
    pub state: &'a dyn Fn(&Satellite, Utc) -> Result<FixedState, OrbitError>,
    pub swap_sides: bool,
}

impl Subject<'_> {
    pub const fn engine() -> Subject<'static> {
        Subject {
            state: &|s, t| s.state(t),
            swap_sides: false,
        }
    }

    pub fn search(&self, satellite: &Satellite, target: &Target) -> SatelliteResult {
        let trajectory = |t| (self.state)(satellite, t);
        let (from, to) = (start(), start() + HOURS * 3600.0);
        search(&satellite.identity, &trajectory, target, from, to)
    }

    fn side(&self, side: Side) -> &'static str {
        match (side, self.swap_sides) {
            (Side::Left, false) | (Side::Right, true) => "left",
            _ => "right",
        }
    }

    /// The closest approach near a moment: the zero of the range rate within 30 s of it.
    fn closest_near(&self, satellite: &Satellite, target: &Target, near: Utc) -> Option<Utc> {
        let rate = |t| range_rate(&(self.state)(satellite, t).unwrap(), &target.site());
        let (mut a, mut b) = (near - 30.0, near + 30.0);
        if !(rate(a) < 0.0 && rate(b) > 0.0) {
            return None;
        }
        while b - a > 1e-5 {
            let middle = (a + b) / 2.0;
            if rate(middle) < 0.0 {
                a = middle;
            } else {
                b = middle;
            }
        }
        Some(a)
    }
}

/// The outcome of gate A1's comparison.
#[derive(Default)]
pub struct Comparison {
    pub reference_windows: usize,
    pub engine_windows: usize,
    pub failures: Vec<String>,
    /// The largest differences seen, whether or not they pass.
    pub incidence: f64,
    pub squint: f64,
    pub closest_s: f64,
    pub closest_incidence: f64,
    /// Start and end against the nominal reference windows, where the two match one to one.
    /// Not part of the gate: a grazing pass can move them by seconds.
    pub edge_s: f64,
}

pub fn targets(reference: &Value) -> Vec<(String, Target)> {
    let list = reference["targets"].as_array().unwrap();
    list.iter()
        .map(|t| {
            let f = |k: &str| t[k].as_f64().unwrap();
            let name = t["name"].as_str().unwrap().to_owned();
            (name, Target::new(f("latitude"), f("longitude"), 0.0))
        })
        .collect()
}

/// Gate A1. Nothing is exempt: every reference window and every engine window is looked at.
pub fn compare(fleet: &Fleet, reference: &Value, subject: &Subject) -> Comparison {
    const TIME: f64 = 0.1;
    let tolerance = |k: &str| reference["tolerance_deg"][k].as_f64().unwrap();
    let (d_inc, d_squint) = (tolerance("incidence"), tolerance("squint"));
    assert_eq!((d_inc, d_squint), (0.01, 0.1), "the spec's tolerances");
    assert_eq!(
        parse_utc(reference["start"].as_str().unwrap()),
        Some(start())
    );

    let mut c = Comparison::default();
    let rows = reference["rows"].as_array().unwrap();
    let empty = Value::Array(vec![]);
    let mut rows_used = 0;
    for (k, (place, target)) in targets(reference).iter().enumerate() {
        for sat in &fleet.satellites {
            let who = format!("{} over {place}", sat.identity.name);
            let row = rows.iter().find(|r| {
                r["satellite"].as_u64() == Some(sat.identity.norad_id)
                    && r["target"].as_u64() == Some(k as u64)
            });
            rows_used += usize::from(row.is_some());
            let part = |name: &str| row.map_or(&empty, |r| &r[name]).as_array().unwrap();
            let pairs = |name: &str| -> Vec<(f64, f64)> {
                part(name)
                    .iter()
                    .map(|w| (w[0].as_f64().unwrap(), w[1].as_f64().unwrap()))
                    .collect()
            };

            let result = subject.search(sat, target);
            let engine: Vec<_> = result
                .opportunities()
                .iter()
                .map(|o| (o.start.time - start(), o.end.time - start()))
                .collect();
            c.engine_windows += engine.len();

            // Tightened inside the engine's, and the engine's inside loosened.
            let inside = |a: &(f64, f64), b: &(f64, f64)| a.0 >= b.0 - TIME && a.1 <= b.1 + TIME;
            for t in pairs("tight") {
                if !engine.iter().any(|e| inside(&t, e)) {
                    c.failures
                        .push(format!("{who}: tightened {t:?} is in no engine window"));
                }
            }
            let loose = pairs("loose");
            for e in &engine {
                if !loose.iter().any(|l| inside(e, l)) {
                    c.failures
                        .push(format!("{who}: engine {e:?} is in no loosened window"));
                }
            }

            // The angles at both ends, and the closest approach, of every nominal window.
            let nominal = part("nominal");
            c.reference_windows += nominal.len();
            for (i, w) in nominal.iter().enumerate() {
                for end in ["start", "end"] {
                    let e = &w[end];
                    let time = start() + e["time"].as_f64().unwrap();
                    let v = view(&(subject.state)(sat, time).unwrap(), &target.site());
                    let inc = (v.incidence_deg - e["incidence"].as_f64().unwrap()).abs();
                    let sq = (v.squint_deg - e["squint"].as_f64().unwrap()).abs();
                    c.incidence = c.incidence.max(inc);
                    c.squint = c.squint.max(sq);
                    if inc > d_inc || sq > d_squint {
                        c.failures
                            .push(format!("{who}: {end} of {i}: incidence {inc}, squint {sq}"));
                    }
                    if subject.side(v.side) != e["side"].as_str().unwrap() {
                        c.failures.push(format!("{who}: {end} of {i}: wrong side"));
                    }
                }
                let closest = &w["closest"];
                let time = start() + closest["time"].as_f64().unwrap();
                let Some(found) = subject.closest_near(sat, target, time) else {
                    c.failures
                        .push(format!("{who}: no closest approach near {i}"));
                    continue;
                };
                let v = view(&(subject.state)(sat, found).unwrap(), &target.site());
                let inc = (v.incidence_deg - closest["incidence"].as_f64().unwrap()).abs();
                let off = (found - time).abs();
                c.closest_s = c.closest_s.max(off);
                c.closest_incidence = c.closest_incidence.max(inc);
                if off > TIME || inc > d_inc {
                    c.failures.push(format!(
                        "{who}: closest approach of {i} is {off} s and {inc} deg off"
                    ));
                }
            }
            if engine.len() == nominal.len() {
                for (e, w) in engine.iter().zip(nominal) {
                    let f = |k: &str| w[k]["time"].as_f64().unwrap();
                    c.edge_s = c
                        .edge_s
                        .max((e.0 - f("start")).abs())
                        .max((e.1 - f("end")).abs());
                }
            }
        }
    }
    assert_eq!(rows_used, rows.len(), "every row of the reference was used");
    c
}

/// Random numbers that are the same in every run (splitmix64, public domain). Good enough to pick
/// test cases, and no library for it.
pub struct Random(pub u64);

impl Random {
    /// From 0 up to 1.
    pub fn unit(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        ((z ^ (z >> 31)) >> 11) as f64 / (1u64 << 53) as f64
    }

    pub fn between(&mut self, low: f64, high: f64) -> f64 {
        low + (high - low) * self.unit()
    }

    pub fn pick<'a, T>(&mut self, list: &'a [T]) -> &'a T {
        &list[(self.unit() * list.len() as f64) as usize]
    }
}
