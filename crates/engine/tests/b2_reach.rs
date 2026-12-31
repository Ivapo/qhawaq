//! Gate B2: the area on the map and the search say the same.
//!
//! The search stays at a place and looks for moments. The area stays at a moment and looks for
//! places. A place is inside the left outline exactly when the search has an opportunity open to
//! the left, and the same on the right. The outline is joined by straight lines on Miller's map, as
//! the page will draw it, so this also tests that the corners are close enough together.
//!
//! The inner outlines, 20 to 40 deg, are held against `view` at that moment: the search labels a whole
//! opportunity and has no answer for one moment.
//!
//! Gate B5, two faults: B2 must fail with left and right swapped, and with the outer limit at 44 deg.

mod common;

use std::f64::consts::FRAC_PI_4;

use common::{fixture, frozen_fleet, start, targets, Random, HOURS};
use qhawaq_engine::earth::{distance_along_ground_km, GroundPoint, Target};
use qhawaq_engine::geometry::{view, Side, View};
use qhawaq_engine::orbit::{Fleet, Satellite};
use qhawaq_engine::reach::{place_at, reach, Area, Corner, Limits, Reach, LIMITS};
use qhawaq_engine::search::{search_satellite, Opportunity};
use qhawaq_engine::sourced::Sourced;
use qhawaq_engine::time::Utc;
use serde_json::Value;

/// Closer to a limit than this, in degrees, a case is not judged. It is about 1 km on the ground.
const NOT_JUDGED: (f64, f64) = (0.05, 0.1);
/// And this close, a case counts as one near that limit.
const NEAR: (f64, f64) = (0.5, 1.0);
const SIDES: [Side; 2] = [Side::Left, Side::Right];

/// Miller's map, written here again on purpose: the page has its own.
fn miller(latitude: f64, longitude: f64) -> (f64, f64) {
    let up = 1.25 * (FRAC_PI_4 + 0.4 * latitude.to_radians()).tan().ln();
    (longitude.to_radians(), up)
}

/// Is the place inside the outline, joined by straight lines on the map? Draw a line from the place
/// to the right, and count how often it meets the outline: an odd number means inside.
fn holds(outline: &[Corner], place: &Target) -> bool {
    let corners: Vec<_> = outline.iter().map(|c| miller(c[0], c[1])).collect();
    // The outline's longitudes run on past 180 deg, so the place is tried a turn away too.
    [-360.0, 0.0, 360.0].iter().any(|turn| {
        let (x, y) = miller(place.latitude_deg, place.longitude_deg + turn);
        let mut inside = false;
        for (i, a) in corners.iter().enumerate() {
            let b = corners[(i + 1) % corners.len()];
            if (a.1 > y) != (b.1 > y) && x < a.0 + (y - a.1) / (b.1 - a.1) * (b.0 - a.0) {
                inside = !inside;
            }
        }
        inside
    })
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum Which {
    Outer,
    Inner,
}

impl Which {
    /// Always the true ones, also when the area under test has a fault.
    fn incidence(self) -> [f64; 2] {
        match self {
            Self::Outer => [5.0, 45.0],
            Self::Inner => [20.0, 40.0],
        }
    }

    fn area(self, reach: &Reach) -> &Area {
        match self {
            Self::Outer => &reach.allowed,
            Self::Inner => &reach.good,
        }
    }
}

const WHICH: [Which; 2] = [Which::Outer, Which::Inner];

/// The three limits of an outline.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Limit {
    Lower,
    Upper,
    Squint,
}

const LIMITS_OF_ONE: [Limit; 3] = [Limit::Lower, Limit::Upper, Limit::Squint];

/// How far inside each limit a view is. Negative is outside.
fn margins(v: &View, which: Which) -> [f64; 3] {
    let [low, high] = which.incidence();
    [
        v.incidence_deg - low,
        high - v.incidence_deg,
        45.0 - v.squint_deg.abs(),
    ]
}

fn judged(m: &[f64; 3]) -> bool {
    m[0].abs() > NOT_JUDGED.0 && m[1].abs() > NOT_JUDGED.0 && m[2].abs() > NOT_JUDGED.1
}

/// The limit that a view is near, with the other two met, and whether it is inside.
fn near(m: &[f64; 3]) -> Option<(Limit, bool)> {
    let reach = [NEAR.0, NEAR.0, NEAR.1];
    (0..3).find_map(|i| {
        let others_met = (0..3).all(|j| j == i || m[j] > 0.0);
        (others_met && m[i].abs() <= reach[i]).then_some((LIMITS_OF_ONE[i], m[i] > 0.0))
    })
}

/// What is tested: normally the engine as it is.
struct Subject {
    limits: Limits,
    swap: bool,
}

