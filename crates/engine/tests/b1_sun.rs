//! Gate B1: is the Sun where it is? Against Skyfield with JPL's ephemeris DE421.
//! Gate B5, first fault: the same comparison must fail with the Sun 0.1 deg too far on its path.

mod common;

use common::fixture;
use qhawaq_engine::earth::Target;
use qhawaq_engine::limits::DAYLIGHT;
use qhawaq_engine::sun::{
    direction, direction_for, ecliptic_longitude_deg, elevation_deg, periods,
};
use qhawaq_engine::time::Utc;
use qhawaq_engine::vector::Vec3;
use serde_json::Value;

struct Comparison {
    cases: usize,
    largest_deg: f64,
    /// Where the largest is: UTC, latitude, longitude.
    at: [f64; 3],
    over_a_hundredth: usize,
    days: usize,
    /// Sunrise or sunset against the reference with the same limit. Not part of the gate.
    largest_s: f64,
    failures: Vec<String>,
}

fn pairs(v: &Value) -> Vec<(f64, f64)> {
    let list = v.as_array().unwrap().iter();
    list.map(|p| (p[0].as_f64().unwrap(), p[1].as_f64().unwrap()))
        .collect()
}

fn compare(sun: &dyn Fn(Utc) -> Vec3) -> Comparison {
    let reference: Value = serde_json::from_str(&fixture("sun-reference.json")).unwrap();
    let tolerance = reference["tolerance_deg"].as_f64().unwrap();
    assert_eq!(tolerance, 0.02, "the spec's tolerance");
    assert_eq!(reference["limit_deg"].as_f64(), Some(DAYLIGHT.value()));
    let hours = reference["hours"].as_f64().unwrap();

    let mut c = Comparison {
        cases: 0,
        largest_deg: 0.0,
        at: [0.0; 3],
        over_a_hundredth: 0,
        days: 0,
        largest_s: 0.0,
        failures: vec![],
    };
    for case in reference["cases"].as_array().unwrap() {
        let [utc, latitude, longitude, expected] = [0, 1, 2, 3].map(|i| case[i].as_f64().unwrap());
        let off = (elevation_deg(sun(utc), latitude, longitude) - expected).abs();
        c.cases += 1;
        c.over_a_hundredth += usize::from(off > 0.01);
        if off > c.largest_deg {
            (c.largest_deg, c.at) = (off, [utc, latitude, longitude]);
        }
        if off > tolerance {
            c.failures
                .push(format!("{utc} at {latitude}, {longitude}: {off} deg off"));
        }
    }

    for p in reference["periods"].as_array().unwrap() {
        let f = |k: &str| p[k].as_f64().unwrap();
        let (from, place) = (f("start"), Target::new(f("latitude"), f("longitude"), 0.0));
        let who = format!("{} from {from}", p["place"].as_str().unwrap());
        let engine: Vec<_> = periods(sun, &place, from, from + hours * 3600.0)
            .iter()
            .filter(|p| p.day)
            .map(|p| (p.start.time - from, p.end.time - from))
            .collect();
        c.days += engine.len();
        let inside = |a: &(f64, f64), b: &(f64, f64)| a.0 >= b.0 && a.1 <= b.1;
        for day in pairs(&p["raised"]) {
            if !engine.iter().any(|e| inside(&day, e)) {
                c.failures
                    .push(format!("{who}: {day:?} is in no engine day"));
            }
        }
        let lowered = pairs(&p["lowered"]);
        for e in &engine {
            if !lowered.iter().any(|day| inside(e, day)) {
                c.failures
                    .push(format!("{who}: engine day {e:?} is in none"));
            }
        }
        let same = pairs(&p["days"]);
        if same.len() == engine.len()
            && !["Longyearbyen", "South Pole"].contains(&p["place"].as_str().unwrap())
        {
            for (a, b) in same.iter().zip(&engine) {
                c.largest_s = c.largest_s.max((a.0 - b.0).abs()).max((a.1 - b.1).abs());
            }
        }
    }
    c
}

fn report(name: &str, c: &Comparison) {
    println!(
        "{name}: {} cases, largest {:.4} deg (UTC {}, {}, {}), {} over 0.01 deg\n  {} days, \
         {} failures. Sunrise and sunset away from the poles (not in the gate): within {:.1} s",
        c.cases,
        c.largest_deg,
        c.at[0],
        c.at[1],
        c.at[2],
        c.over_a_hundredth,
        c.days,
        c.failures.len(),
        c.largest_s,
    );
}

#[test]
fn b1_the_sun_is_where_skyfield_puts_it() {
    let c = compare(&direction);
    report("B1", &c);
    assert_eq!(c.cases, 2_000);
    assert!(c.days > 24, "the periods hold days");
    assert!(c.failures.is_empty(), "{:#?}", c.failures);
}

/// A tenth of a degree along its path is 2.4 hours of its yearly way, and five times the tolerance.
#[test]
fn b5_a_sun_too_far_along_its_path_fails_b1() {
    let c = compare(&|t| direction_for(ecliptic_longitude_deg(t) + 0.1, t));
    report("B5, the Sun 0.1 deg on", &c);
    assert!(!c.failures.is_empty());
}
