use super::parse::{text, whole_number, Parser, Value};
use super::row::{sample, Sample};

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Stamp {
    Dated([u32; 5]),
    TimeOfDay([u32; 4]),
    Raw([String; 4]),
}

impl Stamp {
    pub fn parse(stamp: &str) -> Self {
        let mut parser = Parser::new(stamp);
        if let Some(Value::Arr(items)) = parser.parse() {
            if let Some(dated) = parse_dated(&items) {
                return Self::Dated(dated);
            }
            if let Some(time) = parse_time_of_day(&items) {
                return Self::TimeOfDay(time);
            }
            if items.len() >= 4 {
                return Self::Raw(std::array::from_fn(|index| text(&items[index]).unwrap_or_else(|| "0".to_string())));
            }
        }
        Self::TimeOfDay([0, 0, 0, 0])
    }
}

pub struct FrameGroup {
    pub stamp: Stamp,
    pub rows: Vec<Sample>,
}

pub fn chargeable(rows: &str) -> (u64, u64) {
    let (decoded, gaps) = groups("", rows);
    let valid = decoded.iter().map(|group| group.rows.len() as u64).sum();
    (valid, gaps)
}

pub fn groups(default_stamp: &str, rows: &str) -> (Vec<FrameGroup>, u64) {
    let mut parser = Parser::new(rows);
    let Some(Value::Arr(items)) = parser.parse() else {
        return (Vec::new(), super::parse::count_top(rows));
    };
    let mut out = Vec::new();
    let mut current = FrameGroup { stamp: Stamp::parse(default_stamp), rows: Vec::new() };
    let mut gaps = 0_u64;
    for item in items {
        if let Some(stamp) = marker_stamp(&item) {
            if !current.rows.is_empty() {
                out.push(current);
            }
            current = FrameGroup { stamp, rows: Vec::new() };
            continue;
        }
        match sample(item) {
            Some(row) => current.rows.push(row),
            None => gaps += 1,
        }
    }
    if !current.rows.is_empty() {
        out.push(current);
    }
    (out, gaps)
}

fn parse_dated(fields: &[Value]) -> Option<[u32; 5]> {
    if fields.len() != 5 {
        return None;
    }
    let year = whole_number(&fields[0])?;
    let month = whole_number(&fields[1])?;
    let day = whole_number(&fields[2])?;
    let seconds = whole_number(&fields[3])?;
    let millis = whole_number(&fields[4])?;
    if year < 1970 || !(1..=12).contains(&month) || !(1..=31).contains(&day) || seconds > 86_399 || millis > 999 {
        return None;
    }
    Some([year, month, day, seconds, millis])
}

fn parse_time_of_day(fields: &[Value]) -> Option<[u32; 4]> {
    if fields.len() != 2 {
        return None;
    }
    let seconds = whole_number(&fields[0])?;
    let millis = whole_number(&fields[1])?;
    if seconds > 86_399 || millis > 999 {
        return None;
    }
    Some([seconds / 3600, (seconds % 3600) / 60, seconds % 60, millis])
}

fn marker_stamp(value: &Value) -> Option<Stamp> {
    let Value::Arr(fields) = value else { return None };
    if fields.first().and_then(text).as_deref() != Some("#") {
        return None;
    }
    parse_dated(&fields[1..]).map(Stamp::Dated).or_else(|| parse_time_of_day(&fields[1..]).map(Stamp::TimeOfDay))
}

pub fn unprocessed(rows: &str) -> u64 {
    let mut items = 0_u64;
    let mut markers = 0_u64;
    let walked = Parser::new(rows).each_top(|item| {
        items += 1;
        if item.trim_start_matches(|ch: char| ch == '[' || ch.is_ascii_whitespace()).starts_with("\"#\"") && Parser::new(item).parse().is_some_and(|value| marker_stamp(&value).is_some()) {
            markers += 1;
        }
    });
    match walked {
        Some(()) => items - markers,
        None => super::parse::count_top(rows),
    }
}

#[cfg(test)]
mod tests {
    use super::super::format::encode_batch;
    use super::super::row::Token;
    use super::{chargeable, groups, unprocessed, Stamp};

    fn stamp_millis(stamp: &Stamp) -> u32 {
        match stamp {
            Stamp::TimeOfDay([h, m, s, ms]) => ((h * 60 + m) * 60 + s) * 1000 + ms,
            _ => panic!("expected time-of-day stamp, got {stamp:?}"),
        }
    }

