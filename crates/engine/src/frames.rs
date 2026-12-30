//! From axes fixed to the stars to axes fixed to the Earth.
//!
//! Both sets of axes have their origin at the Earth's centre and share the z axis, the Earth's
//! axis of rotation. They differ in x:
//!
//! - **TEME** (true equator, mean equinox): x points to the spring equinox. It does not turn.
//!   This is the frame that SGP4 answers in.
//! - **Earth-fixed**: x points to latitude 0, longitude 0. It turns with the ground. In it a town
//!   has one position for ever, which is why every angle in this project is worked out here.
//!
//! So one becomes the other by a single rotation about z, by the sidereal angle.

use serde::Serialize;

use crate::time::{sidereal_angle, sidereal_rate, Utc};
use crate::vector::Vec3;

/// Position in km and velocity in km/s, in TEME. A type of its own, so that it cannot be passed
/// where an Earth-fixed one is wanted.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TemeState {
    pub position: Vec3,
    pub velocity: Vec3,
}

/// Position in km and velocity in km/s, as seen by somebody standing on the turning Earth.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct FixedState {
    pub position: Vec3,
    pub velocity: Vec3,
}

/// The change of frame, at the Earth's angle for that moment.
pub fn to_earth_fixed(teme: TemeState, utc: Utc) -> FixedState {
    rotate(teme, sidereal_angle(utc), sidereal_rate(utc))
}

/// The change of frame for an Earth turned by `angle` (rad) and turning at `rate` (rad/s).
///
/// **Position.** The axes turn east by `angle`, so a point that stays still among the stars
/// appears to turn west by as much.
///
/// **Velocity** needs one more step. Rotating the arrow only says how it looks along the new
/// axes. But the new axes move: a satellite that hangs still among the stars drifts west for
/// somebody on the ground. That drift is `w x r`, with `w` the Earth's rotation as a vector
/// along z, and it is taken away:
///
/// ```text
/// v_fixed = R v_teme - w x r_fixed        w x r = (-w y, w x, 0)
/// ```
///
/// For a satellite at 550 km it is up to 0.5 km/s out of 7.6. Leaving it out turns the direction
/// of flight over the ground by up to 4 degrees, and squint with it.
pub fn rotate(teme: TemeState, angle: f64, rate: f64) -> FixedState {
    let (sin, cos) = angle.sin_cos();
    let turn = |v: Vec3| Vec3::new(cos * v.x + sin * v.y, -sin * v.x + cos * v.y, v.z);
    let position = turn(teme.position);
    let drift = Vec3::new(-rate * position.y, rate * position.x, 0.0);
    FixedState {
        position,
        velocity: turn(teme.velocity) - drift,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_quarter_turn_takes_the_y_axis_to_the_x_axis() {
        let star = TemeState {
            position: Vec3::new(0.0, 7000.0, 0.0),
            velocity: Vec3::new(0.0, 0.0, 0.0),
        };
        let fixed = rotate(star, std::f64::consts::FRAC_PI_2, 0.0);
        assert!((fixed.position - Vec3::new(7000.0, 0.0, 0.0)).length() < 1e-9);
    }

    /// The velocity must be the slope of the position in the same frame. This is what fails if
    /// the Earth's rotation is left out.
    #[test]
    fn velocity_is_the_slope_of_position() {
        let v = Vec3::new(-3.0, 1.0, 6.9);
        let at = |dt: f64| TemeState {
            position: Vec3::new(4000.0, 5000.0, 2500.0) + v * dt,
            velocity: v,
        };
        let t = 1_798_646_400.0;
        let slope = (to_earth_fixed(at(1.0), t + 1.0).position
            - to_earth_fixed(at(-1.0), t - 1.0).position)
            * 0.5;
        let error = (slope - to_earth_fixed(at(0.0), t).velocity).length();
        assert!(error < 1e-6, "{error} km/s");
    }
}
