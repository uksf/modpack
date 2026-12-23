use super::parse::{text, whole_number, Parser, Value};
use super::row::{sample, Sample};

pub type Stamp = [u32; 5];

pub struct FrameGroup {
    pub stamp: Stamp,
    pub rows: Vec<Sample>,
}

pub fn chargeable(stamp: &str, rows: &str) -> (u64, u64) {
    let (decoded, gaps) = groups(stamp, rows);
    let valid = decoded.iter().map(|group| group.rows.len() as u64).sum();
    (valid, gaps)
}

pub fn groups(default_stamp: &str, rows: &str) -> (Vec<FrameGroup>, u64) {
    let mut parser = Parser::new(rows);
    let Some(Value::Arr(items)) = parser.parse() else {
        return (Vec::new(), super::parse::count_top(rows));
    };
    let mut out = Vec::new();
    let mut current = batch_stamp(default_stamp).map(|stamp| FrameGroup { stamp, rows: Vec::new() });
    let mut gaps = 0_u64;
    for item in items {
        if let Some(stamp) = marker_stamp(&item) {
            out.extend(current.replace(FrameGroup { stamp, rows: Vec::new() }));
            continue;
        }
        match (sample(item), current.as_mut()) {
            (Some(row), Some(group)) => group.rows.push(row),
            _ => gaps += 1,
        }
    }
    out.extend(current);
    out.retain(|group| !group.rows.is_empty());
    (out, gaps)
}

fn batch_stamp(text: &str) -> Option<Stamp> {
    match Parser::new(text).parse()? {
        Value::Arr(fields) => parse_dated(&fields),
        _ => None,
    }
}

fn parse_dated(fields: &[Value]) -> Option<Stamp> {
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

fn marker_stamp(value: &Value) -> Option<Stamp> {
    let Value::Arr(fields) = value else { return None };
    if fields.first().and_then(text).as_deref() != Some("#") {
        return None;
    }
    parse_dated(&fields[1..])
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
    use super::{batch_stamp, chargeable, groups, unprocessed, Stamp};

    fn encoded(stamp: &Stamp, rows: &[super::Sample]) -> Vec<u8> {
        let mut out = Vec::new();
        encode_batch(&mut out, stamp, rows);
        out
    }

    #[test]
    fn unprocessed_counts_every_item_but_valid_frame_markers() {
        let rows = r##"[["#",2026,12,11,20000,1],[0,"a",1],5,[],[["x"]],["#",2026,12,11,99999,1],["#",2026,12,11,86399,800]]"##;
        let (valid, gaps) = chargeable("", rows);
        assert_eq!((valid, gaps), (2, 3));
        assert_eq!(unprocessed(rows), 5);
        assert_eq!(unprocessed(r#"[[0,"a"],[1,"b""#), 2);
        assert_eq!(unprocessed("not rows"), 0);
    }

    fn row(id: &str) -> String {
        format!(r#"[0,"{id}",1,2,3,0,0,1,0,0,0,"amov","STAND","",0]"#)
    }

    #[test]
    fn a_dated_stamp_stays_exact_past_the_float_limit() {
        assert_eq!(batch_stamp("[2026.0000,12.0000,11.0000,16777.0000,217.0000]"), Some([2026, 12, 11, 16777, 217]));
        assert_eq!(batch_stamp("[2026,12,11,86400,0]"), None);
        assert_eq!(batch_stamp("[16777,217]"), None);
        assert_eq!(batch_stamp(""), None);
    }

    #[test]
    fn a_row_without_a_time_is_a_gap() {
        let (decoded, gaps) = groups("[12,34,56,789]", r##"[[0,"lost"],["#",2026,12,11,1,2],[0,"kept"]]"##);
        assert_eq!(gaps, 1);
        assert_eq!(decoded.len(), 1);
        assert_eq!(decoded[0].rows[0].fields[0], Token::Text("kept".into()));
    }

    #[test]
    fn decoded_row_times_match_the_frame_times() {
        let rows = format!(r##"[["#",2026,12,11,20000,1],{},["#",2026,12,11,20000,40],{}]"##, row("a"), row("b"));
        let (decoded, gaps) = groups("", &rows);
        assert_eq!(gaps, 0);
        assert_eq!(decoded.len(), 2);
        assert_eq!(decoded[0].rows[0].fields[0], Token::Text("a".into()));
        assert_eq!(decoded[1].rows[0].fields[0], Token::Text("b".into()));
        assert_eq!([decoded[0].stamp, decoded[1].stamp], [[2026, 12, 11, 20_000, 1], [2026, 12, 11, 20_000, 40]]);
        let encoded = decoded.iter().map(|group| encoded(&group.stamp, &group.rows)).collect::<Vec<_>>();
        let text = String::from_utf8(encoded.concat()).unwrap();
        let mut stamp = 0_u32;
        let mut seen = Vec::new();
        for line in text.lines() {
            if let Some(rest) = line.strip_prefix("S\t") {
                let parts: Vec<u32> = rest.split('\t').map(|part| part.parse().unwrap()).collect();
                stamp = parts[3] * 1000 + parts[4];
            }
            if line.starts_with("R\t") {
                seen.push(stamp);
            }
        }
        assert_eq!(seen, vec![20_000_001, 20_000_040]);
    }

    #[test]
    fn short_numeric_rows_are_not_stamps() {
        let (decoded, gaps) = groups("[2026,12,11,1,0]", "[[27,5],[20]]");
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
        let (decoded, gaps) = groups("", rows);
        assert_eq!(gaps, 0);
        assert_eq!(decoded.len(), 1);
        let text = String::from_utf8(encoded(&decoded[0].stamp, &decoded[0].rows)).unwrap();
        assert!(text.starts_with("S\t2026\t12\t11\t86399\t800\n"), "{text}");
    }
}
