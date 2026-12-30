//! Gates A2 and A3: is the prediction right, and does a real image fall inside an opportunity?
//!
//! **A2 fails.** With elements 72 h old, 88.4% of the images counted are under 2 s, where 95% is
//! wanted. By the owner's decision nothing was changed to make it pass. The gate stays here as it
//! was written, marked `ignore` with that reason, and still fails when it is run:
//!
//! ```text
//! cargo test --test a2_a3_prediction -- --ignored --nocapture
//! ```
//!
//! What it measured is on the page instead, as how good the times are. A test here works that
//! table out again from the fixtures. A3 passes.
//!
//! The code was written before any prediction was run on past elements.

mod common;

use std::collections::HashMap;

use common::images::{
    images, past_elements, place_in_opportunity, predict, timing_and_across, Image, Miss, Series,
};
use common::manoeuvre::manoeuvred;
use common::{fixture, frozen_fleet, satellite, start};
use qhawaq_engine::earth::{rough_height_km, Target};
use qhawaq_engine::frames::rotate;
use qhawaq_engine::geometry::view;
use qhawaq_engine::limits::{LOWEST_TESTED, TIMING};
use qhawaq_engine::search::search_satellite;
use qhawaq_engine::time::{sidereal_angle, sidereal_rate};

const AGES: [f64; 3] = [24.0, 72.0, 168.0];

fn real_images() -> Vec<Image> {
    images(&serde_json::from_str(&fixture("images.json")).unwrap())
}

fn real_elements() -> HashMap<u64, Series> {
    past_elements(&serde_json::from_str(&fixture("past-elements.json")).unwrap())
}

/// Median, 95th percentile and largest, by nearest rank.
fn spread(mut v: Vec<f64>) -> String {
    if v.is_empty() {
        return "none".to_owned();
    }
    v.sort_by(f64::total_cmp);
    let at = |q: f64| v[((q * v.len() as f64).ceil() as usize).clamp(1, v.len()) - 1];
    format!("{:9.3} {:9.3} {:9.3}", at(0.5), at(0.95), at(1.0))
}

fn print_group(name: &str, group: &[&Miss]) {
    let errors: Vec<_> = group.iter().filter_map(|m| m.error).collect();
    println!(
        "  {name:<16} n {:>3}   timing s (median, 95%, max) {}   across km {}",
        group.len(),
        spread(errors.iter().map(|e| e.0.abs()).collect()),
        spread(errors.iter().map(|e| e.1).collect()),
    );
}

#[test]
#[ignore = "FAILS, and stays so by the owner's decision (spec, section 5): 88.4% under 2 s, 95% wanted"]
fn a2_prediction_against_precise_orbits() {
    let images: Vec<_> = real_images().into_iter().filter(|i| i.precise).collect();
    assert_eq!(images.len(), 333, "the images of A2");
    let past = real_elements();
    let mut gate = None;
    for hours in AGES {
        let (found, without) = predict(&images, &past, hours);
        let (out, counted): (Vec<_>, Vec<_>) = found.iter().partition(|m| manoeuvred(m.rise_m));
        println!(
            "\nElements {hours} h old, {} with no set of that age",
            without.len()
        );
        print_group("counted", &counted);
        print_group("left out", &out);
        print_group("all images", &found.iter().collect::<Vec<_>>());
        let low = |m: &&Miss| images[m.image].low();
        print_group(
            "under 500 km",
            &found.iter().filter(low).collect::<Vec<_>>(),
        );
        for m in &out {
            println!(
                "    left out {}: rise {:.0} m, timing {:?} s",
                images[m.image].name,
                m.rise_m.unwrap(),
                m.error.map(|e| e.0)
            );
        }
        for &i in &without {
            println!("    left out {}: no set of the right age", images[i].name);
        }
        if hours == 72.0 {
            let good = |m: &&&Miss| m.error.is_some_and(|e| e.0.abs() < 2.0);
            let share = counted.iter().filter(good).count() as f64 / counted.len() as f64;
            let left_out = (out.len() + without.len()) as f64 / images.len() as f64;
            gate = Some((share, left_out));
        }
    }
    let (share, left_out) = gate.unwrap();
    println!(
        "\nA2: {:.1}% under 2 s, {:.1}% left out",
        share * 100.0,
        left_out * 100.0
    );
    assert!(share >= 0.95, "under 2 s for {share}");
    assert!(left_out <= 1.0 / 3.0, "left out: {left_out}");
}

