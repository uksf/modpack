use super::parse::Value;

pub const ARRAY_MARK: char = '\u{1e}';

#[derive(Clone, Debug, PartialEq)]
pub enum Token {
    Text(String),
    List(String),
}

impl Token {
    pub fn write_to(&self, out: &mut Vec<u8>) {
        match self {
            Token::Text(text) => write_sanitized(out, text),
            Token::List(json) => {
                out.push(ARRAY_MARK as u8);
                out.extend_from_slice(json.as_bytes());
            }
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Sample {
    pub kind: String,
    pub fields: Vec<Token>,
}

pub fn sample(value: Value) -> Option<Sample> {
    let Value::Arr(items) = value else { return None };
    let mut items = items.into_iter();
    let kind = scalar(items.next()?)?;
    let fields = items.map(token).collect();
    Some(Sample { kind, fields })
}

fn token(value: Value) -> Token {
    match value {
        Value::Arr(items) => {
            let mut json = String::new();
            json_array(&mut json, &items);
            Token::List(json)
        }
        other => Token::Text(scalar(other).unwrap_or_default()),
    }
}

fn scalar(value: Value) -> Option<String> {
    match value {
        Value::Num(token) => Some(trim_number(token)),
        Value::Str(token) => Some(token),
        Value::Bool(flag) => Some(flag.to_string()),
        Value::Nil => Some(String::new()),
        Value::Arr(_) => None,
    }
}

fn trimmed(token: &str) -> &str {
    if !token.contains('.') || token.contains(['e', 'E']) {
        return token;
    }
    match token.trim_end_matches('0').trim_end_matches('.') {
        "-0" | "-" | "" => "0",
        other => other,
    }
}

fn trim_number(mut token: String) -> String {
    let kept = trimmed(&token);
    if !token.starts_with(kept) {
        return kept.to_string();
    }
    let length = kept.len();
    token.truncate(length);
    token
}

fn json_array(out: &mut String, items: &[Value]) {
    out.push('[');
    for (index, item) in items.iter().enumerate() {
        if index > 0 {
            out.push(',');
        }
        json_value(out, item);
    }
    out.push(']');
}

fn json_value(out: &mut String, value: &Value) {
    match value {
        Value::Arr(items) => json_array(out, items),
        Value::Num(token) => out.push_str(trimmed(token)),
        Value::Bool(flag) => out.push_str(if *flag { "true" } else { "false" }),
        Value::Nil => out.push_str("null"),
        Value::Str(token) => json_string(out, token),
    }
}

fn json_string(out: &mut String, text: &str) {
    out.push('"');
    for ch in text.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
}

pub fn write_sanitized(out: &mut Vec<u8>, value: &str) {
    let reserved = |byte: u8| matches!(byte, b'\t' | b'\n' | b'\r') || byte == ARRAY_MARK as u8;
    if value.bytes().any(reserved) {
        out.extend(value.bytes().map(|byte| if reserved(byte) { b' ' } else { byte }));
    } else {
        out.extend_from_slice(value.as_bytes());
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn samples(rows: &str) -> (Vec<Sample>, u64) {
        let (decoded, gaps) = super::super::frames::groups("[2026,12,11,3600,4]", rows);
        (decoded.into_iter().flat_map(|group| group.rows).collect(), gaps)
    }

    fn encoded(token: &Token) -> String {
        let mut out = Vec::new();
        token.write_to(&mut out);
        String::from_utf8(out).unwrap()
    }

    #[test]
    fn variable_rows_and_nested_arrays_are_not_gaps() {
        let rows = r#"[[7,"2:1",1],[8,"only"],[1,"a","b","c","d","e","f","g","h","i","j","k","l","m","n","o","p","q","r","s","t","u","v","w","x","y","z","aa","ab","ac","ad","ae","af","ag","ah","ai","aj","ak","al","am","an"],[2,"2:1",["pelvis","head"],[]]]"#;
        let (parsed, gaps) = samples(rows);
        assert_eq!(gaps, 0);
        assert_eq!(parsed.len(), 4);
        assert_eq!(parsed[0].fields.len(), 2);
        assert_eq!(parsed[1].fields.len(), 1);
        assert_eq!(parsed[2].fields.len(), 40);
        assert_eq!(parsed[3].fields[1], Token::List(r#"["pelvis","head"]"#.to_string()));
        assert_eq!(parsed[3].fields[2], Token::List("[]".to_string()));
        assert_eq!(encoded(&parsed[3].fields[1]), format!("{ARRAY_MARK}[\"pelvis\",\"head\"]"));
    }

    #[test]
    fn fixed_point_numbers_drop_trailing_zeros() {
        let (parsed, gaps) = samples(r#"[[14.0000,5.0000,1.2500,-0.0000,0.5000,100,"7.000",[1.2500,3.0000]]]"#);
        assert_eq!(gaps, 0);
        assert_eq!(parsed[0].kind, "14");
        let fields: Vec<String> = parsed[0].fields.iter().map(encoded).collect();
        assert_eq!(fields.join("|"), format!("5|1.25|0|0.5|100|7.000|{ARRAY_MARK}[1.25,3]"));
    }
}
