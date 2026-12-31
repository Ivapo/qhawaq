//! The moments when a satellite can image a place, or the reason there are none.
//!
//! The angles change smoothly, but the answer is yes or no. So the search does not step through
//! time asking "can it now?": a step of 10 s would miss a window of 3 s and get every start and
//! end wrong. It looks for the moments when something changes, in this order:
//!
//! 1. **Passes.** Step through the period once a minute. Between two moments when the satellite is
//!    farthest away it comes close once: that stretch is one pass.
//! 2. **The turning points of a pass:** the closest approach, the least incidence, and the moment
//!    of zero squint. Each is a root of a rate or a component, so bisection finds it exactly.
//! 3. **The crossings.** Each limit is a line that the pass crosses on its own. Between two
//!    neighbouring turning points an angle goes only one way, so it crosses at most once there.
//! 4. **The pieces.** The crossings cut the pass into pieces, and inside one piece no limit
//!    changes sides. So one test, in the middle, answers for all of it.
//!
//! The search never asks where the satellite comes from. It takes the orbit as a function of
//! time, so a test can hand it a made-up one, or one with a fault put in.

use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};

use crate::earth::{
    distance_along_ground_km, rough_height_km, GroundPoint, Site, Target, MEAN_RADIUS,
};
use crate::frames::FixedState;
use crate::geometry::{climb_rate, range_rate, view, Side, View};
use crate::limits::{
    timing_error, TimingError, ELEMENTS_AGE_MAX, HORIZON, INCIDENCE_MAX, INCIDENCE_MIN,
    LESS_SURE_OVER, QUALITY_MAX, QUALITY_MIN, SQUINT_MAX,
};
use crate::orbit::{Fleet, Identity, OrbitError, Satellite, Unreadable};
use crate::sourced::{Check, Sourced};
use crate::sun::daylight;
use crate::time::{bisect, Edge, Utc, SECONDS_PER_DAY, TIME_RESOLUTION};
use crate::vector::Vec3;

/// A satellite's path: Earth-fixed position and velocity as a function of time.
pub type Trajectory<'a> = dyn Fn(Utc) -> Result<FixedState, OrbitError> + 'a;

/// Step of the first look, in seconds. A low orbit takes over 90 minutes, so its distance to a
/// place has one low and one high in that time, and a minute cannot step over either.
const COARSE_STEP: f64 = 60.0;

/// Step along the near part of a pass, in seconds. The turning points are added to it, so it is
/// a safety net and not what decides the precision.
const FINE_STEP: f64 = 10.0;

/// How far to look beyond both ends of the period, in seconds. An opportunity that is open at an
/// end may have its closest approach outside. The longest pass of a low satellite, from horizon
/// to horizon, is about 15 minutes.
const MARGIN: f64 = 1_200.0;

/// Two moments with squints this close, in degrees, count as equal, and the earlier is shown.
/// Without it the last digit of a sine would choose between them.
const SQUINT_TIE: f64 = 1e-6;

/// Everything the angles were worked out from, at one moment.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Moment {
    pub time: Utc,
    pub satellite_position_km: Vec3,
    pub satellite_velocity_km_s: Vec3,
    pub target_position_km: Vec3,
    /// Unit vector: straight up at the target.
    pub vertical: Vec3,
    /// Unit vector from the satellite to the target.
    pub line_of_sight: Vec3,
    pub distance_km: f64,
    pub incidence_deg: f64,
    pub squint_deg: f64,
    pub side: Side,
    pub elements_epoch: Utc,
    pub elements_age_days: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct ClosestApproach {
    pub time: Utc,
    pub distance_km: f64,
    pub incidence_deg: f64,
}

/// Where the satellite is on a map, and how far that is from the target.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Ground {
    /// Straight below the satellite.
    pub latitude_deg: f64,
    pub longitude_deg: f64,
    pub height_km: f64,
    /// From there to the target, along the ground of a round Earth of this radius.
    pub distance_km: f64,
    pub radius: Sourced,
}

