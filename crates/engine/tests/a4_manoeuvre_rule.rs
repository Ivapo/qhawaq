//! Gate A4, the manoeuvre rule: on a made-up series it must find a lasting rise, and nothing else.

mod common;

use common::manoeuvre::{lasting_rise_m, manoeuvred, semi_major_axis_km};

const DAY: f64 = 86_400.0;

/// A set every 6 h for 12 days, on an orbit that falls 10 m a day. The set used is number 16, at
/// day 4. The image is at day 7.5.
const USED: usize = 16;
const IMAGE: f64 = 7.5 * DAY;

fn falling() -> Vec<(f64, f64)> {
    (0..48)
        .map(|i| {
            let day = f64::from(i) * 0.25;
            (day * DAY, 6_920.0 - 0.010 * day)
        })
        .collect()
}

#[test]
fn finds_a_lasting_rise_of_60_m() {
    let mut sets = falling();
    for s in sets.iter_mut().filter(|s| s.0 > 6.0 * DAY) {
        s.1 += 0.060;
    }
    let rise = lasting_rise_m(&sets, USED, IMAGE);
    println!("lasting rise: {rise:?} m");
    assert!(manoeuvred(rise));
}

#[test]
fn finds_nothing_without_it() {
    let rise = lasting_rise_m(&falling(), USED, IMAGE);
    assert!(rise.is_some() && !manoeuvred(rise), "{rise:?}");
}

/// A set that is too low makes a bad prediction, and the good sets after it look like a rise.
/// The rule must not take that miss out of gate A2.
#[test]
fn one_low_set_is_not_a_manoeuvre() {
    let mut sets = falling();
    sets[USED].1 -= 0.060;
    let rise = lasting_rise_m(&sets, USED, IMAGE);
    assert!(!manoeuvred(rise), "{rise:?}");
}

#[test]
fn a_rise_outside_the_span_does_not_count() {
    // After the image, by more than the first set after it.
    let mut late = falling();
    for s in late.iter_mut().filter(|s| s.0 > IMAGE + 0.6 * DAY) {
        s.1 += 0.060;
    }
    assert!(!manoeuvred(lasting_rise_m(&late, USED, IMAGE)));
    // Before the set used: those elements already know of it.
    let mut early = falling();
    for s in early.iter_mut().filter(|s| s.0 > 3.0 * DAY) {
        s.1 += 0.060;
    }
    assert!(!manoeuvred(lasting_rise_m(&early, USED, IMAGE)));
}

#[test]
fn too_few_sets_give_no_answer() {
    assert_eq!(lasting_rise_m(&falling()[..5], 2, IMAGE), None);
}

/// Checked against the frozen list: 15.207 turns a day is an orbit about 510 km up.
#[test]
fn mean_motion_gives_the_height() {
    let a = semi_major_axis_km(15.207_123_79);
    assert!((a - 6_881.0).abs() < 5.0, "{a}");
}
