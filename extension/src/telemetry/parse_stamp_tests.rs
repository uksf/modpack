use super::frames::groups;
use super::row::Token;

#[test]
fn event_fields_preserve_unicode_and_quotes() {
    let (decoded, gaps) = groups("[2026,12,11,3600,4]", r#"[[14,"2:1","B_Soldier_F","WEST","Alpha","José ""Mac"""]]"#);
    assert_eq!(gaps, 0);
    let rows = &decoded[0].rows;
    assert_eq!(rows.len(), 1);
    assert_eq!(rows[0].kind, "14");
    assert_eq!(rows[0].fields[0], Token::Text("2:1".to_string()));
    assert_eq!(rows[0].fields[4], Token::Text("José \"Mac\"".to_string()));
}
