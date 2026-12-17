# The file reader: PDF and Word text, scanned pages and SCORM packages, read in Rust (PDFium for PDFs, Tesseract for
# scans), each file in its own short-lived, limited process. Always on; reachable only from the backend, on its own network, with no outside access.
# Built on the build machine's own platform and cross-compiled for arm64, so no step runs under emulation.
FROM --platform=$BUILDPLATFORM debian:trixie-slim AS tesseract
ARG TARGETARCH
COPY collect-tesseract.sh ./
RUN sh collect-tesseract.sh "${TARGETARCH:-amd64}" /out

FROM --platform=$BUILDPLATFORM rust:1-trixie AS build
ARG TARGETARCH
ARG BUILDARCH
WORKDIR /src
RUN if [ "$TARGETARCH" = arm64 ] && [ "$BUILDARCH" != arm64 ]; then \
      apt-get update && apt-get install -y --no-install-recommends gcc-aarch64-linux-gnu libc6-dev-arm64-cross \
      && rm -rf /var/lib/apt/lists/* && rustup target add aarch64-unknown-linux-gnu; fi
COPY fetch-pdfium.sh ./
RUN case "${TARGETARCH:-amd64}" in amd64) a=x64 ;; arm64) a=arm64 ;; *) echo "no PDFium for $TARGETARCH" >&2; exit 1 ;; esac \
    && sh fetch-pdfium.sh "$a" /out
COPY --from=tesseract /out /out/tesseract
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY tests ./tests
# Built for this machine: the unit tests and real-PDF checks (the quality corpus isn't in the image: those skip),
# and the smoke check (a small PDF, Word file, SCORM package and scanned page read through child processes).
# Cross-built for arm64: compiled only.
RUN if [ "$TARGETARCH" = "$BUILDARCH" ]; then \
      PDFIUM_DIR=/out cargo test --release --locked && cargo build --release --locked \
      && cp target/release/reader /out/ && /out/reader --smoke; \
    else \
      CARGO_TARGET_AARCH64_UNKNOWN_LINUX_GNU_LINKER=aarch64-linux-gnu-gcc cargo build --release --locked --target aarch64-unknown-linux-gnu \
      && cp target/aarch64-unknown-linux-gnu/release/reader /out/; fi

FROM debian:trixie-slim
COPY --from=build /out/ /opt/reader/
# PDFium is found beside the program. A plain user id (no account needed), so this stage runs nothing.
USER 10003:10003
EXPOSE 8882
CMD ["/opt/reader/reader"]