/// The table that the page shows is what A2 measured, over **all** images with a set.
#[test]
fn the_timing_table_is_what_a2_measured() {
    let images: Vec<_> = real_images().into_iter().filter(|i| i.precise).collect();
    let past = real_elements();
    let mut wrong = Vec::new();
    for row in &TIMING {
        let (found, _) = predict(&images, &past, row.sets_from_hours);
        for (low, stated) in [(true, row.low), (false, row.higher)] {
            let mut errors: Vec<f64> = found
                .iter()
                .filter(|m| images[m.image].low() == low)
                .map(|m| m.error.expect("a prediction for each image").0.abs())
                .collect();
            errors.sort_by(f64::total_cmp);
            let rank = (0.95 * errors.len() as f64).ceil() as usize;
            let measured = errors[rank - 1];
            let line = format!(
                "sets from {} h, low {low}: {measured:.4} s over {} images, the table says {} s over {}",
                row.sets_from_hours,
                errors.len(),
                stated.error.value(),
                stated.images
            );
            println!("{line}");
            if errors.len() != stated.images as usize
                || (measured - stated.error.value()).abs() > 0.000_5
            {
                wrong.push(line);
            }
        }
    }
    assert!(wrong.is_empty(), "{wrong:#?}");
    let lowest = images
        .iter()
        .map(|i| rough_height_km(i.state.position))
        .fold(f64::MAX, f64::min);
    println!("lowest image: {lowest:.1} km");
    let stated = LOWEST_TESTED.value();
    assert!((stated..stated + 5.0).contains(&lowest));
}

/// The share of Spot and Dwell images inside a predicted opportunity, with every miss printed, and
/// apart how the images did whose elements were over 24 h older than asked for.
fn share_inside(images: &[Image], past: &HashMap<u64, Series>, hours: f64, moved: f64) -> f64 {
    println!("\nElements at least {hours} h old, image times moved by {moved} s");
    let (mut inside, mut old, mut old_inside, mut oldest) = (0, 0, 0, 0.0_f64);
    for image in images {
        let placed = place_in_opportunity(image, past, hours, moved);
        let age = placed.age_hours;
        let is_old = age.is_some_and(|a| a >= hours + 24.0);
        oldest = oldest.max(age.unwrap_or(0.0));
        old += i32::from(is_old);
        match placed.miss {
            None => {
                inside += 1;
                old_inside += i32::from(is_old);
            }
            Some(why) if moved == 0.0 => {
                let age = age.map_or("none".to_owned(), |a| format!("{a:.1} h"));
                println!("  miss {}: elements {age}; {why}", image.name);
            }
            Some(_) => {}
        }
    }
    let share = f64::from(inside) / images.len() as f64;
    println!(
        "  {inside} of {} inside, {:.1}%\n  of these, elements over {} h old: {old_inside} of {old} \
         inside; the oldest {oldest:.1} h",
        images.len(),
        share * 100.0,
        hours + 24.0,
    );
    share
}

fn spot_images() -> Vec<Image> {
    let spot: Vec<_> = real_images()
        .into_iter()
        .filter(|i| i.spot_or_dwell)
        .collect();
    assert_eq!(spot.len(), 276, "the images of A3");
    spot
}

#[test]
fn a3_real_images_fall_inside_opportunities() {
    let (images, past) = (spot_images(), real_elements());
    let shares = [24.0, 72.0].map(|h| share_inside(&images, &past, h, 0.0));
    assert!(shares.iter().all(|s| *s >= 0.95), "{shares:?}");
}

#[test]
fn a4_images_moved_by_ten_minutes_fail_a3() {
    let (images, past) = (spot_images(), real_elements());
    let shares = [24.0, 72.0].map(|h| share_inside(&images, &past, h, 600.0));
    assert!(shares.iter().all(|s| *s < 0.95), "{shares:?}");
}

