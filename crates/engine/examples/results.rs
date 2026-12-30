//! The engine on the command line: the same JSON that the page gets.
//!
//! ```text
//! cargo run --example results -- fixtures/iceye-2026-12-30.json 2026-12-30T16:00:00Z 72 60.17,24.94
//! ```
//!
//! With more than one place it writes a list, one result for each. Gates A6 and A8 use it as the
//! native answer.

use qhawaq_engine::earth::Target;
use qhawaq_engine::orbit::Fleet;
use qhawaq_engine::search::search_fleet;
use qhawaq_engine::time::parse_utc;

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let [list, from, hours, places @ ..] = args.as_slice() else {
        return Err("usage: results LIST.json START HOURS LAT,LON [LAT,LON ...]".to_owned());
    };
    let text = std::fs::read_to_string(list).map_err(|e| format!("{list}: {e}"))?;
    let fleet = Fleet::from_json(&text)?;
    let from = parse_utc(from).ok_or("START must look like 2026-12-30T16:00:00Z")?;
    let hours: f64 = hours.parse().map_err(|_| "HOURS must be a number")?;
    let mut results = Vec::new();
    for place in places {
        let (lat, lon) = place.split_once(',').ok_or("a place is LAT,LON")?;
        let number = |s: &str| s.parse::<f64>().map_err(|e| format!("{s}: {e}"));
        let target = Target::new(number(lat)?, number(lon)?, 0.0);
        results.push(search_fleet(&fleet, &target, from, hours));
    }
    println!(
        "{}",
        serde_json::to_string(&results).map_err(|e| e.to_string())?
    );
    Ok(())
}
