//! From a UTC clock to the angle the Earth has turned.
//!
//! An orbit is worked out in axes that do not turn. A town does turn, once a day, with the
//! ground under it. To compare the two we need one number: how far the Earth has turned at a
//! given moment. This file gets there in three steps:
//!
//! ```text
//! calendar date  ->  seconds on a straight line  ->  days since J2000  ->  sidereal angle
//! ```
//!
//! Any mistake here moves every satellite sideways over the ground. One second of time is
//! 465 m at the equator.

use std::f64::consts::TAU;

use serde::Serialize;

/// A moment in UTC, as seconds since 1970-01-01 00:00. Leap seconds are not counted, exactly as
/// in a computer's clock, so every day has 86,400 of them.
///
/// Why seconds and not a Julian date: a Julian date is near 2,461,405, and an f64 has about 16
/// digits. That leaves steps of 40 microseconds, in which a satellite moves 0.3 m. Seconds since
/// 1970 are near 1.8e9 and leave steps of 0.24 microseconds, or 2 mm.
pub type Utc = f64;

pub const SECONDS_PER_DAY: f64 = 86_400.0;

/// 2000-01-01 12:00, called J2000: the zero from which astronomers count. As [`Utc`] seconds.
const J2000: Utc = 946_728_000.0;

/// Days in a Julian century, the unit of the slow terms in [`sidereal_angle`].
const DAYS_PER_CENTURY: f64 = 36_525.0;

/// The moment of a calendar date and time.
///
/// The months are awkward because February is short and sometimes changes length. The trick is
/// to start the year in March: then the odd day is the last one of the year, and the months
/// before it follow a regular pattern of 153 days every five months.
pub fn from_calendar(year: i64, month: i64, day: i64, hour: i64, minute: i64, second: f64) -> Utc {
    // Count January and February as months 10 and 11 of the year before.
    let y = if month <= 2 { year - 1 } else { year };
    let months_since_march = (month + 9) % 12;
    let day_of_year = (153 * months_since_march + 2) / 5 + day - 1;
    // A leap day every 4 years, but not every 100, but again every 400.
    let leap_days = y.div_euclid(4) - y.div_euclid(100) + y.div_euclid(400);
    // 719,468 days lie between 0000-03-01 and 1970-01-01.
    let days = 365 * y + leap_days + day_of_year - 719_468;
    (days * 86_400 + hour * 3_600 + minute * 60) as f64 + second
}

/// Reads `2026-12-30T16:00:00`, with or without a fraction of a second and a final `Z`.
pub fn parse_utc(text: &str) -> Option<Utc> {
    let (date, clock) = text.trim_end_matches('Z').split_once(['T', ' '])?;
    let mut date = date.splitn(3, '-').map(|p| p.parse::<i64>().ok());
    let (year, month, day) = (date.next()??, date.next()??, date.next()??);
    let mut clock = clock.splitn(3, ':');
    let hour = clock.next()?.parse().ok()?;
    let minute = clock.next()?.parse().ok()?;
    let second: f64 = clock.next().unwrap_or("0").parse().ok()?;
    let valid = (1..=12).contains(&month)
        && (1..=31).contains(&day)
        && (0..24).contains(&hour)
        && (0..60).contains(&minute)
        && (0.0..61.0).contains(&second);
    valid.then(|| from_calendar(year, month, day, hour, minute, second))
}

/// The Julian date: days, with their fraction, since noon on 1 January 4713 BC.
///
/// The engine works in [`Utc`] seconds. This is here because every astronomy text uses it, and
/// because 2,440,587.5, the Julian date of 1970-01-01 00:00, is what ties the two together.
pub fn julian_date(utc: Utc) -> f64 {
    utc / SECONDS_PER_DAY + 2_440_587.5
}

/// Days since J2000. Taken from seconds directly, to keep the digits a Julian date would lose.
pub fn days_since_j2000(utc: Utc) -> f64 {
    (utc - J2000) / SECONDS_PER_DAY
}

// Greenwich mean sidereal time, IAU 1982, in seconds of time as a polynomial in Julian centuries.
// Published: Aoki et al. 1982, "The new definition of Universal Time", Astronomy and Astrophysics
// 105, 359. The same coefficients are in the reference SGP4 code ("Revisiting Spacetrack Report
// #3", Vallado et al. 2006), which is why this one, and not a newer one, fits its orbits.
const GMST_0: f64 = 67_310.548_41;
const GMST_1: f64 = 876_600.0 * 3_600.0 + 8_640_184.812_866;
const GMST_2: f64 = 0.093_104;
const GMST_3: f64 = -6.2e-6;