const ENGINE: Subject = Subject {
    limits: LIMITS,
    swap: false,
};

impl Subject {
    fn reach(&self, sat: &Satellite, t: Utc) -> Reach {
        let age = sat.identity.age_check(t);
        assert!(age.passed());
        let mut r = reach(&sat.state(t).unwrap(), t, age, &self.limits);
        if self.swap {
            for area in [&mut r.allowed, &mut r.good] {
                std::mem::swap(&mut area.left, &mut area.right);
            }
        }
        r
    }
}

fn on(area: &Area, side: Side) -> &[Corner] {
    let outline = match side {
        Side::Left => &area.left,
        Side::Right => &area.right,
    };
    outline
        .as_deref()
        .expect("no outline of this fleet holds a pole")
}

#[derive(Default)]
struct Tally {
    cases: usize,
    /// For the outer and the inner outline.
    judged: [usize; 2],
    inside: [[usize; 2]; 2],
    /// Outline, limit, outside or inside.
    near: [[[usize; 2]; 3]; 2],
    wrong: Vec<String>,
}

impl Tally {
    fn judge(
        &mut self,
        which: Which,
        side_open: Option<Side>,
        v: &View,
        r: &Reach,
        place: &Target,
    ) {
        let m = margins(v, which);
        if !judged(&m) {
            return;
        }
        let w = which as usize;
        self.judged[w] += 1;
        if let Some((limit, inside)) = near(&m) {
            self.near[w][limit as usize][usize::from(inside)] += 1;
        }
        for (i, side) in SIDES.into_iter().enumerate() {
            let expected = side_open == Some(side);
            self.inside[w][i] += usize::from(expected);
            if holds(on(which.area(r), side), place) != expected {
                self.wrong.push(format!(
                    "{which:?}, {side:?}: expected inside {expected} at {} for {place:?}, \
                     incidence {:.3}, squint {:.3}",
                    r.time, v.incidence_deg, v.squint_deg
                ));
            }
        }
    }

    /// Both outlines of one case. `open` is the side to which the search has an opportunity open.
    fn case(
        &mut self,
        subject: &Subject,
        sat: &Satellite,
        t: Utc,
        place: &Target,
        open: Option<Side>,
    ) {
        self.cases += 1;
        let v = view(&sat.state(t).unwrap(), &place.site());
        let r = subject.reach(sat, t);
        self.judge(Which::Outer, open, &v, &r, place);
        self.judge(Which::Inner, by_view(&v, Which::Inner), &v, &r, place);
    }

    fn print(&self, name: &str) {
        println!("{name}: {} cases, {} wrong", self.cases, self.wrong.len());
        for (w, which) in WHICH.iter().enumerate() {
            println!(
                "  {which:?}: {} judged, {} not ({:.2}%); inside left {}, right {}\n    near (out, in): \
                 lower {:?}, upper {:?}, squint {:?}",
                self.judged[w],
                self.cases - self.judged[w],
                self.unjudged(w) * 100.0,
                self.inside[w][0],
                self.inside[w][1],
                self.near[w][0],
                self.near[w][1],
                self.near[w][2],
            );
        }
    }

    fn unjudged(&self, w: usize) -> f64 {
        1.0 - self.judged[w] as f64 / self.cases as f64
    }

    fn assert_right(&self) {
        let some = &self.wrong[..self.wrong.len().min(20)];
        assert!(
            self.wrong.is_empty(),
            "{} wrong: {some:#?}",
            self.wrong.len()
        );
    }
}

/// The side on which every limit is met at this moment.
fn by_view(v: &View, which: Which) -> Option<Side> {
    margins(v, which)
        .iter()
        .all(|m| *m >= 0.0)
        .then_some(v.side)
}

fn open_at(list: &[Opportunity], t: Utc) -> Option<Side> {
    list.iter()
        .find(|o| (o.start.time..=o.end.time).contains(&t))
        .map(|o| o.shown.side)
}

/// The search's own answer for one moment, from the half minute before it to the half minute after.
fn search_at(sat: &Satellite, place: &Target, t: Utc) -> Option<Side> {
    open_at(
        search_satellite(sat, place, t - 30.0, t + 30.0).opportunities(),
        t,
    )
}

// ---- The first set: A1's windows ----

