//! From latitude and longitude to a point, and which way is up there.
//!
//! The Earth is wider at the equator than through the poles by 43 km. The model is WGS84, an
//! ellipse turned about the Earth's axis. It is smooth: no mountains, no sea level bumps.

use serde::Serialize;

use crate::sourced::Sourced;
use crate::vector::{angle_between, Vec3};

const WGS84: &str = "NGA.STND.0036, World Geodetic System 1984";
const WGS84_URL: &str = "https://earth-info.nga.mil/index.php?dir=wgs84&action=wgs84";

/// Half the width of the ellipse, from the Earth's centre to the equator.
pub const EQUATORIAL_RADIUS: Sourced = Sourced::published(6_378.137, "km", WGS84, WGS84_URL);

/// How much shorter the way to the pole is, as a fraction: 1 part in 298.
pub const FLATTENING: Sourced = Sourced::published(1.0 / 298.257_223_563, "", WGS84, WGS84_URL);

/// The radius of a round Earth of about the same size: the mean of the three half-widths (IUGG).
pub const MEAN_RADIUS: Sourced = Sourced::assumed(
    6_371.0,
    "km",
    "Distances along the ground are taken over a round Earth. That is up to about 0.6% off the way \
     over the ellipsoid.",
);

/// Height above that round Earth. Rough on purpose: up to 15 km off
/// the height above the ellipsoid. It only sorts satellites into low and less low, so that the
/// engine and the check behind [`crate::limits::timing_error`] sort them the same way.
pub fn rough_height_km(position: Vec3) -> f64 {
    position.length() - MEAN_RADIUS.value()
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

impl Site {
    /// Latitude and longitude, in degrees. The way back from [`Target::site`], for a point on the
    /// ground: latitude is the angle of `up` above the equator's plane, and nothing else is needed.
    pub fn latitude_and_longitude(&self) -> (f64, f64) {
        let level = (self.up.x * self.up.x + self.up.y * self.up.y).sqrt();
        (
            self.up.z.atan2(level).to_degrees(),
            self.up.y.atan2(self.up.x).to_degrees(),
        )
    }
}

/// Where a satellite is on a map: the point of the ground straight below it, and its height.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct GroundPoint {
    pub latitude_deg: f64,
    pub longitude_deg: f64,
    /// Above the ellipsoid, along the vertical.
    pub height_km: f64,
}

impl GroundPoint {
    /// The way back from [`Target::site`], for a point high above the ground.
    ///
    /// **Longitude is easy:** the Earth is round that way.
    ///
    /// **Latitude is not.** It is the direction of the vertical that runs through the satellite, and
    /// that vertical does not come from the Earth's centre. It crosses the axis lower down, by
    /// `e2 n sin(lat)`: that is what the factor `1 - e2` in [`Target::site`] did. So
    ///
    /// ```text
    /// tan(lat) = (z + e2 n sin(lat)) / (distance from the axis)
    /// ```
    ///
    /// with the latitude on both sides. Begin with the line to the Earth's centre, which is up to 0.18
    /// deg wrong. Put it in on the right, and a better one comes out on the left. As `e2` is
    /// 1/149, each round makes the error at least 149 times smaller. After five it is below what
    /// the digits can hold.
    ///
    /// **Height** is what is left of the position along `up` when the part inside the Earth is taken
    /// away. That part is `n cos^2 + n (1 - e2) sin^2`, or `a sqrt(1 - e2 sin^2)`.
    pub fn below(position: Vec3) -> Self {
        let f = FLATTENING.value();
        let (a, e2) = (EQUATORIAL_RADIUS.value(), f * (2.0 - f));
        let Vec3 { x, y, z } = position;
        let from_axis = (x * x + y * y).sqrt();

        let r = position.length();
        let (mut sin, mut cos) = (z / r, from_axis / r);
        for _ in 0..5 {
            let n = a / (1.0 - e2 * sin * sin).sqrt();
            let rise = z + e2 * n * sin;
            let length = (from_axis * from_axis + rise * rise).sqrt();
            (sin, cos) = (rise / length, from_axis / length);
        }
        Self {
            latitude_deg: sin.atan2(cos).to_degrees(),
            longitude_deg: y.atan2(x).to_degrees(),
            height_km: from_axis * cos + z * sin - a * (1.0 - e2 * sin * sin).sqrt(),
        }
    }

    pub fn on_the_ground(&self) -> Target {
        Target::new(self.latitude_deg, self.longitude_deg, 0.0)
    }
}

/// How far it is from one place to another along the ground, in km, on a round Earth.
///
/// The two verticals differ by an angle. On a ball that is also the angle at its centre, and
/// an angle times the radius is the length of the arc.
pub fn distance_along_ground_km(a: &Target, b: &Target) -> f64 {
    angle_between(a.site().up, b.site().up) * MEAN_RADIUS.value()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_point_comes_back_to_its_latitude_longitude_and_height() {
        for latitude in [-90.0, -89.99, -45.0, -0.2, 0.0, 30.0, 60.17, 89.5, 90.0] {
            for longitude in [-179.9, -78.5, 0.0, 24.94, 180.0] {
                for height_km in [0.0, 300.0, 550.0, 2_000.0] {
                    let place = Target::new(latitude, longitude, height_km * 1000.0);
                    let found = GroundPoint::below(place.site().position);
                    assert!((found.latitude_deg - latitude).abs() < 1e-9, "{place:?}");
                    assert!((found.height_km - height_km).abs() < 1e-8, "{place:?}");
                    // At a pole every longitude is the same place.
                    if latitude.abs() < 90.0 {
                        assert!((found.longitude_deg - longitude).abs() < 1e-9, "{place:?}");
                    }
                }
            }
        }
    }

    #[test]
    fn a_quarter_of_the_way_around_is_ten_thousand_km() {
        let (equator, pole) = (Target::new(0.0, 0.0, 0.0), Target::new(90.0, 0.0, 0.0));
        let way = distance_along_ground_km(&equator, &pole);
        assert!((way - 10_007.5).abs() < 0.1, "{way}");
    }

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