    fn encoded(stamp: &Stamp, rows: &[super::Sample]) -> Vec<u8> {
        let mut out = Vec::new();
        encode_batch(&mut out, stamp, rows);
        out
    }

    #[test]
    fn unprocessed_counts_every_item_but_valid_frame_markers() {
        let rows = r##"[["#",20000,1],[0,"a",1],5,[],[["x"]],["#",99999,1],["#",2026,12,11,86399,800]]"##;
        let (valid, gaps) = chargeable(rows);
        assert_eq!((valid, gaps), (2, 3));
        assert_eq!(unprocessed(rows), 5);
        assert_eq!(unprocessed(r#"[[0,"a"],[1,"b""#), 2);
        assert_eq!(unprocessed("not rows"), 0);
    }

    fn row(id: &str) -> String {
        format!(r#"[0,"{id}",1,2,3,0,0,1,0,0,0,"amov","STAND","",0]"#)
    }

    #[test]
    fn two_integer_stamp_stays_exact_past_the_float_limit() {
        assert_eq!(Stamp::parse("[16777.0000,217.0000]"), Stamp::TimeOfDay([4, 39, 37, 217]));
        assert_eq!(stamp_millis(&Stamp::parse("[16777,217]")), 16_777_217);
        assert_eq!(Stamp::parse("[12,34,56,789]"), Stamp::Raw(["12", "34", "56", "789"].map(str::to_string)));
        assert_eq!(Stamp::parse("[86400,0]"), Stamp::TimeOfDay([0, 0, 0, 0]));
    }

    #[test]
    fn decoded_row_times_match_the_frame_times() {
        let rows = format!(r##"[["#",20000,1],{},["#",20000,40],{}]"##, row("a"), row("b"));
        let (decoded, gaps) = groups("[0,0]", &rows);
        assert_eq!(gaps, 0);
        assert_eq!(decoded.len(), 2);
        assert_eq!(decoded[0].rows[0].fields[0], Token::Text("a".into()));
        assert_eq!(decoded[1].rows[0].fields[0], Token::Text("b".into()));
        let times: Vec<u32> = decoded.iter().map(|group| stamp_millis(&group.stamp)).collect();
        assert_eq!(times, vec![20_000_001, 20_000_040]);
        let encoded = decoded.iter().map(|group| encoded(&group.stamp, &group.rows)).collect::<Vec<_>>();
        let text = String::from_utf8(encoded.concat()).unwrap();
        let mut stamp = 0_u32;
        let mut seen = Vec::new();
        for line in text.lines() {
            if let Some(rest) = line.strip_prefix("S\t") {
                let parts: Vec<String> = rest.split('\t').map(str::to_string).collect();
                stamp = ((parts[0].parse::<u32>().unwrap() * 60 + parts[1].parse::<u32>().unwrap()) * 60 + parts[2].parse::<u32>().unwrap()) * 1000 + parts[3].parse::<u32>().unwrap();
            }
            if line.starts_with("R\t") {
                seen.push(stamp);
            }
        }
        assert_eq!(seen, vec![20_000_001, 20_000_040]);
    }

    #[test]
    fn short_numeric_rows_are_not_stamps() {
        let (decoded, gaps) = groups("[1,0]", "[[27,5],[20]]");
        assert_eq!(gaps, 0);
        assert_eq!(decoded.len(), 1);
        assert_eq!(decoded[0].rows[0].kind, "27");
        assert_eq!(decoded[0].rows[0].fields.len(), 1);
        assert_eq!(decoded[0].rows[1].kind, "20");
        assert_eq!(decoded[0].rows[1].fields.len(), 0);
    }

    #[test]
    fn dated_stamp_keeps_the_calendar_day() {
        let rows = r##"[["#",2026,12,11,86399,800],[0,"anchor",1]]"##;
        let (decoded, gaps) = groups("[0,0]", rows);
        assert_eq!(gaps, 0);
        assert_eq!(decoded.len(), 1);
        let text = String::from_utf8(encoded(&decoded[0].stamp, &decoded[0].rows)).unwrap();
        assert!(text.starts_with("S\t2026\t12\t11\t86399\t800\n"), "{text}");
    }
}
