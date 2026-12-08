//! PDF text with PDFium (Chrome's PDF engine), one string per page, in PDFium's reading order.
use crate::ReadError;
use pdfium_render::prelude::*;
use std::path::PathBuf;
use std::sync::OnceLock;

pub const MAX_PAGES: i32 = 1000;
const UNREADABLE: ReadError = ReadError::bad("That PDF could not be read. It may be protected or damaged.");
const TOO_MANY: ReadError = ReadError::bad("That PDF has too many pages (limit is 1000).");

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

/// Each page's text (empty for a page without any, like a scan). Refuses more than 1000 pages before reading any.
pub fn pages(bytes: &[u8]) -> Result<Vec<String>, ReadError> {
    let pdfium = pdfium().map_err(|e| {
        eprintln!("[reader] {e}");
        UNREADABLE
    })?;
    let doc = pdfium.load_pdf_from_byte_slice(bytes, None).map_err(|_| UNREADABLE)?;
    let pages = doc.pages();
    if pages.len() > MAX_PAGES {
        return Err(TOO_MANY);
    }
    pages.iter().map(|page| page.text().map(|t| t.all()).map_err(|_| UNREADABLE)).collect()
}
