pub struct Sample {
    pub kind: String,
    pub id: String,
    pub pos: [String; 3],
    pub dir: [String; 3],
    pub vel: [String; 3],
    pub anim: String,
    pub stance: String,
    pub parent: String,
    pub flags: String,
}

pub enum Value {
    Num(String),
    Str(String),
    Arr(Vec<Value>),
    Bool(bool),
    Nil,
}

pub struct Parser<'a> {
    bytes: &'a [u8],
    index: usize,
}

impl<'a> Parser<'a> {
    pub fn new(text: &'a str) -> Self {
        Self { bytes: text.as_bytes(), index: 0 }
    }

    fn skip(&mut self) {
        while self.bytes.get(self.index).is_some_and(u8::is_ascii_whitespace) {
            self.index += 1;
        }
    }

    fn peek(&self) -> Option<u8> {
        self.bytes.get(self.index).copied()
    }

    fn bump(&mut self) -> Option<u8> {
        let byte = self.peek()?;
        self.index += 1;
        Some(byte)
    }

    pub fn parse(&mut self) -> Option<Value> {
        self.skip();
        match self.peek()? {
            b'[' => self.array(),
            b'"' => self.string(),
            b'-' | b'0'..=b'9' => self.number(),
            b't' | b'f' => self.boolean(),
            b'n' | b'<' => self.nil(),
            _ => None,
        }
    }

    fn array(&mut self) -> Option<Value> {
        self.bump()?;
        let mut items = Vec::new();
        loop {
            self.skip();
            if self.peek()? == b']' {
                self.bump();
                return Some(Value::Arr(items));
            }
            items.push(self.parse()?);
            self.skip();
            if self.peek() == Some(b',') {
                self.bump();
            }
        }
    }

    fn string(&mut self) -> Option<Value> {
        self.bump()?;
        let mut out = Vec::new();
        while let Some(byte) = self.bump() {
            if byte == b'"' {
                if self.peek() == Some(b'"') {
                    self.bump();
                    out.push(b'"');
                    continue;
                }
                return String::from_utf8(out).ok().map(Value::Str);
            }
            out.push(byte);
        }
        None
    }

    fn number(&mut self) -> Option<Value> {
        let start = self.index;
        if self.peek() == Some(b'-') {
            self.bump();
        }
        let digits = |parser: &mut Self| {
            let before = parser.index;
            while parser.peek().is_some_and(|byte| byte.is_ascii_digit()) {
                parser.bump();
            }
            parser.index > before
        };
        if !digits(self) {
            return None;
        }
        if self.peek() == Some(b'.') {
            self.bump();
            if !digits(self) {
                return None;
            }
        }
        if matches!(self.peek(), Some(b'e' | b'E')) {
            self.bump();
            if matches!(self.peek(), Some(b'+' | b'-')) {
                self.bump();
            }
            if !digits(self) {
                return None;
            }
        }
        Some(Value::Num(std::str::from_utf8(&self.bytes[start..self.index]).ok()?.to_string()))
    }

    fn boolean(&mut self) -> Option<Value> {
        if self.bytes[self.index..].starts_with(b"true") {
            self.index += 4;
            Some(Value::Bool(true))
        } else if self.bytes[self.index..].starts_with(b"false") {
            self.index += 5;
            Some(Value::Bool(false))
        } else {
            None
        }
    }

    fn nil(&mut self) -> Option<Value> {
        if self.bytes[self.index..].starts_with(b"nil") {
            self.index += 3;
            Some(Value::Nil)
        } else if self.bytes[self.index..].starts_with(b"<null>") {
            self.index += 6;
            Some(Value::Nil)
        } else {
            None
        }
    }
}

fn text(value: &Value) -> Option<String> {
    match value {
        Value::Num(token) | Value::Str(token) => Some(token.clone()),
        Value::Bool(flag) => Some(flag.to_string()),
        Value::Nil => Some(String::new()),
        Value::Arr(_) => None,
    }
}

