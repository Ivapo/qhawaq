//! A constant that says where it comes from, and a test that carries its own numbers.

use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};

/// Where a number comes from. There is no fourth case, and no way to leave it out.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum Origin {
    /// Looked up in a document that anyone can open.
    Published {
        source: &'static str,
        url: &'static str,
    },
    /// Worked out from data by this project.
    Measured { data: &'static str },
    /// Neither. The page marks it as assumed.
    Assumed { reason: &'static str },
}

/// A number, its unit and its origin.
///
/// The fields are private, so the three functions below are the only way to make one, and each
/// asks for an origin.
#[derive(Clone, Copy, Debug, PartialEq, Serialize)]
pub struct Sourced {
    value: f64,
    unit: &'static str,
    origin: Origin,
    /// A published number can still be used in a way that nobody published. That part is said
    /// here, and the page marks it as assumed too.
    assumed_part: Option<&'static str>,
}

impl Sourced {
    pub const fn published(
        value: f64,
        unit: &'static str,
        source: &'static str,
        url: &'static str,
    ) -> Self {
        Self::new(value, unit, Origin::Published { source, url })
    }

    pub const fn measured(value: f64, unit: &'static str, data: &'static str) -> Self {
        Self::new(value, unit, Origin::Measured { data })
    }

    pub const fn assumed(value: f64, unit: &'static str, reason: &'static str) -> Self {
        Self::new(value, unit, Origin::Assumed { reason })
    }

    const fn new(value: f64, unit: &'static str, origin: Origin) -> Self {
        Self {
            value,
            unit,
            origin,
            assumed_part: None,
        }
    }

    /// The same number, with the part of its use that is assumed.
    pub const fn assuming(mut self, part: &'static str) -> Self {
        self.assumed_part = Some(part);
        self
    }

    pub const fn value(&self) -> f64 {
        self.value
    }

    pub const fn unit(&self) -> &'static str {
        self.unit
    }

    pub const fn origin(&self) -> Origin {
        self.origin
    }

    pub const fn assumed_part(&self) -> Option<&'static str> {
        self.assumed_part
    }
}

/// Which side of the limit is the good one.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Rule {
    AtLeast,
    AtMost,
}

/// One value held against one limit.
///
/// It does not store whether the value passed. [`Check::passed`] works that out from the two
/// numbers each time, so a verdict can never disagree with the numbers shown beside it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Check {
    pub quantity: &'static str,
    pub measured: f64,
    pub rule: Rule,
    pub limit: Sourced,
}

impl Check {
    pub const fn at_least(quantity: &'static str, measured: f64, limit: Sourced) -> Self {
        Self {
            quantity,
            measured,
            rule: Rule::AtLeast,
            limit,
        }
    }

    pub const fn at_most(quantity: &'static str, measured: f64, limit: Sourced) -> Self {
        Self {
            quantity,
            measured,
            rule: Rule::AtMost,
            limit,
        }
    }

    pub fn passed(&self) -> bool {
        match self.rule {
            Rule::AtLeast => self.measured >= self.limit.value(),
            Rule::AtMost => self.measured <= self.limit.value(),
        }
    }
}

/// `passed` is worked out here, at the moment of writing. It is not a field.
impl Serialize for Check {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut s = serializer.serialize_struct("Check", 5)?;
        s.serialize_field("quantity", self.quantity)?;
        s.serialize_field("measured", &self.measured)?;
        s.serialize_field("rule", &self.rule)?;
        s.serialize_field("limit", &self.limit)?;
        s.serialize_field("passed", &self.passed())?;
        s.end()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const LIMIT: Sourced = Sourced::assumed(45.0, "deg", "a test");

    #[test]
    fn a_value_on_the_limit_passes_both_ways() {
        assert!(Check::at_most("angle", 45.0, LIMIT).passed());
        assert!(Check::at_least("angle", 45.0, LIMIT).passed());
        assert!(!Check::at_most("angle", 45.1, LIMIT).passed());
        assert!(!Check::at_least("angle", 44.9, LIMIT).passed());
    }

    #[test]
    fn the_written_form_carries_the_verdict_and_the_origin() {
        let text = serde_json::to_string(&Check::at_most("angle", 50.0, LIMIT)).unwrap();
        assert!(text.contains(r#""passed":false"#), "{text}");
        assert!(text.contains(r#""kind":"assumed""#), "{text}");
    }
}
