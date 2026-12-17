//! Reading untrusted files for Learning with AI: PDF text, Word text and SCORM zip contents.
pub mod child;
pub mod docx;
pub mod frame;
pub mod paths;
pub mod http;
pub mod ocr;
pub mod pdf;
pub mod queue;
pub mod zipread;

use std::borrow::Cow;

/// Why a file couldn't be read, with the exact words the learner sees: 400 (bad) or 413 (too big).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ReadError {
    Bad(Cow<'static, str>),
    TooBig(Cow<'static, str>),
}

impl ReadError {
    pub fn status(&self) -> u16 {
        match self {
            ReadError::Bad(_) => 400,
            ReadError::TooBig(_) => 413,
        }
    }
    pub fn message(&self) -> &str {
        match self {
            ReadError::Bad(m) | ReadError::TooBig(m) => m,
        }
    }
    pub const fn bad(m: &'static str) -> ReadError {
        ReadError::Bad(Cow::Borrowed(m))
    }
    pub const fn too_big(m: &'static str) -> ReadError {
        ReadError::TooBig(Cow::Borrowed(m))
    }
}