/// A continuous stretch in which the satellite sees the target inside every limit.
#[derive(Clone, Debug, PartialEq)]
pub struct Opportunity {
    pub start: Edge,
    pub end: Edge,
    /// The moment of least squint, inside the quality range if any of it is.
    pub shown: Moment,
    /// Steepest, flattest, squint, at the moment shown. All pass.
    pub limits: [Check; 3],
    /// The quality range at the moment shown. These decide the label, not the opportunity.
    pub quality: [Check; 2],
    /// `None` when it lies beyond the point where the orbit model fails.
    pub closest_approach: Option<ClosestApproach>,
    /// How far off these times can be, from the age of the elements and the height at the moment
    /// shown.
    pub timing: TimingError,
    /// The Sun's elevation at the target at the start, which is the time that a list shows. Passed
    /// means by day.
    pub daylight: Check,
    /// At the moment shown.
    pub ground: Ground,
}

impl Opportunity {
    /// Whether these times are too rough to be told to the minute: the error is large, or nobody
    /// knows how large it is.
    pub fn less_sure(&self) -> bool {
        match self.timing {
            TimingError::Measured { spread, .. } => spread.error.value() > LESS_SURE_OVER.value(),
            TimingError::NotMeasured { .. } => true,
        }
    }

    pub fn in_quality_range(&self) -> bool {
        self.quality.iter().all(Check::passed)
    }

    pub fn length_s(&self) -> f64 {
        self.end.time - self.start.time
    }
}

/// The label, the length and the doubt are worked out here, while writing. They are not fields.
impl Serialize for Opportunity {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut s = serializer.serialize_struct("Opportunity", 12)?;
        s.serialize_field("start", &self.start)?;
        s.serialize_field("end", &self.end)?;
        s.serialize_field("length_s", &self.length_s())?;
        s.serialize_field("shown", &self.shown)?;
        s.serialize_field("limits", &self.limits)?;
        s.serialize_field("quality", &self.quality)?;
        s.serialize_field("in_quality_range", &self.in_quality_range())?;
        s.serialize_field("closest_approach", &self.closest_approach)?;
        s.serialize_field("timing", &self.timing)?;
        s.serialize_field("daylight", &self.daylight)?;
        s.serialize_field("ground", &self.ground)?;
        s.serialize_field("less_sure", &self.less_sure())?;
        s.end()
    }
}

/// Why a satellite has no opportunity. Exactly one, the first that applies.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Reason {
    /// 1. The orbit model already fails at the start of the period. There is no number to hold
    ///    against a limit here, only the error.
    OrbitModelFails { error: OrbitError, age_days: f64 },
    /// 2. The elements are too old for any of the period.
    ElementsTooOld { age: Check },
    /// 3. The satellite never comes above the target's horizon.
    NeverRises {
        elevation: Check,
        at: Moment,
        inclination_deg: f64,
        target_latitude_deg: f64,
    },
    /// 4. It passes, but always too far to the side.
    TooFarToTheSide { incidence: Check, at: Moment },
    /// 5. It comes near enough, but at no moment are both limits met. Nearly always a pass close
    ///    to overhead: by the time the target is out to the side it is already far behind.
    SquintBeyondLimit {
        /// The least squint while incidence is inside its own limits, and that moment. `None`
        /// when the part searched holds only the steep middle of a pass.
        squint: Option<SquintMiss>,
        /// The least incidence of that pass, against the steepest look allowed.
        least_incidence: Check,
        least_incidence_time: Utc,
    },
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct SquintMiss {
    pub check: Check,
    pub at: Moment,
}

impl Reason {
    /// The checks behind the reason. At least one fails, except for reason 1, which has none.
    pub fn checks(&self) -> Vec<Check> {
        match self {
            Self::OrbitModelFails { .. } => vec![],
            Self::ElementsTooOld { age } => vec![*age],
            Self::NeverRises { elevation, .. } => vec![*elevation],
            Self::TooFarToTheSide { incidence, .. } => vec![*incidence],
            Self::SquintBeyondLimit {
                squint,
                least_incidence,
                ..
            } => squint
                .iter()
                .map(|s| s.check)
                .chain([*least_incidence])
                .collect(),
        }
    }
}

