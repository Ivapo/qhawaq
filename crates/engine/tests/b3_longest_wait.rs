//! Gate B3: the longest wait, against a count of every second made from Skyfield's windows.
//!
//! The engine sorts the ends of its windows. Here every second of the period is asked if it lies in
//! any window of A1's reference, and the longest row of seconds that do not is the wait. The
//! reference has its windows tightened and loosened: with less open time the wait is longer, and with
//! more it is shorter. The engine's must lie between the two.
//!
//! Gate B5: it must fail when the opportunity at the end of the longest wait is left out.

mod common;

use common::{fixture, frozen_fleet, start, targets};
use qhawaq_engine::search::{longest_wait, search_fleet, Wait};
use serde_json::Value;

/// Start and length of the longest row of seconds with nothing open, and whether it touches the
/// start and the end of the period.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Count {
    start: usize,
    length: usize,
    cut: (bool, bool),
}

fn count(windows: &[(f64, f64)], seconds: usize) -> Count {
    let mut open = vec![false; seconds];
    for &(a, b) in windows {
        // The seconds whose middle lies in the window.
        let first = (a - 0.5).ceil().max(0.0) as usize;
        let after = (((b - 0.5).floor() + 1.0).max(0.0) as usize).min(seconds);
        for s in open.iter_mut().take(after).skip(first) {
            *s = true;
        }
    }
    // One open second is added after the end, so that a row that lasts to the end is closed too.
    let (mut best, mut from) = ((0, 0), 0);
    for (i, is_open) in open.into_iter().chain([true]).enumerate() {
        if is_open {
            if i - from > best.1 {
                best = (from, i - from);
            }
            from = i + 1;
        }
    }
    Count {
        start: best.0,
        length: best.1,
        cut: (best.0 == 0, best.0 + best.1 == seconds),
    }
}

/// The reference's windows over one place, of all satellites, in seconds after the start.
fn reference_windows(reference: &Value, target: usize, kind: &str) -> Vec<(f64, f64)> {
    let rows = reference["rows"].as_array().unwrap().iter();
    rows.filter(|r| r["target"].as_u64() == Some(target as u64))
        .flat_map(|r| r[kind].as_array().unwrap())
        .map(|w| match kind {
            "nominal" => (&w["start"]["time"], &w["end"]["time"]),
            _ => (&w[0], &w[1]),
        })
        .map(|(a, b)| (a.as_f64().unwrap(), b.as_f64().unwrap()))
        .collect()
}

type Windows = Vec<(f64, f64)>;

/// All 18 cases. `spoil` may change the engine's windows before the wait is worked out from them.
fn compare(spoil: &dyn Fn(Windows, Wait) -> Windows, print: bool) -> Vec<String> {
    let reference: Value = serde_json::from_str(&fixture("r1-reference.json")).unwrap();
    let fleet = frozen_fleet();
    let mut failures = vec![];
    let mut largest = 0.0_f64;
    let mut outside_nominal = 0;
    for (k, (place, target)) in targets(&reference).iter().enumerate() {
        for hours in [24.0, 48.0, 72.0] {
            let seconds = (hours * 3600.0) as usize;
            let result = search_fleet(&fleet, target, start(), hours);
            let whole = result.longest_wait.expect("the elements are fresh");
            let windows: Vec<_> = result
                .satellites
                .iter()
                .flat_map(|s| s.opportunities())
                .map(|o| (o.start.time, o.end.time))
                .collect();
            let chances = windows.len();
            let wait = longest_wait(spoil(windows, whole), result.from, result.to);

            let of = |kind| {
                let inside: Vec<_> = reference_windows(&reference, k, kind)
                    .into_iter()
                    .filter(|w| w.0 < hours * 3600.0)
                    .collect();
                count(&inside, seconds)
            };
            let [tight, nominal, loose] = ["tight", "nominal", "loose"].map(of);
            let length = wait.length_s();
            let off = (length - nominal.length as f64).abs();
            largest = largest.max(off);
            outside_nominal += usize::from(off > 1.0);
            let who = format!("{place}, {hours} h");
            if length > tight.length as f64 + 1.0 || length < loose.length as f64 - 1.0 {
                failures.push(format!(
                    "{who}: {length} s, not from {loose:?} to {tight:?}"
                ));
            }
            if (wait.start.cut, wait.end.cut) != nominal.cut {
                failures.push(format!("{who}: cuts {wait:?}, reference {nominal:?}"));
            }
            if place == "South Pole" && (length != hours * 3600.0 || wait.start.time != start()) {
                failures.push(format!("{who}: {length} s is not the whole period"));
            }
            if print {
                println!(
                    "  {who:<20} {chances:>4} chances, {:>6.0} s ({} h {:02} min), counted {} / {} / {}{}{}",
                    length,
                    length as u32 / 3600,
                    length as u32 % 3600 / 60,
                    tight.length,
                    nominal.length,
                    loose.length,
                    if wait.start.cut { ", from the start" } else { "" },
                    if wait.end.cut { ", to the end" } else { "" },
                );
            }
        }
    }
    println!(
        "  largest difference from the nominal count {largest:.2} s; over 1 s in {outside_nominal} \
         of 18; {} failures",
        failures.len()
    );
    failures
}

#[test]
fn b3_the_longest_wait_agrees_with_a_count_of_every_second() {
    println!("B3, against tightened / nominal / loosened windows:");
    let failures = compare(&|windows, _| windows, true);
    assert!(failures.is_empty(), "{failures:#?}");
}

#[test]
fn b5_leaving_out_the_chance_that_ends_the_wait_fails_b3() {
    println!("B5, without the chance at the end of the longest wait:");
    let failures = compare(
        &|mut windows, wait| {
            windows.retain(|w| w.0 != wait.end.time);
            windows
        },
        false,
    );
    assert!(!failures.is_empty());
}
