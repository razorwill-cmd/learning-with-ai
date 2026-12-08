# The file reader: PDF and Word text and SCORM packages, read in Rust (PDFium for PDFs), each file in its own
# short-lived, limited process. Always on; reachable only from the backend, on its own network, with no outside access.
FROM rust:1-trixie AS build
ARG TARGETARCH
WORKDIR /src
COPY fetch-pdfium.sh ./
RUN case "${TARGETARCH:-amd64}" in amd64) a=x64 ;; arm64) a=arm64 ;; *) echo "no PDFium for $TARGETARCH" >&2; exit 1 ;; esac \
    && sh fetch-pdfium.sh "$a" /out
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY tests ./tests
# The unit tests and the real-PDF checks (the quality corpus isn't in the image: those skip).
RUN PDFIUM_DIR=/out cargo test --release --locked && cargo build --release --locked && cp target/release/reader /out/

FROM debian:trixie-slim
COPY --from=build /out/ /opt/reader/
# PDFium is found beside the program. The smoke check reads a small PDF, Word file and SCORM package.
RUN /opt/reader/reader --smoke && useradd --system --uid 10003 --no-create-home reader
USER reader
EXPOSE 8882
CMD ["/opt/reader/reader"]
