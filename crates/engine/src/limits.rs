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
    "One limit for all. For a satellite at 540 km a 2026 study finds an error of about 32 km \
     after 7 days, or 4 s of motion. Lower satellites are worse, and how much is not measured yet.",
);

/// How far ahead the page looks.
pub const SEARCH_LENGTH: Sourced = Sourced::assumed(
    72.0,
    "h",
    "A choice: long enough for most satellites to pass most places, and short enough for the \
     orbits to hold.",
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

/// The constants the page needs before it has a result to read them from.
#[derive(Clone, Copy, Debug, Serialize)]
pub struct PageConstants {
    pub search_length: Sourced,
    pub refetch_after: Sourced,
    pub elements_age_max: Sourced,
    pub target_height: Sourced,
}

pub const PAGE_CONSTANTS: PageConstants = PageConstants {
    search_length: SEARCH_LENGTH,
    refetch_after: REFETCH_AFTER,
    elements_age_max: ELEMENTS_AGE_MAX,
    target_height: TARGET_HEIGHT,
};
