//! Incidence, side and squint: the angles that decide everything.
//!
//! A radar satellite looks to its side. Two questions decide if it can image a place:
//!
//! - **From the ground: how high does the satellite stand?** That is *incidence*, the angle
//!   between straight up and the line to the satellite. 0 is overhead, 90 is on the horizon.
//! - **From the satellite: how far forward or back must it look?** That is *squint*. 0 is
//!   straight out to the side ("broadside"), +90 straight ahead, -90 straight behind.
//!
//! Everything is Earth-fixed (see [`crate::frames`]), so the target stands still and the
//! velocity is the one over the ground.

use serde::Serialize;

use crate::earth::Site;
use crate::frames::FixedState;
use crate::vector::Vec3;

/// The side of its path the satellite looks to.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Side {
    Left,
    Right,
}

/// How a satellite and a place see each other at one moment.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct View {
    /// Unit vector from the satellite to the target.
    pub line_of_sight: Vec3,
    pub distance_km: f64,
    pub incidence_deg: f64,
    pub squint_deg: f64,
    pub side: Side,
    /// How much of the line of sight points forward along the satellite's path. Zero at zero
    /// squint, and smooth there, so the search looks for its root.
    pub forward: f64,
}

impl View {
    /// Height above the horizon. The other half of the right angle that incidence starts from.
    pub fn elevation_deg(&self) -> f64 {
        90.0 - self.incidence_deg
    }
}

/// The view at one moment.
pub fn view(satellite: &FixedState, site: &Site) -> View {
    let to_target = site.position - satellite.position;
    let distance_km = to_target.length();
    let line_of_sight = to_target * (1.0 / distance_km);

    // INCIDENCE. Two unit vectors at the target: up, and the way to the satellite.
    let to_satellite = -line_of_sight;
    let incidence_deg = angle_between(site.up, to_satellite).to_degrees();

    // SQUINT AND SIDE. Three directions at the satellite, at right angles to each other.
    //   down:  to the Earth's centre.
    //   right: at right angles to down and to the velocity. "down x velocity" gives right and
    //          not left: flying north, down x north = east.
    //   ahead: the part of the velocity that is level. Real orbits climb and sink a little, so
    //          the velocity itself is not quite level.
    let down = -satellite.position.unit();
    let right = down.cross(satellite.velocity).unit();
    let ahead = right.cross(down);

    // The line of sight, taken apart along the two level directions. Its down part plays no
    // role: squint is measured in the level plane.
    let forward = line_of_sight.dot(ahead);
    let sideways = line_of_sight.dot(right);

    View {
        line_of_sight,
        distance_km,
        incidence_deg,
        // The size of `sideways`, not its sign: squint says how far ahead, `side` says which side.
        squint_deg: forward.atan2(sideways.abs()).to_degrees(),
        side: if sideways >= 0.0 {
            Side::Right
        } else {
            Side::Left
        },
        forward,
    }
}

/// The angle between two unit vectors, in radians.
///
/// `acos` of the dot product is the textbook way, but the cosine is flat near zero: at 0.01 deg
/// it differs from 1 by 1.5e-8, and most of the digits are gone. The sine is steep there, and
/// `atan2` uses both, so it is good at every angle.
pub fn angle_between(a: Vec3, b: Vec3) -> f64 {
    a.cross(b).length().atan2(a.dot(b))
}

/// How fast the distance grows, in km/s.
///
/// Only the part of the velocity along the line of sight changes the distance. While the
/// satellite comes closer this is negative, and afterwards positive. It is zero at the closest
/// approach, where the line of sight is at right angles to the velocity. That zero is far
/// easier to find exactly than the bottom of the distance curve, which is flat.
pub fn range_rate(satellite: &FixedState, site: &Site) -> f64 {
    (satellite.position - site.position)
        .unit()
        .dot(satellite.velocity)
}

/// How fast the satellite climbs in the target's sky: the rate of change of cos(incidence),
/// per second. It is positive while incidence falls, and zero at the least incidence.
///
/// With `u` the unit vector to the satellite and `r` the distance, `cos(incidence) = up . u`, and
/// only the part of the velocity across the line of sight turns `u`:
///
/// ```text
/// du/dt = (v - u (u . v)) / r
/// ```
pub fn climb_rate(satellite: &FixedState, site: &Site) -> f64 {
    let to_satellite = satellite.position - site.position;
    let u = to_satellite.unit();
    let across = satellite.velocity - u * u.dot(satellite.velocity);
    site.up.dot(across) / to_satellite.length()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::earth::Target;

    /// A satellite flying north over the equator at longitude 0, 600 km up.
    fn northbound() -> FixedState {
        FixedState {
            position: Vec3::new(6_978.137, 0.0, 0.0),
            velocity: Vec3::new(0.0, 0.0, 7.5),
        }
    }

    fn seen_from(latitude: f64, longitude: f64) -> View {
        view(&northbound(), &Target::new(latitude, longitude, 0.0).site())
    }

    #[test]
    fn overhead_is_zero_incidence() {
        assert!(seen_from(0.0, 0.0).incidence_deg < 1e-9);
    }

    #[test]
    fn east_is_right_of_a_satellite_flying_north() {
        assert_eq!(seen_from(0.0, 5.0).side, Side::Right);
        assert_eq!(seen_from(0.0, -5.0).side, Side::Left);
        // Straight out to the side: no squint on either.
        assert!(seen_from(0.0, 5.0).squint_deg.abs() < 1e-9);
        assert!(seen_from(0.0, -5.0).squint_deg.abs() < 1e-9);
    }

    #[test]
    fn a_target_ahead_has_positive_squint() {
        assert!(seen_from(3.0, 3.0).squint_deg > 40.0);
        assert!(seen_from(-3.0, 3.0).squint_deg < -40.0);
    }

    /// A triangle that can be done on paper. Seen from the Earth's centre the target is 5 deg
    /// away from the satellite. With R = 6378.137 and r = 6978.137, tan(incidence) =
    /// r sin(5) / (r cos(5) - R).
    #[test]
    fn incidence_matches_the_triangle_on_paper() {
        let (r, big_r) = (6_978.137_f64, 6_378.137_f64);
        let five = 5.0_f64.to_radians();
        let by_hand = (r * five.sin()).atan2(r * five.cos() - big_r).to_degrees();
        assert!((seen_from(0.0, 5.0).incidence_deg - by_hand).abs() < 1e-9);
    }

    /// Both rates must be the slopes of what they say they are.
    #[test]
    fn the_rates_are_slopes() {
        let site = Target::new(2.0, 4.0, 0.0).site();
        let now = northbound();
        let after = |dt: f64| FixedState {
            position: now.position + now.velocity * dt,
            velocity: now.velocity,
        };
        let slope = |f: &dyn Fn(&View) -> f64| {
            (f(&view(&after(0.01), &site)) - f(&view(&after(-0.01), &site))) / 0.02
        };
        let range = slope(&|v| v.distance_km);
        let climb = slope(&|v| v.incidence_deg.to_radians().cos());
        assert!((range - range_rate(&now, &site)).abs() < 1e-7);
        assert!((climb - climb_rate(&now, &site)).abs() < 1e-9);
    }
}
