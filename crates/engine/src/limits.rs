//! Every limit the answers depend on, with where it comes from.

use serde::Serialize;

use crate::sourced::Sourced;

const MODES: &str = "ICEYE product specification 6.0.7, imaging modes, Spot";
const MODES_URL: &str = "https://sar.iceye.com/6.0.7/productspecification/imagingmodes/";
const SAME_FOR_ALL: &str = "The limit is taken to be the same for every satellite, old and new. \
     The specification does not split it by generation.";

/// The steepest look. Closer to overhead than this there is no opportunity.
pub const INCIDENCE_MIN: Sourced =
    Sourced::published(5.0, "deg", MODES, MODES_URL).assuming(SAME_FOR_ALL);

/// The flattest look.
pub const INCIDENCE_MAX: Sourced =
    Sourced::published(45.0, "deg", MODES, MODES_URL).assuming(SAME_FOR_ALL);

/// The range in which images are meant to meet the product specification.
pub const QUALITY_MIN: Sourced =
    Sourced::published(20.0, "deg", MODES, MODES_URL).assuming(SAME_FOR_ALL);
pub const QUALITY_MAX: Sourced =
    Sourced::published(40.0, "deg", MODES, MODES_URL).assuming(SAME_FOR_ALL);

/// How far ahead or behind a satellite can look. The size of the angle, whatever its sign.
pub const SQUINT_MAX: Sourced = Sourced::published(45.0, "deg", MODES, MODES_URL).assuming(
    "The pages read give this limit without saying how the angle is measured. Here it is \
     measured in the satellite's level plane, from straight out to the side, with the velocity \
     over the ground. Of four ways tried it is the closest to 70 real images. The limit is also \
     taken to be the same for every satellite.",
);

/// Where the horizon is.
pub const HORIZON: Sourced = Sourced::assumed(
    0.0,
    "deg",
    "The ground is a smooth ellipsoid: no hills in the way, and no bending of the line of \
     sight by the air.",
);

/// How old a satellite's elements may be at the moment they are used.
pub const ELEMENTS_AGE_MAX: Sourced = Sourced::assumed(
    7.0,
    "days",
    "One limit for all. After 7 days, 95% of the times measured are within 15 s above 500 km, but \
     only within 39 s below it. A shorter limit for low satellites is an open question.",
);

/// How far ahead the page looks.
pub const SEARCH_LENGTH: Sourced = Sourced::assumed(
    72.0,
    "h",
    "A choice: long enough for most satellites to pass most places, and short enough for the \
     orbits to hold.",
);

const PERIOD: &str = "A choice: the next day, two or three. Three is as far as the page looks.";

/// The periods a visitor can choose.
pub const PERIODS: [Sourced; 3] = [
    Sourced::assumed(24.0, "h", PERIOD),
    Sourced::assumed(48.0, "h", PERIOD),
    Sourced::assumed(72.0, "h", PERIOD),
];

/// From this age on the page says how old the orbit data is without being asked.
pub const ORBITS_OLD_AFTER: Sourced = Sourced::assumed(
    24.0,
    "h",
    "A choice. New orbits come 2 to 3 times a day, so by then several have been missed.",
);

/// How long the page keeps the orbit data before it asks again.
pub const REFETCH_AFTER: Sourced = Sourced::published(
    6.0,
    "h",
    "CelesTrak usage policy: one download for each update",
    "https://celestrak.org/usage-policy.php",
)
.assuming("CelesTrak updates 2 to 3 times a day. Asking every 6 h is this project's choice.");

/// The target's height above the ellipsoid, as the page uses it.
pub const TARGET_HEIGHT: Sourced = Sourced::assumed(
    0.0,
    "m",
    "Every place is taken to be on the smooth ellipsoid. Over 728 real images the true height \
     moves incidence by at most 0.42 deg, for one at 7,370 m.",
);

/// How high the Sun's centre must stand for it to be day.
///
/// Below zero, for two reasons. The Sun is a disc, and its upper edge rises 16 arcminutes before its
/// centre. And the air bends its light by 34 arcminutes near the horizon, so it is seen before it is
/// there. Together 50 arcminutes, or 0.8333 deg.
pub const DAYLIGHT: Sourced = Sourced::published(
    -0.8333,
    "deg",
    "US Naval Observatory, Rise, Set, and Twilight Definitions",
    "https://aa.usno.navy.mil/faq/RST_defs",
);

