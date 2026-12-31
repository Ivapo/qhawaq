//! The calls of the live map on the command line: the same numbers that the page gets.
//!
//! ```text
//! echo '[["ground_points", 1798646400], ["reach", 3, 1798646400]]' |
//!     cargo run --example live -- fixtures/iceye-2026-12-30.json
//! ```
//!
//! It reads a list of calls, each with its name and its arguments in the order of the binding, and
//! writes a list of answers. A call that fails gives `{"error": "..."}`. JSON has no NaN, so a
//! number that is NaN in the page is `null` here. Gate A8 uses it as the native answer.

use std::io::Read;

use qhawaq_engine::orbit::Fleet;
use qhawaq_engine::{reach, sun};
use serde::{de::DeserializeOwned, Serialize};
use serde_json::{json, Value};

/// One argument of a call.
fn arg<T: DeserializeOwned>(call: &Value, i: usize) -> Result<T, String> {
    serde_json::from_value(call[i].clone()).map_err(|e| format!("argument {i} of {call}: {e}"))
}

/// As text at once, so that the fields stay in the order in which the page gets them.
fn text(answer: impl Serialize) -> Result<String, String> {
    serde_json::to_string(&answer).map_err(|e| e.to_string())
}

fn answer(fleet: &Fleet, call: &Value) -> Result<String, String> {
    match call[0].as_str().unwrap_or_default() {
        "ground_points" => text(fleet.ground_points(arg(call, 1)?)),
        "ground_track" => {
            let (satellite, from) = (arg(call, 1)?, arg(call, 2)?);
            text(fleet.ground_track(satellite, from, arg(call, 3)?, arg(call, 4)?)?)
        }
        "sun_elevations" => {
            let (latitudes, longitudes): (Vec<f64>, Vec<f64>) = (arg(call, 2)?, arg(call, 3)?);
            text(sun::elevations(arg(call, 1)?, &latitudes, &longitudes)?)
        }
        "sun_elevations_at" => {
            let points: Vec<f64> = arg(call, 2)?;
            text(sun::elevations_at(arg(call, 1)?, &points)?)
        }
        "day_and_night" => {
            let (latitude, longitude) = (arg(call, 1)?, arg(call, 2)?);
            text(sun::day_and_night(
                latitude,
                longitude,
                arg(call, 3)?,
                arg(call, 4)?,
            )?)
        }
        "reach" => text(reach::of_satellite(fleet, arg(call, 1)?, arg(call, 2)?)?),
        name => Err(format!("There is no call {name:?}")),
    }
}

fn main() -> Result<(), String> {
    let list = std::env::args()
        .nth(1)
        .ok_or("usage: live LIST.json < CALLS.json")?;
    let text = std::fs::read_to_string(&list).map_err(|e| format!("{list}: {e}"))?;
    let fleet = Fleet::from_json(&text)?;
    let mut calls = String::new();
    let read = std::io::stdin().read_to_string(&mut calls);
    read.map_err(|e| e.to_string())?;
    let calls: Vec<Value> = serde_json::from_str(&calls).map_err(|e| e.to_string())?;
    let answers: Vec<_> = calls
        .iter()
        .map(|c| answer(&fleet, c).unwrap_or_else(|error| json!({ "error": error }).to_string()))
        .collect();
    println!("[{}]", answers.join(","));
    Ok(())
}
