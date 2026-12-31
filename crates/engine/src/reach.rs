//! The area a satellite can reach at one moment, as outlines on the ground.
//!
//! [`crate::search`] stays at one place and asks when a satellite can see it. This file stays at
//! one moment and asks which places the satellite can see. The limits are the same, and so are the
//! angles: both come from [`crate::geometry::view`].
//!
//! ```text
//!             \   ahead   /
//!     left     \    ^    /     right
//!  far   near   \   |   /   near   far
//!   (      (     \  o  /     )      )
//!                /     \
//!               /       \
//!
//!   o          the satellite, seen from above
//!   \ and /    squint 45 deg, ahead and behind
//!   ( and )    incidence: 5 deg at the near edge, 45 deg at the far one
//! ```
//!
//! So each area is a quarter of a ring. Between the two is a gap under the satellite, where the look
//! is too steep.
//!
//! It takes one state of a satellite and not a satellite, so a test can hand it a made-up one.

use serde::Serialize;

use crate::earth::{
    distance_along_ground_km, GroundPoint, Site, Target, EQUATORIAL_RADIUS, FLATTENING, MEAN_RADIUS,
};
use crate::frames::FixedState;
use crate::geometry::{axes, view, Axes, Side};
use crate::limits::{INCIDENCE_MAX, INCIDENCE_MIN, QUALITY_MAX, QUALITY_MIN, SQUINT_MAX};
use crate::orbit::Fleet;
use crate::sourced::{Check, Sourced};
use crate::time::Utc;
use crate::vector::Vec3;

/// The limits that the outlines are drawn from.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Limits {
    pub allowed: [Sourced; 2],
    pub good: [Sourced; 2],
    pub squint: Sourced,
}

/// Those of the search.
pub const LIMITS: Limits = Limits {
    allowed: [INCIDENCE_MIN, INCIDENCE_MAX],
    good: [QUALITY_MIN, QUALITY_MAX],
    squint: SQUINT_MAX,
};

/// How far apart two neighbouring corners may be, in degrees: of squint, along an edge of one
/// incidence, and of incidence, along an edge of one squint.
///
/// A map joins corners by straight lines, and the true edge is curved. With these steps a line is
/// at most 0.02 deg of incidence or 0.03 deg of squint off the true edge. Measured, on 150 random
/// satellites and moments.
const SQUINT_STEP: f64 = 2.5;
const INCIDENCE_STEP: f64 = 1.25;

/// A corner is found when its incidence is this close to the one wanted, in degrees. On the ground
/// that is 2 mm or less.
const INCIDENCE_RESOLUTION: f64 = 1e-7;

/// Latitude and longitude, in degrees.
pub type Corner = [f64; 2];

/// The outline on each side. Closed: the last corner joins the first.
///
/// `None` when it holds a pole, which no flat map with straight meridians can draw, and when the
/// elements are too old.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Area {
    pub left: Option<Vec<Corner>>,
    pub right: Option<Vec<Corner>>,
}

/// What a satellite can reach at one moment, with what it was worked out from.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Reach {
    pub time: Utc,
    pub elements_age: Check,
    pub height_km: f64,
    /// From the point below the satellite to the near edge, straight out to the right.
    pub nearest_km: f64,
    /// The same, to the far edge.
    pub farthest_km: f64,
    /// The round Earth of the two distances.
    pub radius: Sourced,
    pub limits: Limits,
    /// 5 to 45 deg of incidence.
    pub allowed: Area,
    /// 20 to 40 deg.
    pub good: Area,
}

/// The reach of one satellite of a list, or `None` where the orbit model gives no position.
pub fn of_satellite(fleet: &Fleet, satellite: usize, utc: Utc) -> Result<Option<Reach>, String> {
    let satellite = fleet.satellite(satellite)?;
    Ok(satellite
        .state(utc)
        .ok()
        .map(|state| reach(&state, utc, satellite.identity.age_check(utc), &LIMITS)))
}

