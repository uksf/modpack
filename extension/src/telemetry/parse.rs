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

    pub fn each_top(&mut self, mut each: impl FnMut(&'a str)) -> Option<()> {
        self.skip();
        if self.bump()? != b'[' {
            return None;
        }
        loop {
            self.skip();
            if self.peek()? == b']' {
                self.bump();
                return Some(());
            }
            let start = self.index;
            self.skim()?;
            each(std::str::from_utf8(&self.bytes[start..self.index]).ok()?);
            self.skip();
            if self.peek() == Some(b',') {
                self.bump();
            }
        }
    }

    fn skim(&mut self) -> Option<()> {
        self.skip();
        match self.peek()? {
            b'[' => {
                self.bump();
                loop {
                    self.skip();
                    if self.peek()? == b']' {
                        self.bump();
                        return Some(());
                    }
                    self.skim()?;
                    self.skip();
                    if self.peek() == Some(b',') {
                        self.bump();
                    }
                }
            }
            b'"' => {
                self.bump();
                loop {
                    if self.bump()? == b'"' {
                        if self.peek() != Some(b'"') {
                            return Some(());
                        }
                        self.bump();
                    }
                }
            }
            b'-' | b'0'..=b'9' => self.number_span().map(drop),
            b't' | b'f' => self.boolean().map(drop),
            b'n' | b'<' => self.nil().map(drop),
            _ => None,
        }
    }

    fn number(&mut self) -> Option<Value> {
        self.number_span().map(|span| Value::Num(span.to_string()))
    }

    fn number_span(&mut self) -> Option<&'a str> {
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
        std::str::from_utf8(&self.bytes[start..self.index]).ok()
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

pub(crate) fn text(value: &Value) -> Option<String> {
    match value {
        Value::Num(token) | Value::Str(token) => Some(token.clone()),
        Value::Bool(flag) => Some(flag.to_string()),
        Value::Nil => Some(String::new()),
        Value::Arr(_) => None,
    }
}

pub(crate) fn whole_number(value: &Value) -> Option<u32> {
    let Value::Num(token) = value else { return None };
    let (head, tail) = token.split_once('.').unwrap_or((token.as_str(), "0"));
    if head.is_empty() || !head.bytes().all(|byte| byte.is_ascii_digit()) || tail.bytes().any(|byte| byte != b'0') {
        return None;
    }
    head.parse().ok()
}

pub fn dated_parts(stamp: &str) -> Option<[String; 5]> {
    let mut parser = Parser::new(stamp);
    let Value::Arr(items) = parser.parse()? else { return None };
    if items.len() != 5 {
        return None;
    }
    let year = whole_number(&items[0])?;
    let month = whole_number(&items[1])?;
    let day = whole_number(&items[2])?;
    let seconds = whole_number(&items[3])?;
    let millis = whole_number(&items[4])?;
    if year < 1970 || !(1..=12).contains(&month) || !(1..=31).contains(&day) || seconds > 86_399 || millis > 999 {
        return None;
    }
    Some([year, month, day, seconds, millis].map(|part| part.to_string()))
}

pub fn stamp_parts(stamp: &str) -> [String; 4] {
    let mut parser = Parser::new(stamp);
    if let Some(Value::Arr(items)) = parser.parse() {
        if items.len() == 2 {
            if let (Some(seconds), Some(millis)) = (whole_number(&items[0]), whole_number(&items[1])) {
                if seconds <= 86_399 && millis <= 999 {
                    let hour = seconds / 3600;
                    let minute = (seconds % 3600) / 60;
                    let second = seconds % 60;
                    return [hour, minute, second, millis].map(|part| part.to_string());
                }
            }
        }
        if items.len() >= 4 {
            return std::array::from_fn(|index| text(&items[index]).unwrap_or_else(|| "0".to_string()));
        }
    }
    ["0", "0", "0", "0"].map(str::to_string)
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
