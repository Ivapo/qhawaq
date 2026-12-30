//! Gate A5: every reason has a case that causes it, opportunities are cut and marked where the
//! search begins or stops, and every result agrees with the working it carries.

mod common;

use common::{fixture, frozen_fleet, satellite, start, targets, HOURS};
use qhawaq_engine::earth::{rough_height_km, Target};
use qhawaq_engine::geometry::{angle_between, view};
use qhawaq_engine::limits::{timing_error, TimingError};
use qhawaq_engine::orbit::{Fleet, OrbitError, Satellite};
use qhawaq_engine::search::{
    search, search_fleet, search_satellite, Opportunity, Outcome, Reason, SatelliteResult, Stop,
};
use qhawaq_engine::time::Utc;

const HELSINKI: Target = Target {
    latitude_deg: 60.17,
    longitude_deg: 24.94,
    height_m: 0.0,
};
const MINUTE: f64 = 60.0;
const DAY: f64 = 86_400.0;

fn reason(result: &SatelliteResult) -> &Reason {
    match &result.outcome {
        Outcome::None { reason } => reason,
        Outcome::Opportunities { list } => panic!("{} opportunities", list.len()),
    }
}

/// The frozen record of one satellite with some fields changed.
fn altered(name: &str, change: impl Fn(&mut serde_json::Value)) -> Fleet {
    let mut all: Vec<serde_json::Value> =
        serde_json::from_str(&fixture("iceye-2026-12-30.json")).unwrap();
    all.retain(|r| r["OBJECT_NAME"] == name);
    change(&mut all[0]);
    Fleet::from_json(&serde_json::to_string(&all).unwrap()).unwrap()
}

/// The point on the ground straight under a satellite. Its direction from the Earth's centre gives
/// the longitude, and the latitude to within 0.2 deg. The rest is found by trying.
fn below(sat: &Satellite, t: Utc) -> Target {
    let state = sat.state(t).unwrap();
    let p = state.position;
    let longitude = p.y.atan2(p.x).to_degrees();
    let near = p.z.atan2(p.x.hypot(p.y)).to_degrees();
    let place = |i: i32| Target::new(near + f64::from(i) * 1e-4, longitude, 0.0);
    let incidence = |i: &i32| view(&state, &place(*i).site()).incidence_deg;
    let best = (-2500..=2500).min_by(|a, b| incidence(a).total_cmp(&incidence(b)));
    place(best.unwrap())
}

// ---- One test for each reason of the spec's §2.7 ----

#[test]
fn reason_1_the_orbit_model_fails() {
    // An orbit cannot have an eccentricity of 1.5: that is not a closed path.
    let fleet = altered("ICEYE-X44", |r| r["ECCENTRICITY"] = 1.5.into());
    let r = search_satellite(&fleet.satellites[0], &HELSINKI, start(), start() + DAY);
    let Reason::OrbitModelFails { error, age_days } = reason(&r) else {
        panic!("{:?}", reason(&r))
    };
    assert!(error.to_string().contains("eccentricity"), "{error}");
    assert!((0.0..2.0).contains(age_days));
    assert_eq!(r.searched_to, start());
}

#[test]
fn reason_2_the_elements_are_too_old() {
    let fleet = frozen_fleet();
    let sat = satellite(&fleet, "ICEYE-X44");
    let from = sat.identity.epoch + 7.5 * DAY;
    let r = search_satellite(sat, &HELSINKI, from, from + DAY);
    let Reason::ElementsTooOld { age } = reason(&r) else {
        panic!("{:?}", reason(&r))
    };
    assert!((age.measured - 7.5).abs() < 1e-6 && age.limit.value() == 7.0);
    assert!(!age.passed());
    // With every satellite past the limit, the whole answer says so.
    let all = search_fleet(&fleet, &HELSINKI, start() + 30.0 * DAY, HOURS);
    assert!(all.all_too_old);
    assert!(!search_fleet(&fleet, &HELSINKI, start(), 1.0).all_too_old);
}