// The two cases differ in size, and there is one for each satellite: it does not matter.
#[allow(clippy::large_enum_variant)]
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Outcome {
    /// In order of start. Never empty.
    Opportunities {
        list: Vec<Opportunity>,
    },
    None {
        reason: Reason,
    },
}

/// Why the search went no further.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Stop {
    EndOfPeriod,
    /// The elements reach their age limit here.
    ElementsAgeOut {
        age: Check,
    },
    /// The orbit model gives no position after this.
    OrbitModelFails {
        error: OrbitError,
    },
}

/// The answer for one satellite.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct SatelliteResult {
    pub satellite: Identity,
    pub elements_age_days: f64,
    pub searched_to: Utc,
    pub stopped_by: Stop,
    pub outcome: Outcome,
}

impl SatelliteResult {
    pub fn opportunities(&self) -> &[Opportunity] {
        match &self.outcome {
            Outcome::Opportunities { list } => list,
            Outcome::None { .. } => &[],
        }
    }
}

/// The answer for a place.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct FleetResult {
    pub target: Target,
    pub from: Utc,
    pub to: Utc,
    /// Every satellite's elements are past the age limit, so nothing can be said.
    pub all_too_old: bool,
    /// The longest time with no opportunity open. `None` when `all_too_old`, since nothing is known.
    pub longest_wait: Option<Wait>,
    pub satellites: Vec<SatelliteResult>,
    pub unreadable: Vec<Unreadable>,
}

/// A stretch in which no satellite has an opportunity open.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Wait {
    pub start: Edge,
    pub end: Edge,
}

impl Wait {
    pub fn length_s(&self) -> f64 {
        self.end.time - self.start.time
    }
}

/// The length is worked out here, while writing. It is not a field.
impl Serialize for Wait {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut s = serializer.serialize_struct("Wait", 3)?;
        s.serialize_field("start", &self.start)?;
        s.serialize_field("end", &self.end)?;
        s.serialize_field("length_s", &self.length_s())?;
        s.end()
    }
}

/// The longest stretch of the period in which none of the windows is open. Of two equally long ones,
/// the earlier.
///
/// **Put the windows in order of start, and walk along them.** Remember how far the time so far is
/// covered, `open_to`. If the next window starts later than that, there was a gap. If not, the two
/// overlap, and only the later end counts: a short window can lie inside a long one, so `open_to` may
/// not simply become the end of the last window seen.
///
/// **The two ends of the period count,** because whoever waits, waits through them too: from the start to
/// the first window, and from the last window to the end. Such a stretch is cut there. One cut at its
/// end may go on after it, so it is "at least" that long. With no window at all, the whole period is
/// one wait, cut at both ends.
pub fn longest_wait(windows: impl IntoIterator<Item = (Utc, Utc)>, from: Utc, to: Utc) -> Wait {
    let mut windows: Vec<_> = windows.into_iter().collect();
    windows.sort_by(|a, b| a.0.total_cmp(&b.0));

    let edge = |time, cut| Edge { time, cut };
    let mut open_to = edge(from, true);
    let mut longest: Option<Wait> = None;
    let mut gap = |start: Edge, end: Edge| {
        let wait = Wait { start, end };
        if longest.is_none_or(|l| wait.length_s() > l.length_s()) {
            longest = Some(wait);
        }
    };
    for (start, end) in windows {
        if start > open_to.time {
            gap(open_to, edge(start, false));
        }
        if end > open_to.time {
            open_to = edge(end, false);
        }
    }
    // Also when a window is open to the very end: then this last stretch has no length.
    gap(open_to, edge(to, true));
    longest.expect("the last stretch is always looked at")
}

