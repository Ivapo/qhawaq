//! Gate A1: is the calculation right? Against Skyfield, on the frozen list, six places, 72 h.
//! Gate A4, first two faults: the same comparison must fail when the engine is wrong.

mod common;

use common::{compare, fixture, frozen_fleet, start, Comparison, Subject};
use qhawaq_engine::frames::rotate;
use qhawaq_engine::time::{sidereal_angle, sidereal_rate};

fn run(subject: &Subject) -> Comparison {
    let reference = serde_json::from_str(&fixture("r1-reference.json")).unwrap();
    compare(&frozen_fleet(), &reference, subject)
}

fn report(name: &str, c: &Comparison) {
    println!(
        "{name}: {} reference windows, {} engine windows, {} failures\n  largest difference at \
         the ends: incidence {:.4} deg, squint {:.4} deg\n  at the closest approach: {:.4} s, \
         {:.4} deg\n  start or end, where the windows pair up (not in the gate): {:.3} s",
        c.reference_windows,
        c.engine_windows,
        c.failures.len(),
        c.incidence,
        c.squint,
        c.closest_s,
        c.closest_incidence,
        c.edge_s,
    );
}

#[test]
fn a1_every_window_agrees_with_skyfield() {
    let c = run(&Subject::engine());
    report("A1", &c);
    assert!(c.reference_windows > 1000, "the reference is not empty");
    assert!(c.failures.is_empty(), "{:#?}", c.failures);
}

/// The Earth turns 0.1% too fast from the start of the period on. After a day it is 0.36 deg
/// ahead, or 40 km at the equator.
#[test]
fn a4_a_wrong_sidereal_rate_fails_a1() {
    let c = run(&Subject {
        state: &|s, t| {
            let rate = sidereal_rate(t);
            let angle = sidereal_angle(t) + 0.001 * rate * (t - start());
            Ok(rotate(s.teme_state(t)?, angle, rate * 1.001))
        },
        swap_sides: false,
    });
    report("A4, sidereal rate", &c);
    assert!(!c.failures.is_empty());
}

#[test]
fn a4_swapped_sides_fail_a1() {
    let c = run(&Subject {
        swap_sides: true,
        ..Subject::engine()
    });
    report("A4, sides swapped", &c);
    assert!(!c.failures.is_empty());
}