fn sample(value: Value) -> Option<Sample> {
    let Value::Arr(fields) = value else { return None };
    if fields.len() < 15 {
        return None;
    }
    let mut numbers = Vec::new();
    for field in &fields[2..11] {
        numbers.push(text(field)?);
    }
    Some(Sample {
        kind: text(&fields[0])?,
        id: text(&fields[1])?,
        pos: [numbers[0].clone(), numbers[1].clone(), numbers[2].clone()],
        dir: [numbers[3].clone(), numbers[4].clone(), numbers[5].clone()],
        vel: [numbers[6].clone(), numbers[7].clone(), numbers[8].clone()],
        anim: text(&fields[11])?,
        stance: text(&fields[12])?,
        parent: text(&fields[13])?,
        flags: text(&fields[14])?,
    })
}

pub fn samples(rows: &str) -> (Vec<Sample>, u64) {
    let mut parser = Parser::new(rows);
    let Some(Value::Arr(items)) = parser.parse() else {
        return (Vec::new(), count_top(rows));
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

pub fn stamp_parts(stamp: &str) -> [String; 4] {
    let mut parser = Parser::new(stamp);
    if let Some(Value::Arr(items)) = parser.parse() {
        if items.len() >= 4 {
            return std::array::from_fn(|index| text(&items[index]).unwrap_or_else(|| "0".to_string()));
        }
    }
    if let Some(Value::Num(number)) = Parser::new(stamp).parse() {
        if let Ok(milliseconds) = number.parse::<f64>() {
            if milliseconds.is_finite() && milliseconds >= 0.0 && milliseconds <= 86_400_000.0 && milliseconds.fract() == 0.0 {
                let milliseconds = (milliseconds as u32).min(86_399_999);
                return [milliseconds / 3_600_000, milliseconds / 60_000 % 60, milliseconds / 1_000 % 60, milliseconds % 1_000].map(|part| part.to_string());
            }
        }
    }
    ["0", "0", "0", "0"].map(str::to_string)
}

#[cfg(test)]
mod stamp_tests {
    use super::{samples, stamp_parts};

    #[test]
    fn event_fields_preserve_unicode_and_quotes() {
        let (rows, gaps) = samples(r#"[[14,"2:1","B_Soldier_F","WEST","Alpha","José ""Mac""","","","","","","","","",""]]"#);
        assert_eq!(gaps, 0);
        assert_eq!(rows.len(), 1);
        assert_eq!(rows[0].kind, "14");
        assert_eq!(rows[0].id, "2:1");
        assert_eq!(rows[0].dir[0], "José \"Mac\"");
    }

    #[test]
    fn integer_milliseconds_and_legacy_array_are_decoded() {
        assert_eq!(stamp_parts("45296789.0000"), ["12", "34", "56", "789"]);
        assert_eq!(stamp_parts("[12,34,56,789]"), ["12", "34", "56", "789"]);
        assert_eq!(stamp_parts("0"), ["0", "0", "0", "0"]);
        assert_eq!(stamp_parts("86400000"), ["23", "59", "59", "999"]);
        assert_eq!(stamp_parts("86400001"), ["0", "0", "0", "0"]);
    }
}

pub fn count_top(rows: &str) -> u64 {
    let bytes = rows.as_bytes();
    let mut index = 0;
    let mut depth = 0_i32;
    let mut count = 0_u64;
    let mut in_string = false;
    while index < bytes.len() {
        let byte = bytes[index];
        if in_string {
            if byte == b'"' {
                if bytes.get(index + 1) == Some(&b'"') {
                    index += 2;
                    continue;
                }
                in_string = false;
            }
            index += 1;
            continue;
        }
        match byte {
            b'"' => in_string = true,
            b'[' => {
                if depth == 1 {
                    count += 1;
                }
                depth += 1;
            }
            b']' => depth -= 1,
            _ => {}
        }
        index += 1;
    }
    count
}

pub fn safe_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 80
        && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}
