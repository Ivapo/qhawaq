//! The prediction checks of gates A2 and A3: real images, and elements published before them.

use std::collections::HashMap;

use qhawaq_engine::earth::{rough_height_km, Target};
use qhawaq_engine::frames::FixedState;
use qhawaq_engine::geometry::{view, Side};
use qhawaq_engine::limits::{ELEMENTS_AGE_MAX, LOW_ORBIT};
use qhawaq_engine::orbit::Satellite;
use qhawaq_engine::search::search_satellite;
use qhawaq_engine::time::{parse_utc, sidereal_rate, Utc};
use qhawaq_engine::vector::Vec3;
use serde_json::{json, Value};

use super::manoeuvre::{lasting_rise_m, semi_major_axis_km};

const HOUR: f64 = 3_600.0;

/// One open image: what ICEYE says about it.
#[derive(Clone)]
pub struct Image {
    pub name: String,
    pub norad_id: u64,
    pub time: Utc,
    pub place: Target,
    pub side: Side,
    pub incidence_deg: f64,
    pub squint_deg: f64,
    pub spot_or_dwell: bool,
    pub precise: bool,
    /// The orbit state nearest the centre time, Earth-fixed, km and km/s.
    pub state_time: Utc,
    pub state: FixedState,
}

impl Image {
    pub fn from_json(v: &Value) -> Self {
        let f = |k: &str| v[k].as_f64().unwrap_or_else(|| panic!("{k} in {v}"));
        let s = |k: &str| v[k].as_str().unwrap_or_else(|| panic!("{k} in {v}"));
        let km = |k: &str| {
            let a = |i: usize| v[k][i].as_f64().unwrap() / 1000.0;
            Vec3::new(a(0), a(1), a(2))
        };
        Self {
            name: s("name").to_owned(),
            norad_id: v["norad_id"].as_u64().unwrap(),
            time: parse_utc(s("time")).unwrap(),
            place: Target::new(f("latitude"), f("longitude"), f("height_m")),
            side: match s("side") {
                "left" => Side::Left,
                "right" => Side::Right,
                other => panic!("side {other}"),
            },
            incidence_deg: f("incidence_deg"),
            squint_deg: f("squint_deg"),
            spot_or_dwell: s("mode").starts_with("SL"),
            precise: s("orbit_precision") == "precise",
            state_time: parse_utc(s("state_time")).unwrap(),
            state: FixedState {
                position: km("position_m"),
                velocity: km("velocity_m_s"),
            },
        }
    }

    pub fn low(&self) -> bool {
        rough_height_km(self.state.position) < LOW_ORBIT.value()
    }
}

pub fn images(fixture: &Value) -> Vec<Image> {
    let list = fixture["images"].as_array().unwrap();
    list.iter().map(Image::from_json).collect()
}

/// A satellite's past elements, in order of epoch. Of two with the same epoch, the last in the file.
pub struct Series(Vec<sgp4::Elements>);

impl Series {
    pub fn new(sets: Vec<sgp4::Elements>) -> Self {
        let mut sets = sets;
        sets.sort_by_key(|e| e.datetime); // A stable sort: the order in the file is kept.
        let mut one_each: Vec<sgp4::Elements> = Vec::new();
        for e in sets {
            match one_each.last_mut() {
                Some(last) if last.datetime == e.datetime => *last = e,
                _ => one_each.push(e),
            }
        }
        Self(one_each)
    }

    fn epoch(e: &sgp4::Elements) -> Utc {
        Satellite::new(e).identity.epoch
    }

    /// For A2: the newest set at least `hours` older than the image, and less than 24 h older
    /// than that.
    pub fn chosen(&self, image_time: Utc, hours: f64) -> Option<usize> {
        let age = |e| (image_time - Self::epoch(e)) / HOUR;
        let i = self.0.iter().rposition(|e| age(e) >= hours)?;
        (age(&self.0[i]) < hours + 24.0).then_some(i)
    }

    /// For A3: the newest set at least `hours` older than the image, whatever its age up to the
    /// page's own limit. It is what a visitor would have had. Changed on 2026-12-30, before any
    /// prediction was run, because the archive has a hole (the note at the end of the spec).
    pub fn newest(&self, image_time: Utc, hours: f64) -> Option<usize> {
        let age = |e| (image_time - Self::epoch(e)) / HOUR;
        let i = self.0.iter().rposition(|e| age(e) >= hours)?;
        (age(&self.0[i]) <= ELEMENTS_AGE_MAX.value() * 24.0).then_some(i)
    }

    pub fn age_hours(&self, i: usize, image_time: Utc) -> f64 {
        (image_time - Self::epoch(&self.0[i])) / HOUR
    }

    pub fn rise_m(&self, used: usize, image_time: Utc) -> Option<f64> {
        let sets: Vec<_> = self
            .0
            .iter()
            .map(|e| (Self::epoch(e), semi_major_axis_km(e.mean_motion)))
            .collect();
        lasting_rise_m(&sets, used, image_time)
    }

    pub fn satellite(&self, i: usize) -> Satellite {
        Satellite::new(&self.0[i])
    }
}