/// The sidereal angle: how far the Earth has turned, in radians from 0 to 2 pi.
///
/// It is the angle between the spring equinox, a fixed direction among the stars, and the
/// Greenwich meridian. It grows by a little more than one turn a day: in a day the Earth also
/// moves about one degree around the Sun, so it must turn about 361 degrees to bring the Sun
/// back to the same place. Relative to the stars one turn takes 23 h 56 min 4 s.
///
/// The formula wants UT1, the time that follows the Earth's true, slightly uneven, rotation. We
/// give it UTC. The two differ by less than 0.9 s by design and by 0.09 s in December 2026,
/// which moves everything 41 m east or west at the equator.
pub fn sidereal_angle(utc: Utc) -> f64 {
    let t = days_since_j2000(utc) / DAYS_PER_CENTURY;
    let seconds = GMST_0 + t * (GMST_1 + t * (GMST_2 + t * GMST_3));
    // 86,400 seconds of time are one full turn.
    (seconds / SECONDS_PER_DAY).rem_euclid(1.0) * TAU
}

/// How fast [`sidereal_angle`] grows, in radians per second: the slope of that same polynomial.
///
/// About 7.292e-5. At the equator that is 465 m/s of ground moving east.
pub fn sidereal_rate(utc: Utc) -> f64 {
    let t = days_since_j2000(utc) / DAYS_PER_CENTURY;
    let seconds_per_century = GMST_1 + t * (2.0 * GMST_2 + t * 3.0 * GMST_3);
    seconds_per_century / SECONDS_PER_DAY * TAU / (DAYS_PER_CENTURY * SECONDS_PER_DAY)
}

// ---- Finding a moment ----

/// Bisection stops when it has a moment to within this, in seconds. A satellite moves 8 mm in it.
pub const TIME_RESOLUTION: f64 = 1e-6;

/// Halves the stretch from `a` to `b` until it is [`TIME_RESOLUTION`] long, keeping a change of
/// the test's answer inside it. Returns the moments just before and just after the change.
///
/// Both are returned because they differ in what is true there. A window that opens at a limit
/// starts at the moment just after the crossing, where the limit is truly met, and not at a
/// moment rounded to the wrong side of it.
pub fn bisect(a: Utc, b: Utc, test: impl Fn(Utc) -> bool) -> (Utc, Utc) {
    let (mut before, mut after) = (a, b);
    let answer_before = test(before);
    while after - before > TIME_RESOLUTION {
        let middle = before + (after - before) / 2.0;
        if test(middle) == answer_before {
            before = middle;
        } else {
            after = middle;
        }
    }
    (before, after)
}

/// A start or an end. `cut` says that no limit was crossed here: the time asked about
/// began or ended while the stretch was open.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Edge {
    pub time: Utc,
    pub cut: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bisection_returns_both_sides_of_the_change() {
        let (before, after) = bisect(0.0, 100.0, |t| t < 33.3);
        assert!(before < 33.3 && after >= 33.3);
        assert!(after - before <= TIME_RESOLUTION);
    }

    #[test]
    fn known_dates_land_on_known_seconds() {
        assert_eq!(from_calendar(1970, 1, 1, 0, 0, 0.0), 0.0);
        assert_eq!(from_calendar(2000, 1, 1, 12, 0, 0.0), J2000);
        // 29 February in a year divisible by 400, and the day after it.
        assert_eq!(from_calendar(2000, 2, 29, 0, 0, 0.0), 951_782_400.0);
        assert_eq!(from_calendar(2000, 3, 1, 0, 0, 0.0), 951_868_800.0);
        assert_eq!(parse_utc("2026-12-30T16:00:00Z"), Some(1_798_646_400.0));
        assert_eq!(parse_utc("2026-12-30T16:00:00.250"), Some(1_798_646_400.25));
        assert_eq!(parse_utc("2026-13-30T16:00:00"), None);
        assert_eq!(parse_utc("yesterday"), None);
    }

    #[test]
    fn julian_dates_match_the_textbook_epochs() {
        assert_eq!(julian_date(J2000), 2_451_545.0);
        assert_eq!(
            julian_date(parse_utc("2026-12-30T12:00:00").unwrap()),
            2_461_405.0
        );
    }

    /// Vallado, "Fundamentals of Astrodynamics and Applications", example 3-5: 1992-08-20 at
    /// 12:14 UT1 the sidereal angle is 152.578787886 deg.
    #[test]
    fn sidereal_angle_matches_a_published_example() {
        let angle = sidereal_angle(parse_utc("1992-08-20T12:14:00").unwrap()).to_degrees();
        assert!((angle - 152.578_787_886).abs() < 1e-6, "{angle}");
    }

    #[test]
    fn the_rate_is_the_slope_of_the_angle() {
        let t = parse_utc("2026-12-30T16:00:00").unwrap();
        let slope = (sidereal_angle(t + 100.0) - sidereal_angle(t)) / 100.0;
        assert!((slope - sidereal_rate(t)).abs() < 1e-11);
        // One turn relative to the stars: 23 h 56 min 4.09 s.
        assert!((TAU / sidereal_rate(t) - 86_164.09).abs() < 0.01);
    }
}