#[test]
fn reason_3_it_never_rises() {
    // An orbit tilted 53 deg goes no farther north than 53 deg. Longyearbyen is at 78.
    let longyearbyen = Target::new(78.2, 15.6, 0.0);
    let fleet = frozen_fleet();
    let tilted: Vec<_> = fleet
        .satellites
        .iter()
        .filter(|s| s.identity.inclination_deg < 60.0)
        .collect();
    assert_eq!(tilted.len(), 12, "the spec's twelve");
    for sat in tilted {
        let r = search_satellite(sat, &longyearbyen, start(), start() + 3.0 * DAY);
        let Reason::NeverRises { elevation, .. } = reason(&r) else {
            panic!("{:?}", reason(&r))
        };
        assert!(elevation.measured < 0.0 && !elevation.passed());
    }
}

#[test]
fn reason_4_it_is_always_too_far_to_the_side() {
    // Orbits tilted 97.7 deg turn back 7.7 deg from the pole, too far for a look at it.
    let fleet = frozen_fleet();
    let sat = satellite(&fleet, "ICEYE-X44");
    let pole = Target::new(-90.0, 0.0, 0.0);
    let r = search_satellite(sat, &pole, start(), start() + 3.0 * DAY);
    let Reason::TooFarToTheSide { incidence, at } = reason(&r) else {
        panic!("{:?}", reason(&r))
    };
    assert!(incidence.measured > 45.0 && !incidence.passed());
    assert_eq!(incidence.measured, at.incidence_deg);
}

#[test]
fn reason_5_a_pass_overhead_is_beyond_the_squint_limit() {
    let fleet = frozen_fleet();
    let sat = satellite(&fleet, "ICEYE-X44");
    let t = start() + 5_000.0;
    let r = search_satellite(sat, &below(sat, t), t - 10.0 * MINUTE, t + 10.0 * MINUTE);
    let Reason::SquintBeyondLimit {
        squint,
        least_incidence,
        least_incidence_time,
    } = reason(&r)
    else {
        panic!("{:?}", reason(&r))
    };
    let squint = squint.unwrap();
    assert!(squint.check.measured > 45.0 && !squint.check.passed());
    assert!((5.0..=45.0).contains(&squint.at.incidence_deg));
    assert!(least_incidence.measured < 1.0 && !least_incidence.passed());
    assert!((least_incidence_time - t).abs() < 1.0);
}

/// The same reason with nothing steep about it: the period begins when an ordinary pass is
/// nearly over, and the target is already too far behind.
#[test]
fn reason_5_also_covers_a_period_that_begins_late() {
    let fleet = frozen_fleet();
    let (sat, o) = known();
    let sat = satellite(&fleet, &sat);
    let r = search_satellite(sat, &HELSINKI, o.end.time + 1.0, o.end.time + 10.0 * MINUTE);
    let Reason::SquintBeyondLimit {
        squint,
        least_incidence,
        ..
    } = reason(&r)
    else {
        panic!("{:?}", reason(&r))
    };
    assert!(squint.unwrap().at.squint_deg < -45.0, "behind");
    assert!(
        least_incidence.passed(),
        "never too steep in the part searched"
    );
}

// ---- Opportunities cut by the period ----

/// An ordinary opportunity over Helsinki that ends at the squint limit, not at the flattest
/// look, so that the target is still near when it is over.
fn known() -> (String, Opportunity) {
    let fleet = frozen_fleet();
    for sat in &fleet.satellites {
        let r = search_satellite(sat, &HELSINKI, start(), start() + 2.0 * DAY);
        for o in r.opportunities() {
            let end = view(&sat.state(o.end.time).unwrap(), &HELSINKI.site());
            let start_ = view(&sat.state(o.start.time).unwrap(), &HELSINKI.site());
            let whole = !o.start.cut && !o.end.cut && o.length_s() > 30.0;
            if whole && end.squint_deg < -44.99 && start_.squint_deg > 44.99 {
                return (sat.identity.name.clone(), o.clone());
            }
        }
    }
    panic!("no such opportunity")
}