/// Reads the fixture of `checks/images.py`: rows under one list of column names, for each satellite.
pub fn past_elements(fixture: &Value) -> HashMap<u64, Series> {
    let columns = fixture["columns"].as_array().unwrap();
    let mut all: HashMap<u64, Vec<sgp4::Elements>> = HashMap::new();
    for row in fixture["rows"].as_array().unwrap() {
        let mut record = json!({"EPHEMERIS_TYPE": 0, "CLASSIFICATION_TYPE": "U",
            "ELEMENT_SET_NO": 999, "REV_AT_EPOCH": 0, "OBJECT_NAME": null, "OBJECT_ID": null});
        for (name, value) in columns.iter().zip(row.as_array().unwrap()) {
            record[name.as_str().unwrap()] = value.clone();
        }
        let e: sgp4::Elements = serde_json::from_value(record).unwrap();
        all.entry(e.norad_id).or_default().push(e);
    }
    all.into_iter().map(|(k, v)| (k, Series::new(v))).collect()
}

/// Predicted minus actual, split into a timing error in seconds and what remains, in km.
///
/// The error along the path is told as time, because that is what it is: the satellite takes the
/// right road and is early (positive) or late. "Along" is the direction among the stars, so
/// the Earth's rotation is added back to the Earth-fixed velocity (v + w x r).
pub fn timing_and_across(predicted: Vec3, actual: &FixedState, time: Utc) -> (f64, f64) {
    let r = actual.position;
    let w = sidereal_rate(time);
    let velocity = actual.velocity + Vec3::new(-w * r.y, w * r.x, 0.0);
    let difference = predicted - r;
    let along = velocity.unit();
    let distance = difference.dot(along);
    (
        distance / velocity.length(),
        (difference - along * distance).length(),
    )
}

/// One image against one element set. The error is `None` if the orbit model fails.
pub struct Miss {
    pub image: usize,
    pub rise_m: Option<f64>,
    pub error: Option<(f64, f64)>,
}

/// R2 for one age. The second list holds the images with no set of the right age.
pub fn predict(
    images: &[Image],
    past: &HashMap<u64, Series>,
    hours: f64,
) -> (Vec<Miss>, Vec<usize>) {
    let (mut found, mut without) = (Vec::new(), Vec::new());
    for (i, image) in images.iter().enumerate() {
        let used = past
            .get(&image.norad_id)
            .and_then(|s| Some((s, s.chosen(image.time, hours)?)));
        let Some((series, used)) = used else {
            without.push(i);
            continue;
        };
        let predicted = series.satellite(used).state(image.state_time).ok();
        found.push(Miss {
            image: i,
            rise_m: series.rise_m(used, image.time),
            error: predicted.map(|p| timing_and_across(p.position, &image.state, image.state_time)),
        });
    }
    (found, without)
}

/// R3 for one image: how old its elements were, and what was found if its centre time is not inside
/// a predicted opportunity on the right side.
pub struct Placed {
    pub age_hours: Option<f64>,
    pub miss: Option<String>,
}

pub fn place_in_opportunity(
    image: &Image,
    past: &HashMap<u64, Series>,
    hours: f64,
    move_time_s: f64,
) -> Placed {
    let age_hours = past
        .get(&image.norad_id)
        .and_then(|s| Some(s.age_hours(s.newest(image.time, hours)?, image.time)));
    Placed {
        age_hours,
        miss: inside_an_opportunity(image, past, hours, move_time_s).err(),
    }
}

fn inside_an_opportunity(
    image: &Image,
    past: &HashMap<u64, Series>,
    hours: f64,
    move_time_s: f64,
) -> Result<(), String> {
    let series = past.get(&image.norad_id).ok_or("no elements")?;
    let used = series
        .newest(image.time, hours)
        .ok_or("no element set within 168 h")?;
    let satellite = series.satellite(used);
    let time = image.time + move_time_s;
    let result = search_satellite(&satellite, &image.place, time - HOUR, time + HOUR);
    let hit = result
        .opportunities()
        .iter()
        .find(|o| (o.start.time..=o.end.time).contains(&time));
    match hit {
        Some(o) if o.shown.side == image.side => Ok(()),
        Some(_) => Err("the wrong side".to_owned()),
        None => {
            let at = satellite
                .state(time)
                .map(|s| view(&s, &image.place.site()))
                .map_err(|e| e.to_string())?;
            let off = result
                .opportunities()
                .iter()
                .map(|o| (o.start.time - time).abs().min((o.end.time - time).abs()))
                .fold(f64::MAX, f64::min);
            let nearest = if off < HOUR {
                format!("{off:.1} s outside the nearest")
            } else {
                "no opportunity within an hour".to_owned()
            };
            let rise = series.rise_m(used, image.time);
            Err(format!(
                "{nearest}; predicted incidence {:.2}, squint {:.2}; ICEYE says {:.2}, {:.2}; \
                 manoeuvre {}, rise {}",
                at.incidence_deg,
                at.squint_deg,
                image.incidence_deg,
                -image.squint_deg, // ICEYE's sign is the opposite of ours.
                super::manoeuvre::manoeuvred(rise),
                rise.map_or("unknown".to_owned(), |r| format!("{r:.0} m")),
            ))
        }
    }
}
