//! Gate B4: the engine still gives the chances and the reasons that Phase 1 gave.
//!
//! `fixtures/phase1-record.json` was written by the engine of commit ebdb1f6, before Phase 2
//! changed anything. Same number, same order, same reasons, within 1 ms and 1e-6 deg.

mod common;

use common::{fixture, frozen_fleet, start, targets, HOURS};
use qhawaq_engine::search::{search_fleet, Outcome};
use serde_json::{json, Value};

const MILLISECOND: f64 = 1e-3;
const MICRODEGREE: f64 = 1e-6;

/// The largest differences seen.
#[derive(Default)]
struct Largest {
    time: f64,
    other: f64,
}

impl Largest {
    fn time(&mut self, who: &str, a: f64, b: f64) {
        let off = (a - b).abs();
        self.time = self.time.max(off);
        assert!(off <= MILLISECOND, "{who}: {a} and {b}, {off} s apart");
    }

    fn other(&mut self, who: &str, a: f64, b: f64) {
        let off = (a - b).abs();
        self.other = self.other.max(off);
        assert!(off <= MICRODEGREE, "{who}: {a} and {b}, {off} apart");
    }

    /// Everything that the record says about a reason must be in the engine's, and be the same.
    fn reason(&mut self, who: &str, key: &str, recorded: &Value, engine: &Value) {
        let is_time = ["time", "elements_epoch", "least_incidence_time"].contains(&key);
        match recorded {
            Value::Object(fields) => {
                for (k, v) in fields {
                    self.reason(&format!("{who}.{k}"), k, v, &engine[k]);
                }
            }
            Value::Number(n) => {
                let (a, b) = (n.as_f64().unwrap(), engine.as_f64().expect(who));
                if is_time {
                    self.time(who, a, b);
                } else {
                    self.other(who, a, b);
                }
            }
            _ => assert_eq!(recorded, engine, "{who}"),
        }
    }
}

#[test]
fn b4_the_same_chances_and_reasons_as_phase_1() {
    let record: Value = serde_json::from_str(&fixture("phase1-record.json")).unwrap();
    let fleet = frozen_fleet();
    let mut rows = record["rows"].as_array().unwrap().iter();
    let mut largest = Largest::default();
    let (mut chances, mut reasons) = (0, 0);

    for (i, (place, target)) in targets(&record).iter().enumerate() {
        let result = search_fleet(&fleet, target, start(), HOURS);
        for r in &result.satellites {
            let who = format!("{} over {place}", r.satellite.name);
            let row = rows.next().expect("a row for every satellite and place");
            assert_eq!(row["target"], json!(i), "{who}");
            assert_eq!(row["satellite"], json!(r.satellite.norad_id), "{who}");
            match &r.outcome {
                Outcome::None { reason } => {
                    reasons += 1;
                    let engine = serde_json::to_value(reason).unwrap();
                    assert!(row["reason"].is_object(), "{who}: had chances");
                    largest.reason(&who, "", &row["reason"], &engine);
                }
                Outcome::Opportunities { list } => {
                    let recorded = row["chances"].as_array().expect(&who);
                    assert_eq!(recorded.len(), list.len(), "{who}: number of chances");
                    for (c, o) in recorded.iter().zip(list) {
                        chances += 1;
                        let n = |k: usize| c[k].as_f64().unwrap();
                        largest.time(&who, n(0), o.start.time);
                        largest.time(&who, n(2), o.end.time);
                        largest.time(&who, n(4), o.shown.time);
                        largest.other(&who, n(5), o.shown.incidence_deg);
                        largest.other(&who, n(6), o.shown.squint_deg);
                        assert_eq!(c[1], json!(o.start.cut), "{who}");
                        assert_eq!(c[3], json!(o.end.cut), "{who}");
                        assert_eq!(c[7], json!(o.shown.side), "{who}");
                    }
                }
            }
        }
    }
    assert!(rows.next().is_none(), "and no row is left over");
    assert_eq!(record["count"]["chances"], json!(chances));
    assert_eq!(record["count"]["reasons"], json!(reasons));
    println!(
        "B4: {chances} chances and {reasons} reasons, the same as Phase 1's. Largest difference \
         {:.1e} s, {:.1e} deg or other unit",
        largest.time, largest.other
    );
}