/// Not a gate. ICEYE's own orbit states through this engine must give ICEYE's own angles.
#[test]
fn the_geometry_agrees_with_iceyes_own_numbers() {
    let all = real_images();
    assert_eq!(all.len(), 344);
    let (mut incidence, mut squint) = (Vec::new(), Vec::new());
    for image in &all {
        // The state nearest the centre time, carried to it in a straight line. They are under
        // half a second apart, in which the path bends by about a metre.
        let mut state = image.state;
        state.position = state.position + state.velocity * (image.time - image.state_time);
        let v = view(&state, &image.place.site());
        assert_eq!(v.side, image.side, "{}", image.name);
        if image.spot_or_dwell {
            incidence.push((v.incidence_deg - image.incidence_deg).abs());
            if image.squint_deg.abs() > 5.0 {
                squint.push((v.squint_deg + image.squint_deg).abs());
            }
        }
    }
    println!("side: all {} agree", all.len());
    println!(
        "incidence, Spot and Dwell, deg (median, 95%, max): {}",
        spread(incidence)
    );
    println!(
        "squint over 5 deg, n {}, deg: {}",
        squint.len(),
        spread(squint)
    );
}

#[test]
fn an_error_along_the_path_is_a_time() {
    let fleet = frozen_fleet();
    let sat = satellite(&fleet, "ICEYE-X44");
    let t = start();
    let actual = sat.state(t).unwrap();
    // Where the satellite is one second later, over an Earth that has not turned meanwhile.
    let late = rotate(
        sat.teme_state(t + 1.0).unwrap(),
        sidereal_angle(t),
        sidereal_rate(t),
    );
    let (timing, across) = timing_and_across(late.position, &actual, t);
    assert!((timing - 1.0).abs() < 1e-3, "{timing} s");
    assert!(across < 0.005, "{across} km: only the bend of the path");
    // 100 m straight up is no timing error at all.
    let up = actual.position + actual.position.unit() * 0.1;
    let (timing, across) = timing_and_across(up, &actual, t);
    assert!(timing.abs() < 1e-3 && (across - 0.1).abs() < 1e-3);
}

/// The whole path of A2 and A3 on a made-up image, taken by a satellite that does exactly what
/// its elements say.
#[test]
fn a_made_up_image_goes_through_both_checks() {
    let text = fixture("iceye-2026-12-30.json");
    let elements: Vec<sgp4::Elements> = serde_json::from_str(&text).unwrap();
    let elements = elements
        .into_iter()
        .find(|e| e.object_name.as_deref() == Some("ICEYE-X44"))
        .unwrap();
    let past = HashMap::from([(elements.norad_id, Series::new(vec![elements.clone()]))]);
    let sat = Series::new(vec![elements]).satellite(0);
    let place = Target::new(60.17, 24.94, 0.0);
    let from = sat.identity.epoch + 72.0 * 3600.0;
    let found = search_satellite(&sat, &place, from, from + 24.0 * 3600.0);
    let shown = found.opportunities()[0].shown;
    let image = Image {
        name: "made up".to_owned(),
        norad_id: sat.identity.norad_id,
        time: shown.time,
        place,
        side: shown.side,
        incidence_deg: shown.incidence_deg,
        squint_deg: -shown.squint_deg,
        spot_or_dwell: true,
        precise: true,
        state_time: shown.time,
        state: sat.state(shown.time).unwrap(),
    };
    let one = [image];
    let (hit, without) = predict(&one, &past, 72.0);
    assert!(without.is_empty());
    let (timing, across) = hit[0].error.unwrap();
    assert!(timing.abs() < 1e-9 && across < 1e-9);
    assert_eq!(hit[0].rise_m, None, "one set alone shows no manoeuvre");
    assert_eq!(predict(&one, &past, 168.0).1, vec![0], "no set is that old");
    assert_eq!(share_inside(&one, &past, 72.0, 0.0), 1.0);
    assert_eq!(share_inside(&one, &past, 72.0, 600.0), 0.0);
}
