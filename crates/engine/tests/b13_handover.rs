//! Gate B13: what is handed to the page, and what B1 to B3 do not touch.
//!
//! 1. The point below a satellite, against Skyfield.
//! 2. The reach to the side: `view` finds the two limits there, and a triangle on a round Earth
//!    gives nearly the same distance.
//! 3. What every opportunity of A1's results carries: `ground`, `daylight` and `less_sure`.
//! 4. The Sun at single points, against the table.
//! 5. What cannot be given: an area with a pole in it, old elements, no position, wrong input.
//!
//! Gate B5, last fault: the first part must fail with the latitude measured from the Earth's centre.

mod common;

use common::{fixture, frozen_fleet, start, targets, Random, HOURS};
use qhawaq_engine::earth::{distance_along_ground_km, GroundPoint, Target};
use qhawaq_engine::frames::FixedState;
use qhawaq_engine::geometry::{view, Side};
use qhawaq_engine::limits::{timing_error, PAGE_CONSTANTS};
use qhawaq_engine::orbit::{Fleet, Satellite};
use qhawaq_engine::reach::{of_satellite, place_at, reach, LIMITS};
use qhawaq_engine::search::search_fleet;
use qhawaq_engine::sun::{day_and_night, direction, elevation_deg, elevations, elevations_at};
use qhawaq_engine::time::Utc;
use qhawaq_engine::vector::Vec3;
use serde_json::Value;

const DAY: f64 = 86_400.0;

fn reference() -> Value {
    serde_json::from_str(&fixture("ground-reference.json")).unwrap()
}

/// The 2,048 cases: a satellite, a moment, and Skyfield's point below it.
fn cases<'a>(fleet: &'a Fleet, reference: &Value) -> Vec<(&'a Satellite, Utc, GroundPoint)> {
    let rows = reference["points"].as_array().unwrap().iter();
    rows.map(|r| {
        let id = r[0].as_u64().unwrap();
        let sat = fleet.satellites.iter().find(|s| s.identity.norad_id == id);
        let [seconds, latitude_deg, longitude_deg, height_km] =
            [1, 2, 3, 4].map(|i| r[i].as_f64().unwrap());
        let point = GroundPoint {
            latitude_deg,
            longitude_deg,
            height_km,
        };
        (sat.unwrap(), start() + seconds, point)
    })
    .collect()
}

// ---- 1: the point below a satellite ----

/// The largest distance on the ground and the largest in height, in km.
fn compare_points(below: &dyn Fn(Vec3) -> GroundPoint) -> (f64, f64) {
    let fleet = frozen_fleet();
    let all = cases(&fleet, &reference());
    assert_eq!(all.len(), 64 * 32);
    let (mut ground, mut height) = (0.0_f64, 0.0_f64);
    for (sat, t, expected) in all {
        let found = below(sat.state(t).unwrap().position);
        // The straight line between the two points on the ellipsoid: no round Earth in it.
        let (a, b) = (
            found.on_the_ground().site(),
            expected.on_the_ground().site(),
        );
        ground = ground.max((a.position - b.position).length());
        height = height.max((found.height_km - expected.height_km).abs());
    }
    (ground, height)
}

#[test]
fn b13_1_the_point_below_a_satellite() {
    let (ground, height) = compare_points(&GroundPoint::below);
    println!("B13.1: 2,048 points, within {ground:.4} km on the ground, {height:.4} km in height");
    assert!(ground <= 0.1 && height <= 0.1);
}

#[test]
fn b5_a_latitude_from_the_earths_centre_fails_b13() {
    let from_the_centre = |p: Vec3| GroundPoint {
        latitude_deg: p.z.atan2(p.x.hypot(p.y)).to_degrees(),
        ..GroundPoint::below(p)
    };
    let (ground, _) = compare_points(&from_the_centre);
    println!("B5, latitude from the Earth's centre: {ground:.1} km on the ground");
    assert!(ground > 0.1);
}

/// To the last digit: compared as bits, so that NaN equals NaN too.
fn same(a: &[f64], b: &[f64]) -> bool {
    a.len() == b.len() && a.iter().zip(b).all(|(x, y)| x.to_bits() == y.to_bits())
}