#[test]
fn a_search_that_starts_in_the_middle_marks_the_cut() {
    let fleet = frozen_fleet();
    let (name, whole) = known();
    let sat = satellite(&fleet, &name);
    let closest = whole.closest_approach.unwrap();
    // Once before the closest approach, and once when it is past.
    for from in [closest.time - 5.0, closest.time + 5.0] {
        let r = search_satellite(sat, &HELSINKI, from, from + DAY);
        let o = &r.opportunities()[0];
        assert!(o.start.cut && !o.end.cut);
        assert_eq!(o.start.time, from);
        assert!((o.end.time - whole.end.time).abs() < 1e-3);
        let found = o.closest_approach.unwrap();
        assert!((found.time - closest.time).abs() < 1e-3);
        assert!(o.shown.time >= from);
    }
}

#[test]
fn a_search_that_ends_in_the_middle_marks_the_cut() {
    let fleet = frozen_fleet();
    let (name, whole) = known();
    let sat = satellite(&fleet, &name);
    let to = whole.closest_approach.unwrap().time - 5.0;
    let r = search_satellite(sat, &HELSINKI, whole.start.time - 100.0, to);
    let o = r.opportunities().last().unwrap();
    assert!(!o.start.cut && o.end.cut);
    assert_eq!(o.end.time, to);
    assert!((o.start.time - whole.start.time).abs() < 1e-3);
}

// ---- A search that stops early ----

#[test]
fn elements_that_age_out_part_way_stop_the_search() {
    let fleet = frozen_fleet();
    let sat = satellite(&fleet, "ICEYE-X44");
    let limit = sat.identity.epoch + 7.0 * DAY;
    let from = limit - DAY;
    let r = search_satellite(sat, &HELSINKI, from, from + 3.0 * DAY);
    assert_eq!(r.searched_to, limit);
    assert!(matches!(r.stopped_by, Stop::ElementsAgeOut { .. }));
    for o in r.opportunities() {
        assert!(o.end.time <= limit);
    }
}

/// The search of a satellite whose orbit model works only between two moments.
fn failing(sat: &Satellite, works: (Utc, Utc), from: Utc, to: Utc) -> SatelliteResult {
    let trajectory = |t: Utc| {
        if (works.0..=works.1).contains(&t) {
            sat.state(t)
        } else {
            Err(OrbitError::BelowGround { radius_km: 6_300.0 })
        }
    };
    search(&sat.identity, &trajectory, &HELSINKI, from, to)
}

fn assert_stopped_at(r: &SatelliteResult, t: Utc) {
    assert!(
        (r.searched_to - t).abs() < 1e-5,
        "{} s off",
        r.searched_to - t
    );
    assert!(r.searched_to <= t);
    assert!(matches!(r.stopped_by, Stop::OrbitModelFails { .. }));
}

#[test]
fn a_part_way_error_keeps_what_came_before_it() {
    let fleet = frozen_fleet();
    let (name, _) = known();
    let sat = satellite(&fleet, &name);
    let to = start() + 3.0 * DAY;
    let whole = search_satellite(sat, &HELSINKI, start(), to);
    let all = whole.opportunities();
    assert!(all.len() >= 2 && matches!(whole.stopped_by, Stop::EndOfPeriod));

    let fails = all[1].start.time - 100.0;
    let r = failing(sat, (0.0, fails), start(), to);
    assert_stopped_at(&r, fails);
    assert_eq!(r.opportunities().len(), 1);
    let (kept, before) = (&r.opportunities()[0], &all[0]);
    assert!((kept.start.time - before.start.time).abs() < 1e-3);
    assert!((kept.end.time - before.end.time).abs() < 1e-3);
    assert!(!kept.end.cut);
}