/// Searches the whole fleet for one place, from `from` for `hours`.
pub fn search_fleet(fleet: &Fleet, target: &Target, from: Utc, hours: f64) -> FleetResult {
    let to = from + hours * 3_600.0;
    let satellites: Vec<_> = fleet
        .satellites
        .iter()
        .map(|s| search_satellite(s, target, from, to))
        .collect();
    let too_old = |r: &SatelliteResult| {
        matches!(
            r.outcome,
            Outcome::None {
                reason: Reason::ElementsTooOld { .. }
            }
        )
    };
    let all_too_old = !satellites.is_empty() && satellites.iter().all(too_old);
    let windows = satellites
        .iter()
        .flat_map(SatelliteResult::opportunities)
        .map(|o| (o.start.time, o.end.time));
    FleetResult {
        target: *target,
        from,
        to,
        all_too_old,
        longest_wait: (!all_too_old).then(|| longest_wait(windows, from, to)),
        satellites,
        unreadable: fleet.unreadable.clone(),
    }
}

pub fn search_satellite(
    satellite: &Satellite,
    target: &Target,
    from: Utc,
    to: Utc,
) -> SatelliteResult {
    search(
        &satellite.identity,
        &|t| satellite.state(t),
        target,
        from,
        to,
    )
}

/// Searches one trajectory. Everything above ends up here.
pub fn search(
    identity: &Identity,
    trajectory: &Trajectory,
    target: &Target,
    from: Utc,
    to: Utc,
) -> SatelliteResult {
    let age_at = |t: Utc| identity.age_check(t);
    let result = |searched_to, stopped_by, outcome| SatelliteResult {
        satellite: identity.clone(),
        elements_age_days: identity.age_days(from),
        searched_to,
        stopped_by,
        outcome,
    };

    // Reasons 1 and 2 are known before any searching.
    if let Err(error) = trajectory(from) {
        let reason = Reason::OrbitModelFails {
            error: error.clone(),
            age_days: identity.age_days(from),
        };
        let stop = Stop::OrbitModelFails { error };
        return result(from, stop, Outcome::None { reason });
    }
    if !age_at(from).passed() {
        let stop = Stop::ElementsAgeOut { age: age_at(from) };
        let reason = Reason::ElementsTooOld { age: age_at(from) };
        return result(from, stop, Outcome::None { reason });
    }

    // Where the search stops: the end of the period, or the age limit if that comes first.
    let age_limit = identity.epoch + ELEMENTS_AGE_MAX.value() * SECONDS_PER_DAY;
    let (mut stop, mut stopped_by) = if age_limit < to {
        let age = age_at(age_limit);
        (age_limit, Stop::ElementsAgeOut { age })
    } else {
        (to, Stop::EndOfPeriod)
    };

    // Or the first moment the orbit model fails, which only trying can tell. When it does, find
    // the last moment before it that works, and search again up to there. Each round makes the
    // stretch shorter. A failure in the margins shortens only the margin.
    let (mut low, mut high) = (from - MARGIN, stop + MARGIN);
    loop {
        let search = Search {
            identity,
            trajectory,
            site: target.site(),
            target: *target,
            low,
            from,
            stop,
            high,
        };
        match search.run() {
            Ok(outcome) => return result(stop, stopped_by, outcome),
            Err(Failure { time, error }) => {
                let works = |t: Utc| trajectory(t).is_ok();
                if time < from {
                    low = bisect(time, from, works).1;
                } else {
                    let last_good = bisect(from, time, works).0;
                    high = last_good;
                    if last_good < stop {
                        stop = last_good;
                        stopped_by = Stop::OrbitModelFails { error };
                    }
                }
            }
        }
    }
}

/// The orbit model gave no position at this moment.
struct Failure {
    time: Utc,
    error: OrbitError,
}

/// One search, with its question written down once.
///
/// `low` and `high` are the ends of the stretch in which the orbit is looked at. `from` and
/// `stop`, inside it, are the ends of the stretch that the answer is about.
struct Search<'a> {
    identity: &'a Identity,
    trajectory: &'a Trajectory<'a>,
    site: Site,
    target: Target,
    low: Utc,
    from: Utc,
    stop: Utc,
    high: Utc,
}

/// One step of the first look.
#[derive(Clone, Copy)]
struct Sample {
    time: Utc,
    range_rate: f64,
    climb_rate: f64,
    incidence_deg: f64,
}

/// What one pass gave.
struct Pass {
    /// Least incidence inside the period, and when.
    lowest: (Utc, f64),
    windows: Vec<Opportunity>,
    /// Only when incidence came inside 45 deg and there is no window: the least squint while
    /// incidence was inside its limits.
    least_squint: Option<(Utc, f64)>,
}