#[test]
fn b13_1_a_track_is_the_same_points() {
    let fleet = frozen_fleet();
    let (from, step, count) = (start() + 1234.5, 47.0, 231);
    for i in 0..fleet.satellites.len() {
        let track = fleet.ground_track(i, from, step, count).unwrap();
        assert_eq!(track.len(), 3 * count);
        for (k, point) in track.chunks_exact(3).enumerate() {
            let all = fleet.ground_points(from + k as f64 * step);
            assert!(
                same(point, &all[3 * i..3 * i + 3]),
                "satellite {i}, moment {k}"
            );
        }
    }
}

// ---- 2: the reach ----

#[test]
fn b13_2_the_reach_to_the_side() {
    let fleet = frozen_fleet();
    let (mut incidence, mut squint, mut triangle) = (0.0_f64, 0.0_f64, 0.0_f64);
    let (mut lowest, mut highest) = (f64::MAX, 0.0_f64);
    for (sat, t, _) in cases(&fleet, &reference()) {
        let state = sat.state(t).unwrap();
        let r = reach(&state, t, sat.identity.age_check(t), &LIMITS);
        let below = GroundPoint::below(state.position);
        assert_eq!(r.height_km, below.height_km);
        (lowest, highest) = (lowest.min(r.height_km), highest.max(r.height_km));
        for (limit, distance) in [(5.0_f64, r.nearest_km), (45.0, r.farthest_km)] {
            let place = place_at(&state, limit, 0.0, Side::Right);
            let v = view(&state, &place.site());
            assert_eq!(v.side, Side::Right);
            incidence = incidence.max((v.incidence_deg - limit).abs());
            squint = squint.max(v.squint_deg.abs());
            assert_eq!(
                distance,
                distance_along_ground_km(&below.on_the_ground(), &place)
            );

            let (radius, i) = (r.radius.value(), limit.to_radians());
            let turn = (radius * i.sin() / (radius + r.height_km)).asin();
            triangle = triangle.max((distance / (radius * (i - turn)) - 1.0).abs());
        }
    }
    println!(
        "B13.2: at the two places incidence within {incidence:.1e} deg of 5 and 45, squint within \
         {squint:.1e}. Distances within {:.3}% of the triangle. Heights {lowest:.0} to {highest:.0} km",
        triangle * 100.0
    );
    assert!(incidence <= 0.001 && squint <= 0.001 && triangle <= 0.01);
}

// ---- 3: what every opportunity carries ----

#[test]
fn b13_3_every_opportunity_carries_the_right_ground_and_daylight() {
    let r1: Value = serde_json::from_str(&fixture("r1-reference.json")).unwrap();
    let fleet = frozen_fleet();
    let (mut chances, mut by_day, mut less_sure) = (0, 0, 0);
    for (place, target) in targets(&r1) {
        let (lat, lon) = (target.latitude_deg, target.longitude_deg);
        let light = day_and_night(lat, lon, start(), HOURS).unwrap();
        let result = search_fleet(&fleet, &target, start(), HOURS);
        for (i, r) in result.satellites.iter().enumerate() {
            for o in r.opportunities() {
                let who = format!("{} over {place} at {}", r.satellite.name, o.start.time);
                chances += 1;

                let g = &o.ground;
                let points = fleet.ground_points(o.shown.time);
                let carried = [g.latitude_deg, g.longitude_deg, g.height_km];
                assert!(same(&carried, &points[3 * i..3 * i + 3]), "{who}");
                let below = Target::new(points[3 * i], points[3 * i + 1], 0.0);
                assert_eq!(
                    g.distance_km,
                    distance_along_ground_km(&below, &target),
                    "{who}"
                );

                let sun = direction(o.start.time);
                assert_eq!(o.daylight.measured, elevation_deg(sun, lat, lon), "{who}");
                let within = |p: &&qhawaq_engine::sun::Period| {
                    (p.start.time..p.end.time).contains(&o.start.time)
                };
                let period = light.periods.iter().find(within).unwrap();
                assert_eq!(o.daylight.passed(), period.day, "{who}");
                by_day += usize::from(period.day);

                // Written again from the JSON that the page gets.
                let json = serde_json::to_value(o).unwrap();
                let error = json["timing"]["spread"]["error"]["value"].as_f64();
                let expected = error.is_none_or(|e| e > 30.0);
                assert_eq!(json["less_sure"], expected, "{who}");
                less_sure += usize::from(expected);
            }
        }
    }
    println!("B13.3: {chances} opportunities, {by_day} by day, {less_sure} less sure");
    assert!(chances > 1_600 && by_day > 0 && by_day < chances && less_sure > 0);
}