#[test]
fn an_opportunity_open_at_a_part_way_error_is_cut_and_marked() {
    let fleet = frozen_fleet();
    let (name, whole) = known();
    let sat = satellite(&fleet, &name);
    let closest = whole.closest_approach.unwrap().time;
    for (fails, closest_known) in [(closest - 5.0, false), (closest + 5.0, true)] {
        let from = whole.start.time - 100.0;
        let r = failing(sat, (0.0, fails), from, from + DAY);
        assert_stopped_at(&r, fails);
        let o = r.opportunities().last().unwrap();
        assert!(!o.start.cut && o.end.cut);
        assert_eq!(o.end.time, r.searched_to);
        assert_eq!(o.closest_approach.is_some(), closest_known);
    }
}

#[test]
fn with_nothing_before_a_part_way_error_the_reason_fits_the_part_searched() {
    let fleet = frozen_fleet();
    let mut kinds = std::collections::BTreeSet::new();
    for sat in &fleet.satellites {
        let whole = search_satellite(sat, &HELSINKI, start(), start() + 3.0 * DAY);
        let first = whole
            .opportunities()
            .first()
            .map_or(start() + 3.0 * DAY, |o| o.start.time);
        for part in [0.02, 0.3, 0.9] {
            let fails = start() + (first - start()) * part;
            if fails - start() < 1.0 {
                continue;
            }
            let r = failing(sat, (0.0, fails), start(), start() + 3.0 * DAY);
            assert_stopped_at(&r, fails);
            // The same reason as an honest search of just that part.
            let honest = search_satellite(sat, &HELSINKI, start(), r.searched_to);
            assert_eq!(kind(reason(&r)), kind(reason(&honest)));
            assert!(r.stopped_by != honest.stopped_by, "and the stop is marked");
            kinds.insert(kind(reason(&r)));
        }
    }
    println!("reasons met: {kinds:?}");
    assert!(!kinds.contains("orbit_model_fails"));
    assert!(kinds.len() >= 2);
}

#[test]
fn an_error_at_the_start_is_reason_1_and_one_outside_the_period_is_nothing() {
    let fleet = frozen_fleet();
    let (name, _) = known();
    let sat = satellite(&fleet, &name);
    let (from, to) = (start(), start() + DAY);
    let r = failing(sat, (from + 1.0, to), from, to);
    assert_eq!(kind(reason(&r)), "orbit_model_fails");

    let r = failing(sat, (from - 30.0, to + 30.0), from, to);
    assert!(matches!(r.stopped_by, Stop::EndOfPeriod));
    let whole = search_satellite(sat, &HELSINKI, from, to);
    assert_eq!(r.opportunities().len(), whole.opportunities().len());
}

/// Not made up: a satellite so low, with so much drag, that SGP4 itself brings it down.
#[test]
fn a_falling_satellite_stops_where_it_reaches_the_ground() {
    let fleet = altered("ICEYE-X5", |r| r["BSTAR"] = 0.03.into());
    let sat = &fleet.satellites[0];
    let to = start() + 3.0 * DAY;
    let r = search_satellite(sat, &HELSINKI, start(), to);
    let Stop::OrbitModelFails { error } = &r.stopped_by else {
        panic!("{:?}", r.stopped_by)
    };
    println!(
        "stopped after {:.1} h: {error}",
        (r.searched_to - start()) / 3600.0
    );
    assert!(r.searched_to > start() && r.searched_to < to);
    assert!(sat.state(r.searched_to).is_ok());
}

fn kind(reason: &Reason) -> String {
    let v = serde_json::to_value(reason).unwrap();
    v["kind"].as_str().unwrap().to_owned()
}

// ---- How good the times are ----

