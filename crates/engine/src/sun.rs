//! Where the Sun is, how high it stands over a place, and when it is day there.
//!
//! A radar needs no daylight. The Sun is here because a person who picks a place thinks in days
//! and nights, and because the map is dark where it is night.
//!
//! ```text
//! moment  ->  the Sun among the stars  ->  the Sun over the turning Earth  ->  elevation
//! ```
//!
//! The first step is the only new one. The second is the rotation of [`crate::frames`], and the
//! third uses the vertical of [`crate::earth`].

use serde::Serialize;

use crate::earth::{Target, NOT_A_PLACE};
use crate::limits::DAYLIGHT;
use crate::sourced::{Check, Sourced};
use crate::time::{bisect, days_since_j2000, sidereal_angle, Edge, Utc};
use crate::vector::Vec3;

// The Sun's place, from "Approximate Solar Coordinates", US Naval Observatory:
// https://aa.usno.navy.mil/faq/sun_approx. Published as good to about 1 arcminute (0.017 deg)
// within two centuries of 2000. All in degrees, and in degrees for each day since J2000.

/// The mean anomaly: how far the Earth is along its orbit, from the point nearest the Sun, if it
/// moved at an even speed. One turn in 365.26 days.
const ANOMALY: (f64, f64) = (357.529, 0.985_600_28);
/// The mean longitude: where the Sun would stand among the stars, at an even speed. It is counted
/// from the spring equinox, so it is 0 in March and 90 in June.
const MEAN_LONGITUDE: (f64, f64) = (280.459, 0.985_647_36);
/// How far the true Sun runs ahead of the even one, or behind it, at most.
const UNEVEN_1: f64 = 1.915;
const UNEVEN_2: f64 = 0.020;
/// The tilt of the Earth's axis, and how slowly it changes.
const TILT: (f64, f64) = (23.439, -0.000_000_36);

/// How far the Sun is along its yearly path among the stars, in degrees from the spring equinox.
///
/// **Seen from the Earth, the Sun goes round once a year**, about 1 deg a day. It is the Earth that
/// moves, but the direction is the same line seen from the other end.
///
/// **It does not go evenly.** The Earth's orbit is slightly oval. In January the Earth is nearest
/// to the Sun and moves fastest, in July farthest and slowest. So start from a Sun that goes evenly,
/// and add how far the true one is ahead: up to 1.9 deg, first one way and half a year later the
/// other. The sine of the anomaly has just that rhythm. The second, small sine is there because an
/// oval is not quite a circle moved to one side.
pub fn ecliptic_longitude_deg(utc: Utc) -> f64 {
    let days = days_since_j2000(utc);
    let anomaly = (ANOMALY.0 + ANOMALY.1 * days).to_radians();
    let even = MEAN_LONGITUDE.0 + MEAN_LONGITUDE.1 * days;
    even + UNEVEN_1 * anomaly.sin() + UNEVEN_2 * (2.0 * anomaly).sin()
}

/// The direction of the Sun from the Earth, as a unit vector in Earth-fixed axes.
pub fn direction(utc: Utc) -> Vec3 {
    direction_for(ecliptic_longitude_deg(utc), utc)
}

/// The same, for a Sun at a given place on its path. The tests use it to put the Sun wrong.
///
/// **The tilt.** The Sun's path is a circle around the sky, but not above the equator: the Earth's
/// axis leans, so the circle is tilted by 23.4 deg. The two meet at the spring equinox, which is the
/// x axis. So x stays as it is, and what would lie along y is shared between y and z. That z is why
/// there are seasons: in June the Sun stands north of the equator, in December south of it.
///
/// **The turning Earth.** Then the same rotation as for a satellite, by the sidereal angle. After it
/// the vector points to where on Earth the Sun is overhead.
///
/// The Sun is taken to be infinitely far, so the direction is the same from everywhere on Earth.
/// The true one differs by up to 0.0024 deg.
pub fn direction_for(ecliptic_longitude_deg: f64, utc: Utc) -> Vec3 {
    let (sin_path, cos_path) = ecliptic_longitude_deg.to_radians().sin_cos();
    let tilt = (TILT.0 + TILT.1 * days_since_j2000(utc)).to_radians();
    let (sin_tilt, cos_tilt) = tilt.sin_cos();
    let stars = Vec3::new(cos_path, cos_tilt * sin_path, sin_tilt * sin_path);

    let (sin, cos) = sidereal_angle(utc).sin_cos();
    Vec3::new(
        cos * stars.x + sin * stars.y,
        -sin * stars.x + cos * stars.y,
        stars.z,
    )
}

