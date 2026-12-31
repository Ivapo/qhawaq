//! From latitude and longitude to a point, and which way is up there.
//!
//! The Earth is wider at the equator than through the poles by 43 km. The model is WGS84, an
//! ellipse turned about the Earth's axis. It is smooth: no mountains, no sea level bumps.

use serde::Serialize;

use crate::sourced::Sourced;
use crate::vector::Vec3;

const WGS84: &str = "NGA.STND.0036, World Geodetic System 1984";
const WGS84_URL: &str = "https://earth-info.nga.mil/index.php?dir=wgs84&action=wgs84";

/// Half the width of the ellipse, from the Earth's centre to the equator.
pub const EQUATORIAL_RADIUS: Sourced = Sourced::published(6_378.137, "km", WGS84, WGS84_URL);

/// How much shorter the way to the pole is, as a fraction: 1 part in 298.
pub const FLATTENING: Sourced = Sourced::published(1.0 / 298.257_223_563, "", WGS84, WGS84_URL);

/// Height above a round Earth of 6,371 km, its mean radius (IUGG). Rough on purpose: up to 15 km off
/// the height above the ellipsoid. It only sorts satellites into low and less low, so that the
/// engine and the check behind [`crate::limits::timing_error`] sort them the same way.
pub fn rough_height_km(position: Vec3) -> f64 {
    position.length() - 6_371.0
}

/// What is said when a latitude or a longitude is out of range.
pub const NOT_A_PLACE: &str = "Latitude goes from -90 to 90, longitude from -180 to 180";

/// A place, as a person gives it.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Target {
    /// North is positive, -90 to 90.
    pub latitude_deg: f64,
    /// East is positive, -180 to 180.
    pub longitude_deg: f64,
    /// Above the ellipsoid, which is not quite the height above the sea.
    pub height_m: f64,
}

/// The same place, as the geometry needs it: Earth-fixed, in km.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Site {
    pub position: Vec3,
    /// The local vertical, a unit vector away from the ground.
    pub up: Vec3,
}

impl Target {
    pub fn new(latitude_deg: f64, longitude_deg: f64, height_m: f64) -> Self {
        Self {
            latitude_deg,
            longitude_deg,
            height_m,
        }
    }

    /// Whether the numbers name a place on Earth. If not, the answer is [`NOT_A_PLACE`].
    pub fn is_valid(&self) -> bool {
        self.latitude_deg.abs() <= 90.0 && self.longitude_deg.abs() <= 180.0
    }

    /// The point and its vertical.
    ///
    /// **The vertical first.** Latitude on a map is the angle between the equator's plane and
    /// the local vertical, not the line to the Earth's centre. So latitude and longitude give
    /// `up` directly, as on a perfect sphere.
    ///
    /// **Then the point.** Go back down the vertical from the surface until you meet the Earth's
    /// axis. That length is `n`. On a sphere it would be the radius. Here it grows from
    /// 6,378 km at the equator to 6,400 km at the poles, where the ground is flatter. Seen from
    /// above, the point is `n cos(lat)` from the axis. Along the axis, the flattening shortens
    /// the way by the factor `1 - e2`.
    ///
    /// On an ellipse the vertical misses the Earth's centre by up to 21 km, and the two
    /// directions differ by up to 0.19 deg. That is 19 times the tolerance of gate A1.
    pub fn site(&self) -> Site {
        let (sin_lat, cos_lat) = self.latitude_deg.to_radians().sin_cos();
        let (sin_lon, cos_lon) = self.longitude_deg.to_radians().sin_cos();
        let up = Vec3::new(cos_lat * cos_lon, cos_lat * sin_lon, sin_lat);

        let f = FLATTENING.value();
        // e2 is the square of the ellipse's eccentricity.
        let e2 = f * (2.0 - f);
        let n = EQUATORIAL_RADIUS.value() / (1.0 - e2 * sin_lat * sin_lat).sqrt();
        let surface = Vec3::new(n * up.x, n * up.y, n * (1.0 - e2) * up.z);
        Site {
            position: surface + up * (self.height_m / 1000.0),
            up,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_equator_and_the_pole_are_where_wgs84_puts_them() {
        let equator = Target::new(0.0, 0.0, 0.0).site();
        assert!((equator.position - Vec3::new(6_378.137, 0.0, 0.0)).length() < 1e-9);
        // The polar radius that WGS84 lists: 6,356.752 314 245 km.
        let pole = Target::new(90.0, 0.0, 0.0).site();
        assert!((pole.position - Vec3::new(0.0, 0.0, 6_356.752_314_245)).length() < 1e-9);
    }

    #[test]
    fn up_is_at_right_angles_to_the_surface() {
        // Two points 20 m apart, north and south of the place: the line between them is level.
        let place = Target::new(47.0, 11.0, 0.0);
        let north = Target::new(47.0 + 1e-4, 11.0, 0.0).site().position;
        let south = Target::new(47.0 - 1e-4, 11.0, 0.0).site().position;
        assert!((north - south).unit().dot(place.site().up).abs() < 1e-8);
        // The line from the Earth's centre is not vertical there: it is 0.19 deg off.
        let site = place.site();
        let off = site.position.unit().dot(site.up).acos().to_degrees();
        assert!((off - 0.19).abs() < 0.005, "{off}");
    }

    #[test]
    fn height_goes_along_the_vertical() {
        let low = Target::new(-33.9, 18.4, 0.0).site();
        let high = Target::new(-33.9, 18.4, 1000.0).site();
        assert!((high.position - low.position - low.up).length() < 1e-9);
    }
}