/// The reach from one state.
///
/// With elements past their age limit there are no outlines. The search gives no opportunity then,
/// and an area would promise what it denies.
pub fn reach(state: &FixedState, time: Utc, elements_age: Check, limits: &Limits) -> Reach {
    let below = GroundPoint::below(state.position);
    let straight_out = |incidence: Sourced| {
        let edge = place_at(state, incidence.value(), 0.0, Side::Right);
        distance_along_ground_km(&below.on_the_ground(), &edge)
    };
    let draw = |incidence: [Sourced; 2], side| {
        let outline = |side| {
            let [near, far] = incidence.map(|i| i.value());
            outline(state, [near, far], limits.squint.value(), side)
        };
        elements_age.passed().then(|| outline(side)).flatten()
    };
    let area = |incidence| Area {
        left: draw(incidence, Side::Left),
        right: draw(incidence, Side::Right),
    };
    Reach {
        time,
        elements_age,
        height_km: below.height_km,
        nearest_km: straight_out(limits.allowed[0]),
        farthest_km: straight_out(limits.allowed[1]),
        radius: MEAN_RADIUS,
        limits: *limits,
        allowed: area(limits.allowed),
        good: area(limits.good),
    }
}

/// The place on the ground that a satellite sees at a given incidence, squint and side.
pub fn place_at(state: &FixedState, incidence_deg: f64, squint_deg: f64, side: Side) -> Target {
    let site = Eye::new(state).look(incidence_deg, squint_deg, side);
    let (latitude, longitude) = site.latitude_and_longitude();
    Target::new(latitude, longitude, 0.0)
}

/// A satellite that looks around.
struct Eye<'a> {
    state: &'a FixedState,
    axes: Axes,
    /// From the Earth's centre, in km.
    distance_km: f64,
}

impl<'a> Eye<'a> {
    fn new(state: &'a FixedState) -> Self {
        Self {
            state,
            axes: axes(state),
            distance_km: state.position.length(),
        }
    }

    /// Finds the point of the ground with the given incidence, squint and side.
    ///
    /// **Squint is easy.** It is an angle in the satellite's own level plane, so it can be set: choose
    /// the level direction that points that far ahead of straight out. What is left is one unknown,
    /// how far to **turn** the look from straight down towards that direction.
    ///
    /// **Incidence is an angle at the ground,** and where the ground is hit is not known yet. On a
    /// round Earth there is a triangle: the centre, the satellite and the place. By the law of sines
    ///
    /// ```text
    ///  satellite                 r sin(turn) = R sin(incidence)
    ///      |\
    ///      | \  turn
    ///    r |  \                  r: the satellite's distance from the centre
    ///      |   \                 R: the Earth's radius
    ///      |    x  place
    ///      |   /
    ///      |  / R
    ///      | /
    ///      centre
    /// ```
    ///
    /// So the first try is `turn = asin(R sin(incidence) / r)`. The Earth is not quite round, and
    /// this try is up to 0.25 deg of incidence off.
    ///
    /// **Then correct it.** Look there, ask [`view`] for the true incidence, and see how much is
    /// missing. The same triangle says how much more to turn for it: the slope of the law of sines,
    ///
    /// ```text
    /// r cos(turn) d(turn) = R cos(incidence) d(incidence)
    /// ```
    ///
    /// The triangle's slope is right to 0.4% or better, so each round leaves less than 1/250 of the
    /// error. The third or the fourth look is within [`INCIDENCE_RESOLUTION`]. Halving the error each
    /// time, as bisection does, would take over 20. This is Newton's method, with a slope from a simpler Earth.
    fn look(&self, incidence_deg: f64, squint_deg: f64, side: Side) -> Site {
        let (ahead, out) = squint_deg.to_radians().sin_cos();
        let out = match side {
            Side::Right => out,
            Side::Left => -out,
        };
        let level = self.axes.ahead * ahead + self.axes.right * out;

        let (sin, cos) = incidence_deg.to_radians().sin_cos();
        let radius = MEAN_RADIUS.value();
        let mut turn = (radius * sin / self.distance_km).asin();
        // Four looks are enough. The rest is a guard, so that nothing can run for ever.
        for _ in 0..20 {
            let site = self.meet(self.axes.down * turn.cos() + level * turn.sin());
            let missing = incidence_deg - view(self.state, &site).incidence_deg;
            if missing.abs() < INCIDENCE_RESOLUTION {
                return site;
            }
            turn += missing.to_radians() * radius * cos / (self.distance_km * turn.cos());
        }
        self.meet(self.axes.down * turn.cos() + level * turn.sin())
    }