/// 20 moments for every `every`th window, from 60 s before its start to 60 s after its end.
fn windows(subject: &Subject, every: usize) -> Tally {
    let fleet = frozen_fleet();
    let reference: Value = serde_json::from_str(&fixture("r1-reference.json")).unwrap();
    let places = targets(&reference);
    let mut tally = Tally::default();
    let mut n = 0;
    for row in reference["rows"].as_array().unwrap() {
        let id = row["satellite"].as_u64().unwrap();
        let sat = fleet
            .satellites
            .iter()
            .find(|s| s.identity.norad_id == id)
            .unwrap();
        let place = &places[row["target"].as_u64().unwrap() as usize].1;
        // A few moments lie before the period or after it, so the search looks there too.
        let end = start() + HOURS * 3600.0;
        let found = search_satellite(sat, place, start() - 120.0, end + 120.0);
        for w in row["nominal"].as_array().unwrap() {
            n += 1;
            if n % every != 0 {
                continue;
            }
            let from = start() + w["start"]["time"].as_f64().unwrap() - 60.0;
            let to = start() + w["end"]["time"].as_f64().unwrap() + 60.0;
            for i in 0..20 {
                let t = from + (to - from) * f64::from(i) / 19.0;
                tally.case(subject, sat, t, place, open_at(found.opportunities(), t));
            }
        }
    }
    tally
}

#[test]
fn b2_first_set_the_windows_of_a1() {
    let t = windows(&ENGINE, 1);
    t.print("B2, first set");
    t.assert_right();
    assert_eq!(t.cases, 1_622 * 20);
    assert!(t.unjudged(0) <= 0.01 && t.unjudged(1) <= 0.01);
}

// ---- The second set: anywhere near ----

#[test]
fn b2_second_set_random_places() {
    let fleet = frozen_fleet();
    let mut random = Random(2);
    let mut tally = Tally::default();
    for _ in 0..20_000 {
        let (sat, t) = random_moment(&fleet, &mut random);
        // Even over a cap of 10 deg around the point below: turn away from it by an angle.
        let below = sat.ground_point(t).unwrap();
        let away = random.between(10.0_f64.to_radians().cos(), 1.0).acos();
        let heading = random.between(0.0, std::f64::consts::TAU);
        let place = go(&below, heading, away);
        tally.case(&ENGINE, sat, t, &place, search_at(sat, &place, t));
    }
    tally.print("B2, second set");
    tally.assert_right();
    assert!(tally.unjudged(0) <= 0.01 && tally.unjudged(1) <= 0.01);
}

fn random_moment<'a>(fleet: &'a Fleet, random: &mut Random) -> (&'a Satellite, Utc) {
    let sat = random.pick(&fleet.satellites);
    (sat, start() + random.between(0.0, HOURS * 3600.0))
}

/// The place an angle away (rad) in a direction (rad, from north to east), on a ball.
fn go(from: &GroundPoint, heading: f64, away: f64) -> Target {
    let (sin, cos) = from.latitude_deg.to_radians().sin_cos();
    let north = sin * away.cos() + cos * away.sin() * heading.cos();
    let east = (heading.sin() * away.sin() * cos).atan2(away.cos() - sin * north);
    let longitude = from.longitude_deg + east.to_degrees();
    let longitude = longitude - 360.0 * (longitude / 360.0).round();
    Target::new(north.asin().to_degrees(), longitude, 0.0)
}

// ---- The third set: the edges ----

/// What was found for one outline, one limit, and one side of that limit.
#[derive(Default)]
struct Edge {
    cases: usize,
    far_north_or_south: usize,
    across_180: usize,
    left: usize,
}

const EDGE: usize = 400;
const FAR: usize = 100;
const ACROSS: usize = 40;

/// Cases close to every limit, just inside and just outside. Satellites and moments are drawn until
/// there are enough of each kind. What a case counts as is decided by `view` and not by the outline.
fn edges(subject: &Subject) -> (Vec<(String, Edge)>, Tally) {
    let fleet = frozen_fleet();
    let mut random = Random(3);
    let mut tally = Tally::default();
    let mut found = Vec::new();
    for which in WHICH {
        for limit in LIMITS_OF_ONE {
            for inside in [false, true] {
                let mut edge = Edge::default();
                while edge.cases < EDGE || edge.far_north_or_south < FAR || edge.across_180 < ACROSS
                {
                    let (sat, t) = random_moment(&fleet, &mut random);
                    let below = sat.ground_point(t).unwrap();
                    // First those across 180 deg, then those far north or south, then any.
                    let near_180 = below.longitude_deg.abs() > 165.0;
                    let near_a_pole = below.latitude_deg.abs() > 65.0;
                    if (edge.across_180 < ACROSS && !near_180)
                        || (edge.across_180 >= ACROSS
                            && edge.far_north_or_south < FAR
                            && !near_a_pole)
                    {
                        continue;
                    }
                    let side = SIDES[edge.cases % 2];
                    let state = sat.state(t).unwrap();
                    let (incidence, squint) = aim(which, limit, inside, &mut random);
                    let place = place_at(&state, incidence, squint, side);

                    let v = view(&state, &place.site());
                    let m = margins(&v, which);
                    if !judged(&m) || near(&m) != Some((limit, inside)) || v.side != side {
                        continue;
                    }
                    let r = subject.reach(sat, t);
                    let outline = on(which.area(&r), side);
                    let crosses = outline.iter().any(|c| c[1].abs() > 180.0)
                        && outline.iter().any(|c| c[1].abs() < 180.0);
                    let far = place.latitude_deg.abs() > 70.0;
                    let wanted = if edge.across_180 < ACROSS {
                        crosses
                    } else {
                        edge.far_north_or_south >= FAR || far
                    };
                    if !wanted {
                        continue;
                    }
                    edge.cases += 1;
                    edge.across_180 += usize::from(crosses);
                    edge.far_north_or_south += usize::from(far);
                    edge.left += usize::from(side == Side::Left);
                    let open = match which {
                        Which::Outer => search_at(sat, &place, t),
                        Which::Inner => by_view(&v, which),
                    };
                    tally.cases += 1;
                    tally.judge(which, open, &v, &r, &place);
                }
                let place = if inside { "inside" } else { "outside" };
                found.push((format!("{which:?} {limit:?} {place}"), edge));
            }
        }
    }
    (found, tally)
}