// ---- How good the times are ----
//
// Measured by gate A2 on real images: where ICEYE's precise orbits say the satellite was, against
// where older elements put it. 95% of the errors are within these values. They count every image
// with a set, those of satellites that manoeuvred in between included, because a visitor
// cannot know of a manoeuvre either. A test works the table out again from the fixtures.

const TIMING_DATA: &str =
    "ICEYE's precise orbits of open images from November 2025 and from August \
     and September 2026, against elements published before them (gate A2)";

/// Below this height a satellite counts as low. Low orbits meet more air.
pub const LOW_ORBIT: Sourced = Sourced::assumed(
    500.0,
    "km",
    "Where this project splits its measurements, to keep the low satellites apart.",
);

/// No image tests the times of a satellite lower than this.
pub const LOWEST_TESTED: Sourced = Sourced::measured(390.0, "km", TIMING_DATA);

/// Over this error a time is marked as less sure.
pub const LESS_SURE_OVER: Sourced = Sourced::assumed(
    30.0,
    "s",
    "A choice. A list gives times to the minute, and half a minute of error is already too much \
     for that.",
);

/// The error of 95% of the times, and the number of images behind it.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Spread {
    pub error: Sourced,
    pub images: u32,
}

const fn spread(seconds: f64, images: u32) -> Spread {
    Spread {
        error: Sourced::measured(seconds, "s", TIMING_DATA),
        images,
    }
}

/// What was measured with elements of one age.
pub struct TimingRow {
    /// The sets measured were at least this old, and less than 24 h older.
    pub sets_from_hours: f64,
    /// The row is used for elements up to this age.
    pub used_to_hours: f64,
    pub low: Spread,
    pub higher: Spread,
}

pub const TIMING: [TimingRow; 3] = [
    TimingRow {
        sets_from_hours: 24.0,
        used_to_hours: 48.0,
        low: spread(4.253, 25),
        higher: spread(1.210, 258),
    },
    TimingRow {
        sets_from_hours: 72.0,
        used_to_hours: 96.0,
        low: spread(7.901, 31),
        higher: spread(3.055, 287),
    },
    TimingRow {
        sets_from_hours: 168.0,
        used_to_hours: 168.0,
        low: spread(38.516, 30),
        higher: spread(15.377, 275),
    },
];

/// How far off the times of an opportunity can be.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum TimingError {
    /// 95% of the times measured were within this.
    Measured {
        spread: Spread,
        sets_from_hours: f64,
        /// Measured on satellites under `split`; if not, on those above it.
        low: bool,
        split: Sourced,
    },
    /// The satellite is lower than any that was measured. The error is larger, by an unknown amount.
    NotMeasured { lowest_tested: Sourced },
}

/// The timing error to expect from elements of this age, for a satellite at this height.
///
/// Between two measured ages it takes the older, which is the more careful one: 48 to 72 h gets
/// the figure measured from 72 h on.
pub fn timing_error(age_hours: f64, rough_height_km: f64) -> TimingError {
    if rough_height_km < LOWEST_TESTED.value() {
        return TimingError::NotMeasured {
            lowest_tested: LOWEST_TESTED,
        };
    }
    let row = TIMING
        .iter()
        .find(|r| age_hours <= r.used_to_hours)
        .unwrap_or(&TIMING[2]);
    let low = rough_height_km < LOW_ORBIT.value();
    TimingError::Measured {
        spread: if low { row.low } else { row.higher },
        sets_from_hours: row.sets_from_hours,
        low,
        split: LOW_ORBIT,
    }
}

/// The constants the page needs before it has a result to read them from.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct PageConstants {
    pub search_length: Sourced,
    pub refetch_after: Sourced,
    pub elements_age_max: Sourced,
    pub target_height: Sourced,
    pub daylight_limit: Sourced,
    pub periods: [Sourced; 3],
    pub less_sure_over: Sourced,
    pub orbits_old_after: Sourced,
}

pub const PAGE_CONSTANTS: PageConstants = PageConstants {
    search_length: SEARCH_LENGTH,
    refetch_after: REFETCH_AFTER,
    elements_age_max: ELEMENTS_AGE_MAX,
    target_height: TARGET_HEIGHT,
    daylight_limit: DAYLIGHT,
    periods: PERIODS,
    less_sure_over: LESS_SURE_OVER,
    orbits_old_after: ORBITS_OLD_AFTER,
};