impl Search<'_> {
    fn run(&self) -> Result<Outcome, Failure> {
        let samples = self.first_look()?;

        // Cut the timeline at the moments when the satellite is farthest away: where the
        // distance stops growing. What lies between two cuts is one pass.
        let mut cuts = vec![0];
        for i in 1..samples.len() {
            if samples[i - 1].range_rate > 0.0 && samples[i].range_rate <= 0.0 {
                cuts.push(i);
            }
        }
        cuts.push(samples.len() - 1);

        let mut passes = Vec::new();
        for pair in cuts.windows(2) {
            // One sample more on the left, so that no gap is left between passes.
            let stretch = &samples[pair[0].saturating_sub(1)..=pair[1]];
            if let Some(pass) = self.pass(stretch)? {
                passes.push(pass);
            }
        }

        let list: Vec<_> = passes.iter().flat_map(|p| p.windows.clone()).collect();
        if list.is_empty() {
            let reason = self.reason(&passes)?;
            Ok(Outcome::None { reason })
        } else {
            Ok(Outcome::Opportunities { list })
        }
    }

    fn state(&self, time: Utc) -> Result<FixedState, Failure> {
        (self.trajectory)(time).map_err(|error| Failure { time, error })
    }

    fn view(&self, time: Utc) -> Result<View, Failure> {
        Ok(view(&self.state(time)?, &self.site))
    }

    fn sample(&self, time: Utc) -> Result<Sample, Failure> {
        let state = self.state(time)?;
        Ok(Sample {
            time,
            range_rate: range_rate(&state, &self.site),
            climb_rate: climb_rate(&state, &self.site),
            incidence_deg: view(&state, &self.site).incidence_deg,
        })
    }

    fn first_look(&self) -> Result<Vec<Sample>, Failure> {
        let steps = ((self.high - self.low) / COARSE_STEP).ceil() as usize;
        let mut times: Vec<_> = (0..steps)
            .map(|i| self.low + i as f64 * COARSE_STEP)
            .collect();
        // The ends of the period are looked at too, wherever they fall between the steps.
        times.extend([self.from, self.stop, self.high]);
        times.sort_by(f64::total_cmp);
        times.dedup();
        times.into_iter().map(|t| self.sample(t)).collect()
    }

    /// Bisection on something that needs the satellite's state, so it can fail.
    fn find(
        &self,
        a: Utc,
        b: Utc,
        test: impl Fn(&FixedState) -> bool,
    ) -> Result<(Utc, Utc), Failure> {
        let failure = std::cell::RefCell::new(None);
        let found = bisect(a, b, |t| match self.state(t) {
            Ok(state) => test(&state),
            Err(f) => {
                failure.replace(Some(f));
                false
            }
        });
        match failure.into_inner() {
            Some(f) => Err(f),
            None => Ok(found),
        }
    }

    /// Everything about one pass, or `None` if it lies outside the period.
    fn pass(&self, stretch: &[Sample]) -> Result<Option<Pass>, Failure> {
        let inside: Vec<_> = stretch
            .iter()
            .copied()
            .filter(|s| (self.from..=self.stop).contains(&s.time))
            .collect();
        let (Some(first), Some(last)) = (inside.first(), inside.last()) else {
            return Ok(None);
        };

        let lowest = self.least_incidence(&inside)?;
        let mut pass = Pass {
            lowest,
            windows: Vec::new(),
            least_squint: None,
        };
        if !incidence_max(lowest.1).passed() {
            return Ok(Some(pass)); // Always too far to the side.
        }

        // The near part: walk away from the least incidence in both directions until the
        // target is past the flattest look, or the period ends.
        let mut knots = vec![lowest.0];
        for (step, end) in [(-FINE_STEP, first.time), (FINE_STEP, last.time)] {
            let mut t = lowest.0;
            while t != end && incidence_max(self.view(t)?.incidence_deg).passed() {
                t = if step < 0.0 {
                    (t + step).max(end)
                } else {
                    (t + step).min(end)
                };
                knots.push(t);
            }
        }
        knots.sort_by(f64::total_cmp);
        knots.dedup();

        // Zero squint: the target goes from ahead to behind.
        let mut zero_squint = None;
        for pair in knots.windows(2) {
            let ahead = |s: &FixedState| view(s, &self.site).forward > 0.0;
            if ahead(&self.state(pair[0])?) && !ahead(&self.state(pair[1])?) {
                zero_squint = Some(self.find(pair[0], pair[1], ahead)?.0);
            }
        }
        knots.extend(zero_squint);
        knots.sort_by(f64::total_cmp);
        knots.dedup();

        let pieces = self.pieces(&knots)?;
        let least_squint = |parts: &[(Utc, Utc)]| self.least_squint(parts, zero_squint);

        // Neighbouring pieces that are both inside belong to one window: only the quality range
        // changes between them.
        let mut windows: Vec<Vec<&Piece>> = Vec::new();
        for piece in pieces.iter().filter(|p| p.in_limits) {
            match windows.last_mut() {
                Some(w) if piece.start - w[w.len() - 1].end < 10.0 * TIME_RESOLUTION => {
                    w.push(piece);
                }
                _ => windows.push(vec![piece]),
            }
        }

        for window in &windows {
            let parts = |quality_only: bool| -> Vec<_> {
                window
                    .iter()
                    .filter(|p| p.in_quality || !quality_only)
                    .map(|p| (p.start, p.end))
                    .collect()
            };
            let quality = parts(true);
            let shown = if quality.is_empty() {
                least_squint(&parts(false))?
            } else {
                least_squint(&quality)?
            };
            let Some((time, _)) = shown else { continue };
            let (start, end) = (window[0].start, window[window.len() - 1].end);
            pass.windows.push(self.opportunity(
                Edge {
                    time: start,
                    cut: start == self.from,
                },
                Edge {
                    time: end,
                    cut: end == self.stop,
                },
                time,
                self.closest_approach(stretch)?,
            )?);
        }

        if pass.windows.is_empty() {
            let in_reach: Vec<_> = pieces
                .iter()
                .filter(|p| p.incidence_ok)
                .map(|p| (p.start, p.end))
                .collect();
            pass.least_squint = least_squint(&in_reach)?;
        }
        Ok(Some(pass))
    }

    /// The least incidence among the samples, then exactly: it lies where the satellite stops
    /// climbing, between the neighbours of the best sample. At an end of the period it may still
    /// be climbing, or already be sinking, and then the end itself is the least.
    fn least_incidence(&self, samples: &[Sample]) -> Result<(Utc, f64), Failure> {
        let mut best = 0;
        for (i, s) in samples.iter().enumerate() {
            if s.incidence_deg < samples[best].incidence_deg {
                best = i;
            }
        }
        let before = samples[best.saturating_sub(1)];
        let after = samples[(best + 1).min(samples.len() - 1)];
        if before.climb_rate > 0.0 && after.climb_rate <= 0.0 {
            let climbing = |s: &FixedState| climb_rate(s, &self.site) > 0.0;
            let (time, _) = self.find(before.time, after.time, climbing)?;
            return Ok((time, self.view(time)?.incidence_deg));
        }
        Ok((samples[best].time, samples[best].incidence_deg))
    }

    /// The least distance: where it stops shrinking.
    fn closest_approach(&self, stretch: &[Sample]) -> Result<Option<ClosestApproach>, Failure> {
        for pair in stretch.windows(2) {
            if pair[0].range_rate < 0.0 && pair[1].range_rate >= 0.0 {
                let coming = |s: &FixedState| range_rate(s, &self.site) < 0.0;
                let (time, _) = self.find(pair[0].time, pair[1].time, coming)?;
                let v = self.view(time)?;
                return Ok(Some(ClosestApproach {
                    time,
                    distance_km: v.distance_km,
                    incidence_deg: v.incidence_deg,
                }));
            }
        }
        Ok(None)
    }

    /// Cuts the near part at every crossing of every limit, and tests each piece in its middle.
    fn pieces(&self, knots: &[Utc]) -> Result<Vec<Piece>, Failure> {
        let mut crossings = Vec::new();
        for pair in knots.windows(2) {
            let (a, b) = (self.view(pair[0])?, self.view(pair[1])?);
            for limit in LIMITS {
                if limit(&a).passed() != limit(&b).passed() {
                    let test = |s: &FixedState| limit(&view(s, &self.site)).passed();
                    crossings.push(self.find(pair[0], pair[1], test)?);
                }
            }
        }
        crossings.sort_by(|a, b| a.0.total_cmp(&b.0));

        let mut pieces = Vec::new();
        let mut start = knots[0];
        let end = knots[knots.len() - 1];
        for (before, after) in crossings.into_iter().chain([(end, end)]) {
            // Two limits crossed at the same moment leave no piece between them.
            if before >= start {
                let v = self.view(start + (before - start) / 2.0)?;
                let passed = |limits: &[Limit]| limits.iter().all(|l| l(&v).passed());
                pieces.push(Piece {
                    start,
                    end: before,
                    incidence_ok: passed(&LIMITS[..2]),
                    in_limits: passed(&LIMITS[..3]),
                    in_quality: passed(&LIMITS[3..]),
                });
            }
            start = start.max(after);
        }
        Ok(pieces)
    }

    /// The moment of least squint, whatever its sign, in the given stretches. Squint falls all
    /// the way through a pass, so its size is least at zero squint, or else at an end.
    fn least_squint(
        &self,
        stretches: &[(Utc, Utc)],
        zero_squint: Option<Utc>,
    ) -> Result<Option<(Utc, f64)>, Failure> {
        let mut best: Option<(Utc, f64)> = None;
        for &(start, end) in stretches {
            let zero = zero_squint.filter(|z| (start..=end).contains(z));
            for time in [Some(start), zero, Some(end)].into_iter().flatten() {
                let size = self.view(time)?.squint_deg.abs();
                if best.is_none_or(|(_, least)| size < least - SQUINT_TIE) {
                    best = Some((time, size));
                }
            }
        }
        Ok(best)
    }

    fn moment(&self, time: Utc) -> Result<Moment, Failure> {
        let state = self.state(time)?;
        let v = view(&state, &self.site);
        Ok(Moment {
            time,
            satellite_position_km: state.position,
            satellite_velocity_km_s: state.velocity,
            target_position_km: self.site.position,
            vertical: self.site.up,
            line_of_sight: v.line_of_sight,
            distance_km: v.distance_km,
            incidence_deg: v.incidence_deg,
            squint_deg: v.squint_deg,
            side: v.side,
            elements_epoch: self.identity.epoch,
            elements_age_days: self.identity.age_days(time),
        })
    }

    fn opportunity(
        &self,
        start: Edge,
        end: Edge,
        shown: Utc,
        closest_approach: Option<ClosestApproach>,
    ) -> Result<Opportunity, Failure> {
        let v = self.view(shown)?;
        let shown = self.moment(shown)?;
        let below = GroundPoint::below(shown.satellite_position_km);
        Ok(Opportunity {
            start,
            end,
            shown,
            limits: [LIMITS[0](&v), LIMITS[1](&v), LIMITS[2](&v)],
            quality: [LIMITS[3](&v), LIMITS[4](&v)],
            closest_approach,
            timing: timing_error(
                shown.elements_age_days * 24.0,
                rough_height_km(shown.satellite_position_km),
            ),
            daylight: daylight(start.time, &self.target),
            ground: Ground {
                latitude_deg: below.latitude_deg,
                longitude_deg: below.longitude_deg,
                height_km: below.height_km,
                distance_km: distance_along_ground_km(&below.on_the_ground(), &self.target),
                radius: MEAN_RADIUS,
            },
        })
    }

    /// Reasons 3, 4 and 5, for a stretch with no opportunity.
    fn reason(&self, passes: &[Pass]) -> Result<Reason, Failure> {
        // The pass that stood highest in the target's sky. There is always one: the start of the
        // period belongs to a pass.
        let mut highest = &passes[0];
        for pass in passes {
            if pass.lowest.1 < highest.lowest.1 {
                highest = pass;
            }
        }
        let at = self.moment(highest.lowest.0)?;

        let elevation = Check::at_least("elevation", 90.0 - at.incidence_deg, HORIZON);
        if !elevation.passed() {
            return Ok(Reason::NeverRises {
                elevation,
                at,
                inclination_deg: self.identity.inclination_deg,
                target_latitude_deg: self.target.latitude_deg,
            });
        }

        let incidence = incidence_max(at.incidence_deg);
        if !incidence.passed() {
            return Ok(Reason::TooFarToTheSide { incidence, at });
        }

        // Some pass came inside 45 deg. The nearest miss is the one with the least squint.
        let mut nearest = highest;
        for pass in passes {
            if let Some((_, squint)) = pass.least_squint {
                if nearest.least_squint.is_none_or(|(_, least)| squint < least) {
                    nearest = pass;
                }
            }
        }
        let squint = match nearest.least_squint {
            Some((time, size)) => Some(SquintMiss {
                check: Check::at_most("squint", size, SQUINT_MAX),
                at: self.moment(time)?,
            }),
            None => None,
        };
        Ok(Reason::SquintBeyondLimit {
            squint,
            least_incidence: Check::at_least("incidence", nearest.lowest.1, INCIDENCE_MIN),
            least_incidence_time: nearest.lowest.0,
        })
    }
}