/// The figure is the next measured one that is not younger, at each boundary of age and height.
#[test]
fn the_timing_error_is_chosen_by_age_and_height() {
    let seconds = |age: f64, height: f64| match timing_error(age, height) {
        TimingError::Measured { spread, .. } => Some(spread.error.value()),
        TimingError::NotMeasured { .. } => None,
    };
    for (age, higher, low) in [
        (0.0, 1.210, 4.253),
        (24.0, 1.210, 4.253),
        (48.0, 1.210, 4.253),
        (48.001, 3.055, 7.901),
        (72.0, 3.055, 7.901),
        (96.0, 3.055, 7.901),
        (96.001, 15.377, 38.516),
        (168.0, 15.377, 38.516),
    ] {
        assert_eq!(seconds(age, 550.0), Some(higher), "{age} h, 550 km");
        assert_eq!(seconds(age, 500.0), Some(higher), "{age} h, 500 km");
        assert_eq!(
            seconds(age, 499.999),
            Some(low),
            "{age} h, just under 500 km"
        );
        assert_eq!(seconds(age, 390.0), Some(low), "{age} h, 390 km");
        assert_eq!(seconds(age, 389.999), None, "{age} h, just under 390 km");
        assert_eq!(seconds(age, 300.0), None, "{age} h, 300 km");
    }
}

// ---- Every result of A1 against its own working ----

#[test]
fn every_result_agrees_with_its_working() {
    let reference = serde_json::from_str(&fixture("r1-reference.json")).unwrap();
    let fleet = frozen_fleet();
    let (mut opportunities, mut rejections, mut samples) = (0, 0, 0);
    for (place, target) in targets(&reference) {
        let result = search_fleet(&fleet, &target, start(), HOURS);
        for (sat, r) in fleet.satellites.iter().zip(&result.satellites) {
            let who = format!("{} over {place}", sat.identity.name);
            if let Outcome::None { reason } = &r.outcome {
                rejections += 1;
                assert!(
                    reason.checks().iter().any(|c| !c.passed()),
                    "{who}: {reason:?}"
                );
                continue;
            }
            let list = r.opportunities();
            assert!(!list.is_empty(), "{who}");
            assert!(
                list.windows(2).all(|p| p[0].end.time < p[1].start.time),
                "{who}: order"
            );
            for o in list {
                opportunities += 1;
                samples += check_opportunity(&who, sat, &target, o);
            }
        }
    }
    println!("{opportunities} opportunities, {rejections} rejections, {samples} moments sampled");
}

fn check_opportunity(who: &str, sat: &Satellite, target: &Target, o: &Opportunity) -> usize {
    assert!(o.limits.iter().all(|c| c.passed()), "{who}: {o:?}");
    let m = &o.shown;
    assert!((o.start.time..=o.end.time).contains(&m.time), "{who}");

    // The timing error is the one for the age and the height carried.
    let height = rough_height_km(m.satellite_position_km);
    let age = (m.time - m.elements_epoch) / 3600.0;
    assert_eq!(o.timing, timing_error(age, height), "{who}");

    // Incidence again, from nothing but the vectors carried.
    let away = (m.satellite_position_km - m.target_position_km).unit();
    let incidence = angle_between(m.vertical, away).to_degrees();
    assert!((incidence - m.incidence_deg).abs() < 1e-9, "{who}");
    assert!((away + m.line_of_sight).length() < 1e-12, "{who}");

    // No moment has clearly less squint, inside the quality range if the opportunity has one.
    let site = target.site();
    let quality = |inc: f64| (20.0..=40.0).contains(&inc);
    let (mut any_quality, mut n) = (false, 0);
    let mut t = o.start.time;
    while t <= o.end.time {
        let v = view(&sat.state(t).unwrap(), &site);
        any_quality |= quality(v.incidence_deg);
        if quality(v.incidence_deg) || !o.in_quality_range() {
            let less = m.squint_deg.abs() - v.squint_deg.abs();
            assert!(less <= 0.1, "{who}: {less} deg less at {t}");
        }
        t += 0.1;
        n += 1;
    }
    assert!(!any_quality || o.in_quality_range(), "{who}: the label");
    n
}