#[test]
fn b13_3_less_sure_is_over_30_s_or_not_measured() {
    let fleet = frozen_fleet();
    let helsinki = Target::new(60.17, 24.94, 0.0);
    let result = search_fleet(&fleet, &helsinki, start(), 24.0);
    let mut o = result
        .satellites
        .iter()
        .find_map(|s| s.opportunities().first())
        .unwrap()
        .clone();
    // Elements 5 days old, for a satellite at 550, 450 and 350 km.
    for (height, seconds, expected) in [
        (550.0, Some(15.377), false),
        (450.0, Some(38.516), true),
        (350.0, None, true),
    ] {
        o.timing = timing_error(120.0, height);
        let json = serde_json::to_value(&o).unwrap();
        assert_eq!(json["timing"]["spread"]["error"]["value"].as_f64(), seconds);
        assert_eq!(o.less_sure(), expected, "{height} km");
    }
}

// ---- 4: the Sun at single points ----

#[test]
fn b13_4_single_points_and_the_table_agree_to_the_last_digit() {
    let mut random = Random(4);
    let latitudes: Vec<_> = (0..176)
        .map(|i| 90.0 - f64::from(i) * 180.0 / 175.0)
        .collect();
    let longitudes: Vec<_> = (0..240).map(|i| -180.0 + f64::from(i) * 1.5).collect();
    let points: Vec<_> = latitudes
        .iter()
        .flat_map(|&a| longitudes.iter().flat_map(move |&b| [a, b]))
        .collect();
    for _ in 0..20 {
        let t = start() + random.between(-180.0, 180.0) * DAY;
        let table = elevations(t, &latitudes, &longitudes).unwrap();
        let single = elevations_at(t, &points).unwrap();
        assert_eq!(table.len(), 176 * 240);
        assert!(same(&table, &single));
        // And both are what one place gets.
        let one = elevation_deg(direction(t), latitudes[7], longitudes[100]);
        assert_eq!(table[7 * 240 + 100], one);
    }
    println!("B13.4: 20 tables of 42,240 cells, the same as at single points to the last digit");
}

// ---- 5: what cannot be given ----

/// A satellite 550 km up on the meridian of Greenwich, flying east. North is on its left.
fn eastbound(latitude: f64) -> FixedState {
    let (sin, cos) = latitude.to_radians().sin_cos();
    FixedState {
        position: Vec3::new(cos, 0.0, sin) * 6_921.0,
        velocity: Vec3::new(0.0, 7.5, 0.0),
    }
}

#[test]
fn b13_5_an_area_with_a_pole_in_it_is_not_drawn() {
    let fleet = frozen_fleet();
    let age = fleet.satellites[0].identity.age_check(start());
    let at = |latitude: f64| reach(&eastbound(latitude), start(), age, &LIMITS);

    // The pole is 3 deg away, straight out to the left, in the middle of the area.
    let r = at(87.0);
    assert!(r.allowed.left.is_none() && r.good.left.is_none());
    assert!(r.allowed.right.is_some() && r.good.right.is_some());

    // The farthest corner is 1 deg short of the pole.
    let top = |latitude: f64| {
        let far = place_at(&eastbound(latitude), 45.0, 0.0, Side::Left);
        far.latitude_deg
    };
    let (mut low, mut high) = (75.0, 88.0);
    while high - low > 1e-9 {
        let middle = (low + high) / 2.0;
        // Past the pole the latitude falls again, on the other side of the Earth.
        let far = place_at(&eastbound(middle), 45.0, 0.0, Side::Left);
        if top(middle) < 89.0 && far.longitude_deg.abs() < 90.0 {
            low = middle;
        } else {
            high = middle;
        }
    }
    let r = at(low);
    let outline = r.allowed.left.expect("it ends 1 deg short of the pole");
    let highest = outline.iter().map(|c| c[0]).fold(f64::MIN, f64::max);
    println!(
        "B13.5: an area up to {highest:.3} deg of latitude is drawn, one with the pole is not"
    );
    assert!((highest - 89.0).abs() < 0.01);
    // It comes back to where it began, and no step jumps around the Earth.
    for (i, a) in outline.iter().enumerate() {
        let b = outline[(i + 1) % outline.len()];
        assert!((a[1] - b[1]).abs() < 90.0, "{a:?} to {b:?}");
    }
}

