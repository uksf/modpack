use super::parse::{samples, stamp_parts};

#[test]
fn event_fields_preserve_unicode_and_quotes() {
    let (rows, gaps) = samples(r#"[[14,"2:1","B_Soldier_F","WEST","Alpha","José ""Mac""","","","","","","","","",""]]"#);
    assert_eq!(gaps, 0);
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].kind, "14");
    assert_eq!(rows[0].id, "2:1");
    assert_eq!(rows[0].dir[0], "José \"Mac\"");
}
