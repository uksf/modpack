use super::parse::{Parser, Value};

pub const ARRAY_MARK: char = '\u{1e}';

#[derive(Clone, Debug, PartialEq)]
pub enum Token {
    Text(String),
    List(String),
}

impl Token {
    pub fn encode(&self) -> String {
        match self {
            Token::Text(text) => sanitize(text),
            Token::List(json) => format!("{ARRAY_MARK}{json}"),
        }
    }
}

#[derive(Clone, Debug, PartialEq)]
pub struct Sample {
    pub kind: String,
    pub fields: Vec<Token>,
}

impl Sample {
    pub fn id(&self) -> &str {
        match self.fields.first() {
            Some(Token::Text(text)) => text,
            _ => "",
        }
    }
}

pub fn sample(value: Value) -> Option<Sample> {
    let Value::Arr(items) = value else { return None };
    let mut items = items.into_iter();
    let kind = scalar(&items.next()?)?;
    let mut fields = Vec::new();
    for item in items {
        fields.push(token(item));
    }
    Some(Sample { kind, fields })
}

pub fn samples(rows: &str) -> (Vec<Sample>, u64) {
    let mut parser = Parser::new(rows);
    let Some(Value::Arr(items)) = parser.parse() else {
        return (Vec::new(), super::parse::count_top(rows));
    };
    let mut parsed = Vec::with_capacity(items.len());
    let mut gaps = 0;
    for item in items {
        match sample(item) {
            Some(row) => parsed.push(row),
            None => gaps += 1,
        }
    }
    (parsed, gaps)
}

fn token(value: Value) -> Token {
    match value {
        Value::Arr(items) => Token::List(json_array(&items)),
        other => Token::Text(scalar(&other).unwrap_or_default()),
    }
}

fn scalar(value: &Value) -> Option<String> {
    match value {
        Value::Num(token) => Some(trim_number(token)),
        Value::Str(token) => Some(token.clone()),
        Value::Bool(flag) => Some(flag.to_string()),
        Value::Nil => Some(String::new()),
        Value::Arr(_) => None,
    }
}

fn trim_number(token: &str) -> String {
    if !token.contains('.') || token.contains(['e', 'E']) {
        return token.to_string();
    }
    let trimmed = token.trim_end_matches('0').trim_end_matches('.');
    match trimmed {
        "-0" | "-" | "" => "0".to_string(),
        other => other.to_string(),
    }
}

fn json_array(items: &[Value]) -> String {
    let mut out = String::from("[");
    for (index, item) in items.iter().enumerate() {
        if index > 0 {
            out.push(',');
        }
        out.push_str(&json_value(item));
    }
    out.push(']');
    out
}

fn json_value(value: &Value) -> String {
    match value {
        Value::Arr(items) => json_array(items),
        Value::Num(token) => trim_number(token),
        Value::Bool(flag) => flag.to_string(),
        Value::Nil => "null".to_string(),
        Value::Str(token) => json_string(token),
    }
}

fn json_string(text: &str) -> String {
    let mut out = String::from("\"");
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
    out
}

pub fn sanitize(value: &str) -> String {
    value.replace(['\t', '\n', '\r', ARRAY_MARK], " ")
}

#[cfg(test)]
mod tests {
    use super::*;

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
        assert_eq!(parsed[3].fields[1].encode(), format!("{ARRAY_MARK}[\"pelvis\",\"head\"]"));
    }

    #[test]
    fn fixed_point_numbers_drop_trailing_zeros() {
        let (parsed, gaps) = samples(r#"[[14.0000,5.0000,1.2500,-0.0000,0.5000,100,"7.000",[1.2500,3.0000]]]"#);
        assert_eq!(gaps, 0);
        assert_eq!(parsed[0].kind, "14");
        let fields: Vec<String> = parsed[0].fields.iter().map(Token::encode).collect();
        assert_eq!(fields.join("|"), format!("5|1.25|0|0.5|100|7.000|{ARRAY_MARK}[1.25,3]"));
    }
}