/// An incidence and a squint near one limit, with the others met.
fn aim(which: Which, limit: Limit, inside: bool, random: &mut Random) -> (f64, f64) {
    let [low, high] = which.incidence();
    let sign = if inside { 1.0 } else { -1.0 };
    let off = sign * random.between(NOT_JUDGED.0, NEAR.0);
    let any_incidence = random.between(low + 0.06, high - 0.06);
    let any_squint = random.between(-44.8, 44.8);
    match limit {
        Limit::Lower => (low + off, any_squint),
        Limit::Upper => (high - off, any_squint),
        Limit::Squint => {
            let size = 45.0 - sign * random.between(NOT_JUDGED.1, NEAR.1);
            let ahead = random.unit() < 0.5;
            (any_incidence, if ahead { size } else { -size })
        }
    }
}

#[test]
fn b2_third_set_the_edges() {
    let (found, tally) = edges(&ENGINE);
    println!(
        "B2, third set: {} cases, {} wrong",
        tally.cases,
        tally.wrong.len()
    );
    println!("  {:<22} cases  left  above 70  across 180", "");
    for (name, e) in &found {
        println!(
            "  {name:<22} {:>5} {:>5} {:>9} {:>11}",
            e.cases, e.left, e.far_north_or_south, e.across_180
        );
        assert!(e.cases >= 400 && e.far_north_or_south >= 100 && e.across_180 >= 40);
    }
    assert_eq!(
        tally.judged[0] + tally.judged[1],
        tally.cases,
        "all are judged"
    );
    tally.assert_right();
}

// ---- The distance of the panel ----

#[test]
fn b2_the_distance_along_the_ground() {
    let reference: Value = serde_json::from_str(&fixture("ground-reference.json")).unwrap();
    let rows = reference["distances"].as_array().unwrap();
    assert_eq!(rows.len(), 200);
    let mut largest = 0.0_f64;
    for r in rows {
        let [a, b, c, d, expected] = [0, 1, 2, 3, 4].map(|i| r[i].as_f64().unwrap());
        let found = distance_along_ground_km(&Target::new(a, b, 0.0), &Target::new(c, d, 0.0));
        largest = largest.max((found / expected - 1.0).abs());
    }
    println!(
        "B2, distance: 200 pairs, largest difference {:.3}%",
        largest * 100.0
    );
    assert!(largest <= 0.01);
}

// ---- B5: the checks can fail ----

#[test]
fn b5_swapped_sides_fail_b2() {
    let swapped = Subject {
        swap: true,
        ..ENGINE
    };
    let (_, third) = edges(&swapped);
    let first = windows(&swapped, 10);
    println!(
        "B5, sides swapped: {} of {} wrong near the edges, {} in a tenth of the first set",
        third.wrong.len(),
        third.cases,
        first.wrong.len()
    );
    assert!(!third.wrong.is_empty() && !first.wrong.is_empty());
}

#[test]
fn b5_an_outer_limit_of_44_deg_fails_b2() {
    let mut limits = LIMITS;
    limits.allowed[1] = Sourced::assumed(44.0, "deg", "a fault, put in on purpose");
    let short = Subject {
        limits,
        swap: false,
    };
    let (_, third) = edges(&short);
    let first = windows(&short, 10);
    println!(
        "B5, 44 deg: {} of {} wrong near the edges, {} in a tenth of the first set",
        third.wrong.len(),
        third.cases,
        first.wrong.len()
    );
    assert!(!third.wrong.is_empty() && !first.wrong.is_empty());
}
