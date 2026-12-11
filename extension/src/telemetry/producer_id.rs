use arma_rs::{FromArma, FromArmaError};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ProducerId(pub i32);

impl ProducerId {
    pub fn path_name(self) -> String {
        self.0.to_string()
    }
}

impl FromArma for ProducerId {
    fn from_arma(value: String) -> Result<Self, FromArmaError> {
        parse_producer(&value).ok_or_else(|| FromArmaError::InvalidPrimitive(value))
    }
}

pub fn parse_producer(raw: &str) -> Option<ProducerId> {
    let trimmed = raw.trim();
    let text = trimmed.strip_prefix('"').and_then(|body| body.strip_suffix('"')).unwrap_or(trimmed);
    if let Ok(id) = text.parse::<i32>() {
        return Some(ProducerId(id));
    }
    let number = text.parse::<f64>().ok()?;
    if !number.is_finite() || number.fract() != 0.0 {
        return None;
    }
    let id = number as i32;
    if id as f64 != number {
        return None;
    }
    Some(ProducerId(id))
}

pub fn integer_dir_name(name: &str) -> bool {
    parse_producer(name).is_some_and(|id| id.path_name() == name)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn accepts_an_integer_and_a_whole_number() {
        assert_eq!(parse_producer("3").unwrap().0, 3);
        assert_eq!(parse_producer("\"2\"").unwrap().0, 2);
        assert_eq!(parse_producer("1.0").unwrap().0, 1);
        assert!(parse_producer("server-server").is_none());
        assert!(parse_producer("1.5").is_none());
        assert!(integer_dir_name("1"));
        assert!(!integer_dir_name("01"));
        assert!(!integer_dir_name("server-server"));
    }
}
