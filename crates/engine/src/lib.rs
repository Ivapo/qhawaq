//! Which satellite can image a place next, when, and why the others cannot.
//!
//! Everything here is a pure function of time: no clock, no network, no hidden state. Give a
//! function the same moment twice and it gives the same answer twice.
//!
//! To learn the physics, read the files in this order. Each one uses only those before it:
//!
//! 1. [`time`]: from a UTC clock to the angle the Earth has turned.
//! 2. [`frames`]: from axes fixed to the stars to axes fixed to the Earth.
//! 3. [`earth`]: from latitude and longitude to a point, and which way is up there.
//! 4. [`geometry`]: incidence, side and squint, the angles that decide everything.
//! 5. [`orbit`]: where a satellite is. The one long recipe that is not written here.
//! 6. [`sun`]: how high the Sun stands over a place, and when it is day there.
//! 7. [`reach`]: from one moment, the area that those angles allow.
//! 8. [`search`]: from one place, the moments when those angles are inside the limits.
//!
//! [`limits`] holds every limit, and [`sourced`] makes each one say where it comes from.

pub mod earth;
pub mod frames;
pub mod geometry;
pub mod limits;
pub mod orbit;
pub mod reach;
pub mod search;
pub mod sourced;
pub mod sun;
pub mod time;
pub mod vector;
