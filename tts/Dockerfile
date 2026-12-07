# Kokoro-82M speech for "Listen" (optional: compose profile "tts"). A small Rust service: misaki's phoneme rules
# (with espeak-ng built in for unknown words) and ONNX Runtime linked in. The model and voices are fetched and
# checked while building; at runtime it runs offline as a non-root user, reachable only from the backend.
# For an NVIDIA graphics card, build with --build-arg DEVICE=cuda (a bigger image; see the README).
ARG DEVICE=cpu

FROM rust:1-trixie AS build
ARG DEVICE
RUN apt-get update && apt-get install -y --no-install-recommends cmake clang libclang-dev lame && rm -rf /var/lib/apt/lists/*
WORKDIR /src
ENV ORT_CUDA_VERSION=13
COPY Cargo.toml Cargo.lock ./
COPY src ./src
COPY tests ./tests
# The tests include the pronunciation checks against the Python service's phonemes.
RUN cargo test --release --locked \
    && if [ "$DEVICE" = cuda ]; then cargo build --release --locked --features cuda; else cargo build --release --locked; fi \
    && mkdir /out && cp target/release/lwa-tts /out/ && (cp target/release/*.so* /out/ 2>/dev/null || true) \
    && cp -r "$(find target/release/build -path '*espeak-rs-sys*/out/share/espeak-ng-data' -type d | head -1)" /out/

FROM debian:trixie-slim AS model
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
COPY fetch.sh /fetch.sh
RUN sh /fetch.sh /opt/kokoro

FROM debian:trixie-slim AS runtime-cpu
# ort ships its graphics-card build for CUDA 13 (driver 580 or newer; GTX 16xx/RTX 20xx and later).
FROM nvidia/cuda:13.0.2-cudnn-runtime-ubuntu24.04 AS runtime-cuda

FROM runtime-${DEVICE}
# Declared again so the choice is in this image's history: scripts/update.sh rebuilds with it.
ARG DEVICE
RUN apt-get update && apt-get install -y --no-install-recommends lame libstdc++6 && rm -rf /var/lib/apt/lists/*
COPY --from=build /out/ /opt/lwa-tts/
COPY --from=model /opt/kokoro /opt/kokoro
# Run by its full path: ONNX Runtime looks for its card helpers beside the program it was started as, and
# espeak-ng (misaki's fallback for unusual words) finds its espeak-ng-data folder there too.
# A sentence in an American and a British voice (with words only espeak-ng knows), to be sure it works (on the processor: no card while building).
RUN TTS_DEVICE=cpu /opt/lwa-tts/lwa-tts --smoke \
    && useradd --system --uid 10001 --no-create-home tts && mkdir /cache && chown tts /cache && chmod -R a+rX /opt/kokoro
USER tts
EXPOSE 8880
CMD ["/opt/lwa-tts/lwa-tts"]
