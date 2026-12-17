//! Word (.docx) text in reading order, like mammoth's raw text: each paragraph (table cells included) followed by
//! a blank line; tabs kept; line breaks kept as new lines (mammoth drops them); footnotes, deleted text and field
//! codes left out.
use crate::ReadError;
use quick_xml::escape::resolve_predefined_entity;
use quick_xml::events::Event;
use quick_xml::reader::Reader;

const UNREADABLE: ReadError = ReadError::bad("That Word file could not be read.");

pub fn text(bytes: &[u8]) -> Result<String, ReadError> {
    let entries = crate::zipread::docx_entries(bytes)?;
    let (_, xml) = entries.iter().find(|(n, _)| n == "word/document.xml").ok_or(UNREADABLE)?;
    let mut reader = Reader::from_reader(xml.as_slice());
    let mut out = String::new();
    let mut in_text = 0usize; // inside <w:t>
    let mut depth = 0usize; // open elements: a document cut short is unreadable, not empty
    let mut fallback = 0usize; // inside <mc:Fallback>: Word's older copy of a text box or shape, already read in mc:Choice
    let mut buf = Vec::new();
    loop {
        match reader.read_event_into(&mut buf).map_err(|_| UNREADABLE)? {
            Event::Start(e) => {
                depth += 1;
                match e.name().as_ref() {
                    b"w:t" => in_text += 1,
                    b"mc:Fallback" => fallback += 1,
                    _ => {}
                }
            }
            Event::End(e) => match { depth = depth.saturating_sub(1); e.name() }.as_ref() {
                b"w:t" => in_text = in_text.saturating_sub(1),
                b"mc:Fallback" => fallback = fallback.saturating_sub(1),
                b"w:p" if fallback == 0 => out.push_str("\n\n"),
                _ => {}
            },
            Event::Empty(_) if fallback > 0 => {}
            Event::Empty(e) => match e.name().as_ref() {
                b"w:tab" => out.push('\t'),
                b"w:br" | b"w:cr" => out.push('\n'),
                b"w:p" => out.push_str("\n\n"),
                _ => {}
            },
            Event::Text(_) | Event::CData(_) | Event::GeneralRef(_) if fallback > 0 => {}
            Event::Text(t) if in_text > 0 => out.push_str(&t.decode().map_err(|_| UNREADABLE)?),
            Event::CData(t) if in_text > 0 => out.push_str(&String::from_utf8_lossy(&t)),
            Event::GeneralRef(r) if in_text > 0 => {
                if let Some(c) = r.resolve_char_ref().map_err(|_| UNREADABLE)? {
                    out.push(c);
                } else {
                    let name = r.decode().map_err(|_| UNREADABLE)?;
                    out.push_str(resolve_predefined_entity(&name).ok_or(UNREADABLE)?);
                }
            }
            Event::Eof => break,
            _ => {}
        }
        buf.clear();
    }
    if depth > 0 || in_text > 0 {
        return Err(UNREADABLE);
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::zipread::tests::make_zip;

    fn docx(body: &str) -> Vec<u8> {
        let xml = format!(r#"<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>{body}</w:body></w:document>"#);
        make_zip(&[("[Content_Types].xml", b"<Types/>", 8, None), ("word/document.xml", xml.as_bytes(), 8, None)])
    }

    #[test]
    fn paragraphs_runs_tabs_breaks() {
        let d = docx(r#"<w:p><w:r><w:t>Hello</w:t></w:r><w:r><w:t xml:space="preserve"> world</w:t></w:r></w:p><w:p><w:r><w:t>a</w:t><w:tab/><w:t>b</w:t><w:br/><w:t>c</w:t></w:r></w:p>"#);
        assert_eq!(text(&d).unwrap(), "Hello world\n\na\tb\nc\n\n");
    }

    #[test]
    fn tables_links_and_left_out_parts() {
        let d = docx(r#"<w:tbl><w:tr><w:tc><w:p><w:r><w:t>A1</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>B1</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:p><w:hyperlink><w:r><w:t>link</w:t></w:r></w:hyperlink><w:del><w:r><w:delText>gone</w:delText></w:r></w:del><w:r><w:instrText>PAGE</w:instrText></w:r><w:ins><w:r><w:t>new</w:t></w:r></w:ins></w:p>"#);
        assert_eq!(text(&d).unwrap(), "A1\n\nB1\n\nlinknew\n\n");
    }

    #[test]
    fn pictures_do_not_count_towards_the_limit_but_text_does() {
        let photo = vec![0u8; 30_000_000];
        let xml = br#"<w:document><w:body><w:p><w:r><w:t>Hi</w:t></w:r></w:p></w:body></w:document>"#;
        let pictures = make_zip(&[("word/media/1.png", &photo, 8, None), ("word/media/2.png", &photo, 8, None), ("word/document.xml", xml, 8, None)]);
        assert_eq!(text(&pictures).unwrap(), "Hi\n\n");
        let long = make_zip(&[("word/document.xml", &vec![b' '; 50_000_001], 8, None)]);
        assert_eq!(text(&long), Err(ReadError::bad("That Word file expands to too much data. Try a smaller document.")));
    }

    #[test]
    fn entities_and_unicode() {
        let d = docx("<w:p><w:r><w:t>caf\u{e9} &amp; \u{5149}\u{5408}\u{6210} &lt;3</w:t></w:r></w:p>");
        assert_eq!(text(&d).unwrap(), "caf\u{e9} & \u{5149}\u{5408}\u{6210} <3\n\n");
    }

    #[test]
    fn text_box_once() {
        // Word stores a text box twice: the drawing (mc:Choice) and an older copy (mc:Fallback). mammoth reads one.
        let boxed = "<w:txbxContent><w:p><w:r><w:t>Boxed</w:t></w:r></w:p></w:txbxContent>";
        let d = docx(&format!(r#"<w:p><w:r><w:t>Before</w:t></w:r><w:r><mc:AlternateContent><mc:Choice Requires="wps"><w:drawing><wps:txbx>{boxed}</wps:txbx></w:drawing></mc:Choice><mc:Fallback><w:pict><v:textbox>{boxed}</v:textbox></w:pict></mc:Fallback></mc:AlternateContent></w:r></w:p><w:p><w:r><w:t>After</w:t></w:r></w:p>"#));
        let t = text(&d).unwrap();
        assert_eq!(t.matches("Boxed").count(), 1, "{t:?}");
        assert!(t.starts_with("Before") && t.contains("After"), "{t:?}");
    }

    #[test]
    fn not_word() {
        assert_eq!(text(b"not a zip"), Err(ReadError::bad("That Word file could not be read.")));
        let no_doc = make_zip(&[("other.xml", b"<x/>", 0, None)]);
        assert_eq!(text(&no_doc), Err(ReadError::bad("That Word file could not be read.")));
        let bad_xml = make_zip(&[("word/document.xml", b"<w:document><w:body><w:p>", 0, None)]);
        assert_eq!(text(&bad_xml), Err(ReadError::bad("That Word file could not be read.")));
    }
}