/// A stretch in which no limit is crossed.
struct Piece {
    start: Utc,
    end: Utc,
    /// Incidence is inside 5 to 45 deg.
    incidence_ok: bool,
    /// So is squint: this is an opportunity.
    in_limits: bool,
    /// Incidence is inside 20 to 40 deg.
    in_quality: bool,
}

type Limit = fn(&View) -> Check;

/// The limits, as tests of a view: first the two of incidence and the one of squint, which decide,
/// then the two of the quality range, which only grade.
const LIMITS: [Limit; 5] = [
    |v| Check::at_least("incidence", v.incidence_deg, INCIDENCE_MIN),
    |v| incidence_max(v.incidence_deg),
    |v| Check::at_most("squint", v.squint_deg.abs(), SQUINT_MAX),
    |v| Check::at_least("incidence", v.incidence_deg, QUALITY_MIN),
    |v| Check::at_most("incidence", v.incidence_deg, QUALITY_MAX),
];

fn incidence_max(incidence_deg: f64) -> Check {
    Check::at_most("incidence", incidence_deg, INCIDENCE_MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn wait(windows: &[(Utc, Utc)]) -> (Utc, bool, Utc, bool) {
        let w = longest_wait(windows.iter().copied(), 0.0, 100.0);
        (w.start.time, w.start.cut, w.end.time, w.end.cut)
    }

    #[test]
    fn the_longest_wait_counts_both_ends_of_the_period() {
        assert_eq!(wait(&[]), (0.0, true, 100.0, true));
        assert_eq!(wait(&[(60.0, 70.0)]), (0.0, true, 60.0, false));
        assert_eq!(wait(&[(20.0, 30.0)]), (30.0, false, 100.0, true));
        assert_eq!(
            wait(&[(20.0, 30.0), (75.0, 80.0)]),
            (30.0, false, 75.0, false)
        );
        // Open all the time: there is nothing to wait for.
        assert_eq!(wait(&[(0.0, 100.0)]), (100.0, false, 100.0, true));
    }

    #[test]
    fn a_short_window_inside_a_long_one_ends_no_wait() {
        let windows = [(10.0, 60.0), (20.0, 25.0), (70.0, 72.0), (71.0, 80.0)];
        assert_eq!(wait(&windows), (80.0, false, 100.0, true));
        // The order in which they come does not matter.
        let turned: Vec<_> = windows.iter().rev().copied().collect();
        assert_eq!(wait(&turned), wait(&windows));
    }

    #[test]
    fn of_two_equal_waits_the_earlier_is_given() {
        assert_eq!(
            wait(&[(30.0, 40.0), (70.0, 100.0)]),
            (0.0, true, 30.0, false)
        );
    }
}