/// The Sun's elevation from its direction, in degrees above the horizon.
///
/// The sine of the elevation is `up . sun`: how much of the Sun's direction points straight up. With
/// `up` written out by latitude and longitude (see [`Target::site`]) it is
///
/// ```text
/// sin(elevation) = sin(lat) sun.z + cos(lat) (cos(lon) sun.x + sin(lon) sun.y)
/// ```
///
/// **Why it is split in two.** The bracket depends on the longitude alone. A table of 176 latitudes
/// and 240 longitudes has 42,240 cells, and the bracket is worked out 240 times and not 42,240
/// times. Single points go through the same two steps, so both give the same number to the last digit.
fn elevation(sin_cos_latitude: (f64, f64), across: f64, sun: Vec3) -> f64 {
    let (sin, cos) = sin_cos_latitude;
    // Overhead, rounding can push the sum past 1, which has no arcsine.
    let sine = sin * sun.z + cos * across;
    sine.clamp(-1.0, 1.0).asin().to_degrees()
}

/// The bracket: how much of the Sun's direction lies along this meridian, at the equator.
fn across(longitude_deg: f64, sun: Vec3) -> f64 {
    let (sin, cos) = longitude_deg.to_radians().sin_cos();
    cos * sun.x + sin * sun.y
}

/// The elevation over one place, for a Sun in the given direction.
pub fn elevation_deg(sun: Vec3, latitude_deg: f64, longitude_deg: f64) -> f64 {
    elevation(
        latitude_deg.to_radians().sin_cos(),
        across(longitude_deg, sun),
        sun,
    )
}

/// Is it day there? The elevation against its limit.
pub fn daylight(utc: Utc, place: &Target) -> Check {
    let measured = elevation_deg(direction(utc), place.latitude_deg, place.longitude_deg);
    Check::at_least("elevation of the Sun", measured, DAYLIGHT)
}

/// The elevations of a table: for each latitude in turn, at every longitude.
pub fn elevations(
    utc: Utc,
    latitudes_deg: &[f64],
    longitudes_deg: &[f64],
) -> Result<Vec<f64>, String> {
    let on_earth = latitudes_deg.iter().all(|x| x.abs() <= 90.0)
        && longitudes_deg.iter().all(|x| x.abs() <= 180.0);
    if !on_earth {
        return Err(NOT_A_PLACE.to_owned());
    }
    let sun = direction(utc);
    let columns: Vec<_> = longitudes_deg.iter().map(|&l| across(l, sun)).collect();
    let mut table = Vec::with_capacity(latitudes_deg.len() * columns.len());
    for latitude in latitudes_deg {
        let row = latitude.to_radians().sin_cos();
        table.extend(columns.iter().map(|&c| elevation(row, c, sun)));
    }
    Ok(table)
}

/// The elevations at single points, given as latitude, longitude, latitude, longitude, and so on.
pub fn elevations_at(utc: Utc, points_deg: &[f64]) -> Result<Vec<f64>, String> {
    if !points_deg.len().is_multiple_of(2) {
        return Err(
            "Points are pairs of a latitude and a longitude: one number is left".to_owned(),
        );
    }
    let sun = direction(utc);
    let mut found = Vec::with_capacity(points_deg.len() / 2);
    for p in points_deg.chunks_exact(2) {
        if !Target::new(p[0], p[1], 0.0).is_valid() {
            return Err(NOT_A_PLACE.to_owned());
        }
        found.push(elevation_deg(sun, p[0], p[1]));
    }
    Ok(found)
}

/// The days and nights of a place, in order and with no gap between them.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct DayAndNight {
    pub limit: Sourced,
    pub periods: Vec<Period>,
}

/// One day, or one night. The first starts cut and the last ends cut: the Sun crossed no limit
/// there, the time asked about began or ended.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Period {
    pub day: bool,
    pub start: Edge,
    pub end: Edge,
}

pub fn day_and_night(
    latitude_deg: f64,
    longitude_deg: f64,
    from: Utc,
    hours: f64,
) -> Result<DayAndNight, String> {
    let place = Target::new(latitude_deg, longitude_deg, 0.0);
    if !place.is_valid() {
        return Err(NOT_A_PLACE.to_owned());
    }
    Ok(DayAndNight {
        limit: DAYLIGHT,
        periods: periods(&direction, &place, from, from + hours * 3_600.0),
    })
}

/// Step of the first look for noon and midnight, in seconds. They are about 12 hours apart, so
/// this cannot step over one.
const STEP: f64 = 600.0;