#[test]
fn b13_5_old_elements_have_a_height_and_no_outline() {
    let fleet = frozen_fleet();
    let index = 0;
    let t = fleet.satellites[index].identity.epoch + 7.01 * DAY;
    let r = of_satellite(&fleet, index, t).unwrap().unwrap();
    assert!(!r.elements_age.passed());
    assert!(r.height_km > 200.0 && r.nearest_km > 10.0 && r.farthest_km > r.nearest_km);
    for area in [&r.allowed, &r.good] {
        assert!(area.left.is_none() && area.right.is_none());
    }
    let r = of_satellite(&fleet, index, t - 0.02 * DAY)
        .unwrap()
        .unwrap();
    assert!(r.elements_age.passed() && r.allowed.left.is_some());
}

#[test]
fn b13_5_without_a_position_there_is_nan_and_nothing() {
    // An orbit cannot have an eccentricity of 1.5: that is not a closed path.
    let mut all: Vec<Value> = serde_json::from_str(&fixture("iceye-2026-12-30.json")).unwrap();
    all[1]["ECCENTRICITY"] = 1.5.into();
    let fleet = Fleet::from_json(&serde_json::to_string(&all).unwrap()).unwrap();
    let points = fleet.ground_points(start());
    assert!(points[3..6].iter().all(|x| x.is_nan()));
    assert!(points[..3]
        .iter()
        .chain(&points[6..])
        .all(|x| x.is_finite()));
    let track = fleet.ground_track(1, start(), 60.0, 5).unwrap();
    assert!(track.len() == 15 && track.iter().all(|x| x.is_nan()));
    assert_eq!(of_satellite(&fleet, 1, start()), Ok(None));
}

#[test]
fn b13_5_wrong_input_is_an_error() {
    let fleet = frozen_fleet();
    let t = start();
    assert!(elevations(t, &[0.0, 91.0], &[0.0]).is_err());
    assert!(elevations(t, &[0.0], &[181.0]).is_err());
    assert!(elevations_at(t, &[91.0, 0.0]).is_err());
    assert!(elevations_at(t, &[0.0, 181.0]).is_err());
    assert!(elevations_at(t, &[0.0, f64::NAN]).is_err());
    assert!(elevations_at(t, &[10.0, 20.0, 30.0]).is_err());
    assert!(day_and_night(91.0, 0.0, t, 24.0).is_err());
    assert!(day_and_night(0.0, 181.0, t, 24.0).is_err());
    assert!(of_satellite(&fleet, 64, t).is_err());
    assert!(fleet.ground_track(64, t, 60.0, 1).is_err());
    // And just inside is not.
    assert!(elevations_at(t, &[90.0, 180.0, -90.0, -180.0]).is_ok());
    assert!(of_satellite(&fleet, 63, t).is_ok());
}

#[test]
fn the_page_gets_the_new_constants() {
    let c = &PAGE_CONSTANTS;
    assert_eq!(c.daylight_limit.value(), -0.8333);
    assert_eq!(c.periods.map(|p| p.value()), [24.0, 48.0, 72.0]);
    assert_eq!(
        (c.less_sure_over.value(), c.orbits_old_after.value()),
        (30.0, 24.0)
    );
}
