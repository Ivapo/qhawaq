//! Did the satellite manoeuvre between its elements and the image? The rule of the spec's §2.4,
//! fixed on 2026-12-30, before any past elements were opened. It uses elements only, never a
//! prediction or its error. Neither of its numbers changes to make a gate pass.

/// A lasting rise of more than this is a manoeuvre, in metres.
pub const RISE_M: f64 = 20.0;

/// Sets in a row that must agree, before and after.
const IN_A_ROW: usize = 3;

/// WGS72's GM, in km^3/s^2: the one the elements were fitted with.
const GM_WGS72: f64 = 398_600.8;

/// Semi-major axis in km from `MEAN_MOTION` in turns a day: a = (GM / n^2)^(1/3).
pub fn semi_major_axis_km(mean_motion: f64) -> f64 {
    let n = mean_motion * std::f64::consts::TAU / 86_400.0;
    (GM_WGS72 / (n * n)).cbrt()
}

/// The highest lasting rise, in metres: the lowest of three later sets in a row, minus the
/// highest of three earlier ones in a row.
///
/// `sets` holds (epoch, semi-major axis in km), in order of epoch, one for each epoch. The earlier
/// three end at the set used or after it. The later three begin no later than the first set
/// after the image. `None` when there are not three sets on both sides.
pub fn lasting_rise_m(sets: &[(f64, f64)], used: usize, image_time: f64) -> Option<f64> {
    let axis = |range: std::ops::Range<usize>| sets[range].iter().map(|s| s.1);
    let first_after = sets
        .iter()
        .position(|s| s.0 > image_time)
        .unwrap_or(sets.len());
    let mut best: Option<f64> = None;
    for last_early in used.max(IN_A_ROW - 1)..sets.len() {
        let highest = axis(last_early + 1 - IN_A_ROW..last_early + 1).fold(f64::MIN, f64::max);
        for first_late in last_early + 1..=first_after {
            if first_late + IN_A_ROW > sets.len() {
                break;
            }
            let lowest = axis(first_late..first_late + IN_A_ROW).fold(f64::MAX, f64::min);
            let rise = (lowest - highest) * 1000.0;
            best = Some(best.map_or(rise, |b| b.max(rise)));
        }
    }
    best
}

pub fn manoeuvred(rise_m: Option<f64>) -> bool {
    rise_m.is_some_and(|r| r > RISE_M)
}