/// The days and nights under a Sun that moves as `sun` says.
///
/// The way of [`crate::search`], in small. From midnight to noon the Sun only climbs, and from noon to
/// midnight it only sinks. So it crosses the limit at most once in each, and bisection finds that
/// moment. Two samples ten minutes apart and both at night are not enough: at the edge of the polar
/// night the Sun can look over the horizon for five minutes at noon, between them.
///
/// Noon is where the Sun stops climbing. Whether it climbs is asked by looking one second back and one
/// second ahead. That also holds at the poles. There is no noon there, and the Sun climbs for half a
/// year.
pub fn periods(sun: &dyn Fn(Utc) -> Vec3, place: &Target, from: Utc, to: Utc) -> Vec<Period> {
    let up = place.site().up;
    let height = |t: Utc| up.dot(sun(t));
    let climbs = |t: Utc| height(t + 1.0) > height(t - 1.0);
    let is_day = |t: Utc| {
        let elevation = elevation_deg(sun(t), place.latitude_deg, place.longitude_deg);
        Check::at_least("elevation of the Sun", elevation, DAYLIGHT).passed()
    };

    // The turning points, between the two ends.
    let steps = ((to - from) / STEP).ceil() as usize;
    let mut looks: Vec<_> = (0..steps).map(|i| from + i as f64 * STEP).collect();
    looks.push(to);
    let mut knots = vec![from];
    for pair in looks.windows(2) {
        if climbs(pair[0]) != climbs(pair[1]) {
            knots.push(bisect(pair[0], pair[1], climbs).0);
        }
    }
    knots.push(to);

    // The changes from day to night and back. Of the two sides of a change the later is taken, so
    // that a period's first moment is already what the period says.
    let mut changes = vec![from];
    for pair in knots.windows(2) {
        if is_day(pair[0]) != is_day(pair[1]) {
            changes.push(bisect(pair[0], pair[1], is_day).1);
        }
    }
    changes.push(to);

    let last = changes.len() - 2;
    let edge = |time, cut| Edge { time, cut };
    changes
        .windows(2)
        .enumerate()
        .map(|(i, pair)| Period {
            day: is_day(pair[0]),
            start: edge(pair[0], i == 0),
            end: edge(pair[1], i == last),
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::time::parse_utc;

    fn at(text: &str) -> Utc {
        parse_utc(text).unwrap()
    }

    /// At the equinox the Sun is above the equator, at the solstice above a tropic. The moments are
    /// published, to the minute: 20 March 2027 at 20:25 UTC and 21 June at 14:11.
    #[test]
    fn the_sun_is_over_the_equator_at_the_equinox_and_over_the_tropic_at_the_solstice() {
        let latitude = |t| direction(t).z.asin().to_degrees();
        assert!(latitude(at("2027-03-20T20:25:00")).abs() < 0.01);
        assert!((latitude(at("2027-06-21T14:11:00")) - 23.44).abs() < 0.01);
    }

    /// At 12:00 UTC the Sun is near the meridian of Greenwich. Not on it: the clock runs evenly and
    /// the Sun does not. On 3 November it is 16.5 minutes early, which is 4.1 deg to the west.
    #[test]
    fn the_sun_is_early_in_november() {
        let sun = direction(at("2026-11-03T12:00:00"));
        let longitude = sun.y.atan2(sun.x).to_degrees();
        assert!((longitude + 4.1).abs() < 0.05, "{longitude}");
    }

    #[test]
    fn directly_below_the_sun_it_is_overhead() {
        let sun = direction(at("2026-12-30T16:00:00"));
        let latitude = sun.z.asin().to_degrees();
        let longitude = sun.y.atan2(sun.x).to_degrees();
        assert!((elevation_deg(sun, latitude, longitude) - 90.0).abs() < 1e-5);
        assert!((elevation_deg(sun, -latitude, longitude - 180.0) + 90.0).abs() < 1e-5);
    }

    /// Longyearbyen, at the end of the polar night: a "day" shorter than the step of the first look
    /// is found. The latitude is chosen so that the Sun at noon is just above the limit.
    #[test]
    fn a_day_of_a_few_minutes_is_found() {
        let from = at("2027-02-10T00:00:00");
        // On the meridian where it is noon at 12:00, going north until the day is almost gone.
        let days = |latitude: f64| -> Vec<Period> {
            let found = day_and_night(latitude, 0.0, from, 24.0).unwrap().periods;
            found.into_iter().filter(|p| p.day).collect()
        };
        let (mut south, mut north) = (60.0, 85.0);
        while north - south > 1e-5 {
            let middle = (south + north) / 2.0;
            if days(middle).is_empty() {
                north = middle;
            } else {
                south = middle;
            }
        }
        let shortest = days(south)[0];
        let length = shortest.end.time - shortest.start.time;
        assert!(length > 1.0 && length < STEP / 2.0, "{length} s");
    }

    #[test]
    fn the_periods_follow_each_other_and_only_the_ends_are_cut() {
        let found = day_and_night(60.17, 24.94, at("2026-12-30T16:00:00"), 72.0).unwrap();
        let p = &found.periods;
        assert_eq!(p.len(), 7, "a night, then three days, each with its night");
        assert!(p.windows(2).all(|w| w[0].end.time == w[1].start.time));
        assert!(p.windows(2).all(|w| w[0].day != w[1].day));
        let cuts = p.iter().flat_map(|x| [x.start.cut, x.end.cut]);
        assert_eq!(cuts.filter(|&c| c).count(), 2);
        assert!(p[0].start.cut && p[6].end.cut);
        // Midsummer has no night there, and the whole is one day.
        let june = day_and_night(78.2, 15.6, at("2027-06-20T00:00:00"), 72.0).unwrap();
        assert_eq!(june.periods.len(), 1);
        assert!(june.periods[0].day);
    }
}