    /// Where a line of sight first meets the ground, and which way is up there.
    ///
    /// **Stretch the world along its axis until the Earth is a ball.** Dividing every z by `1 - f`
    /// does it. A straight line stays straight, and meets the ball at the same number of km along it.
    /// On a ball of radius `a` the line `p + s d` meets the ground where its length is `a`:
    ///
    /// ```text
    /// (d . d) s^2 + 2 (p . d) s + (p . p - a^2) = 0
    /// ```
    ///
    /// The smaller of the two solutions is the near side of the Earth. It is written in the form that
    /// subtracts no two nearly equal numbers.
    ///
    /// The root always exists here. It would not if the line missed the Earth, and at 45 deg of
    /// incidence a line goes deep below the horizon.
    ///
    /// **Up** is at right angles to the ground: the slope of `x^2 + y^2 + (z / (1 - f))^2`.
    fn meet(&self, line: Vec3) -> Site {
        let squeeze = 1.0 / (1.0 - FLATTENING.value());
        let stretch = |v: Vec3| Vec3::new(v.x, v.y, v.z * squeeze);
        let (p, d) = (stretch(self.state.position), stretch(line));
        let a = EQUATORIAL_RADIUS.value();
        let (dd, pd, height) = (d.dot(d), p.dot(d), p.dot(p) - a * a);
        let along = height / (-pd + (pd * pd - dd * height).sqrt());

        let position = self.state.position + line * along;
        let up = Vec3::new(position.x, position.y, position.z * squeeze * squeeze).unit();
        Site { position, up }
    }
}

/// The corners around one area, or `None` if it holds a pole.
///
/// **Once around, in order:** along the near edge from behind to ahead, out along the side that
/// looks ahead, back along the far edge, and in along the side that looks behind.
///
/// **Longitudes run on.** From 179 deg one step east is 181 here, not -179, so that the corners can
/// be joined without a line across the whole map. Each longitude is taken as near as possible to the
/// one before it, and the first to the satellite's own.
///
/// **A pole inside.** Walk around a town, always facing the way you go, and at the end you have turned
/// once. Walk around the pole, and your longitude has gone once around too, by 360 deg. If no pole
/// is inside it comes back to where it was. So the sum of the steps tells.
fn outline(
    state: &FixedState,
    [near, far]: [f64; 2],
    squint: f64,
    side: Side,
) -> Option<Vec<Corner>> {
    let eye = Eye::new(state);
    // From `a` towards `b`, without `b`: the next edge begins there.
    let steps = |a: f64, b: f64, largest: f64| {
        let n = ((b - a).abs() / largest).ceil().max(1.0) as usize;
        (0..n).map(move |k| a + (b - a) * k as f64 / n as f64)
    };
    let around = steps(-squint, squint, SQUINT_STEP)
        .map(|s| (near, s))
        .chain(steps(near, far, INCIDENCE_STEP).map(|i| (i, squint)))
        .chain(steps(squint, -squint, SQUINT_STEP).map(|s| (far, s)))
        .chain(steps(far, near, INCIDENCE_STEP).map(|i| (i, -squint)));

    // The short way from one longitude to another, -180 to 180.
    let short_way = |from: f64, to: f64| {
        let way = to - from;
        way - 360.0 * (way / 360.0).round()
    };
    let own = state.position.y.atan2(state.position.x).to_degrees();
    let mut before = own;
    let mut corners: Vec<Corner> = Vec::with_capacity(140);
    for (incidence, squint) in around {
        let (latitude, longitude) = eye.look(incidence, squint, side).latitude_and_longitude();
        before += short_way(before, longitude);
        corners.push([latitude, before]);
    }
    let first = corners[0][1];
    let turned = before + short_way(before, first) - first;
    (turned.abs() < 180.0).then_some(corners)
}
