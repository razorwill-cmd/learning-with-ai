//! Reading untrusted files for Learning with AI: PDF text, Word text and SCORM zip contents.
pub mod pdf;

/// Why a file couldn't be read, with the exact words the learner sees: 400 (bad) or 413 (too big).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ReadError {
    Bad(&'static str),
    TooBig(&'static str),
}

impl ReadError {
    pub fn status(&self) -> u16 {
        match self {
            ReadError::Bad(_) => 400,
            ReadError::TooBig(_) => 413,
        }
    }
    pub fn message(&self) -> &'static str {
        match self {
            ReadError::Bad(m) | ReadError::TooBig(m) => m,
        }
    }
}
