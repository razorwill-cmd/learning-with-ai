//! PDF text with PDFium (Chrome's PDF engine), one string per page, in PDFium's reading order.
use crate::ReadError;
use pdfium_render::prelude::*;
use std::path::PathBuf;
use std::sync::OnceLock;

pub const MAX_PAGES: i32 = 5000;
const MAX_TEXT_BYTES: usize = 50 * 1024 * 1024;
const UNREADABLE: ReadError = ReadError::bad("That PDF could not be read. It may be protected or damaged.");
const TOO_MANY: ReadError = ReadError::bad("That PDF has too many pages (limit is 5000).");
const TOO_MUCH_TEXT: ReadError = ReadError::too_big("That PDF contains too much text to read.");
/// Every character on the page. pdfium-render's `all()` uses the page's size from (0, 0), but character positions
/// are in the page's own unrotated space, so text on offset, cropped or rotated pages would fall outside it.
const EVERYWHERE: PdfRect = PdfRect::new_from_values(-1.0e6, -1.0e6, 1.0e6, 1.0e6);

/// Where libpdfium.so is: $PDFIUM_DIR, else beside this program.
fn library_dir() -> PathBuf {
    std::env::var_os("PDFIUM_DIR").map(PathBuf::from).unwrap_or_else(|| {
        std::env::current_exe().ok().and_then(|p| p.parent().map(PathBuf::from)).unwrap_or_else(|| PathBuf::from("."))
    })
}

/// PDFium, loaded once per process (it can only be bound once).
pub fn pdfium() -> Result<&'static Pdfium, String> {
    static PDFIUM: OnceLock<Result<Pdfium, String>> = OnceLock::new();
    PDFIUM
        .get_or_init(|| {
            let path = Pdfium::pdfium_platform_library_name_at_path(&library_dir());
            Pdfium::bind_to_library(&path).map(Pdfium::new).map_err(|e| format!("PDFium could not be loaded from {}: {e}", path.display()))
        })
        .as_ref()
        .map_err(Clone::clone)
}

/// The PDF, if it can be read. Refuses more than 5000 pages before reading any.
pub fn open(bytes: &[u8]) -> Result<PdfDocument<'_>, ReadError> {
    let pdfium = pdfium().map_err(|e| {
        eprintln!("[reader] {e}");
        UNREADABLE
    })?;
    let doc = pdfium.load_pdf_from_byte_slice(bytes, None).map_err(|_| UNREADABLE)?;
    if doc.pages().len() > MAX_PAGES {
        return Err(TOO_MANY);
    }
    Ok(doc)
}

/// Each page's text (empty for a page without any), and the numbers, from 1, of the pages that are scans.
pub fn pages(bytes: &[u8]) -> Result<(Vec<String>, Vec<usize>), ReadError> {
    let doc = open(bytes)?;
    let (mut texts, mut scans, mut total_bytes) = (Vec::new(), Vec::new(), 0usize);
    for (i, page) in doc.pages().iter().enumerate() {
        let text = page.text().map(|t| t.inside_rect(EVERYWHERE)).map_err(|_| UNREADABLE)?;
        total_bytes = total_bytes.saturating_add(text.len());
        if total_bytes > MAX_TEXT_BYTES {
            return Err(TOO_MUCH_TEXT);
        }
        if crate::ocr::is_scan(&page, &text) {
            scans.push(i + 1);
        }
        texts.push(text);
    }
    Ok((texts, scans))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A one-page PDF saying "Hello World" at (72, y), with extra page keys (boxes, rotation).
    fn one_page(page_keys: &str, y: i32) -> Vec<u8> {
        let content = format!("BT /F1 24 Tf 72 {y} Td (Hello World) Tj ET");
        let objs = [
            "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
            "<< /Type /Pages /Count 1 /Kids [3 0 R] >>".to_string(),
            format!("<< /Type /Page /Parent 2 0 R {page_keys} /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>"),
            format!("<< /Length {} >>\nstream\n{content}\nendstream", content.len()),
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".to_string(),
        ];
        let mut out = b"%PDF-1.4\n".to_vec();
        let mut offsets = Vec::new();
        for (i, o) in objs.iter().enumerate() {
            offsets.push(out.len());
            out.extend_from_slice(format!("{} 0 obj\n{o}\nendobj\n", i + 1).as_bytes());
        }
        let xref = out.len();
        out.extend_from_slice(format!("xref\n0 {}\n0000000000 65535 f \n", objs.len() + 1).as_bytes());
        for off in offsets {
            out.extend_from_slice(format!("{off:010} 00000 n \n").as_bytes());
        }
        out.extend_from_slice(format!("trailer\n<< /Size {} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n", objs.len() + 1).as_bytes());
        out
    }

    #[test]
    fn text_on_offset_rotated_and_cropped_pages() {
        if std::env::var_os("PDFIUM_DIR").is_none() {
            return eprintln!("skipped: set PDFIUM_DIR");
        }
        let cases = [
            ("plain", one_page("/MediaBox [0 0 612 792]", 700)),
            ("offset media box", one_page("/MediaBox [0 792 612 1584]", 1500)),
            ("rotated", one_page("/MediaBox [0 0 612 792] /Rotate 90", 700)),
            ("cropped", one_page("/MediaBox [0 0 612 792] /CropBox [50 400 562 792]", 700)),
        ];
        for (name, pdf) in cases {
            let (got, _) = pages(&pdf).unwrap();
            assert_eq!(got.len(), 1, "{name}");
            assert_eq!(got[0].split_whitespace().collect::<String>(), "HelloWorld", "{name}: {:?}", got[0]);
        }
    }
}
