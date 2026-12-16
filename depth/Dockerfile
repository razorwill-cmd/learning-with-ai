# Depth Anything V2 Small (ONNX, Apache-2.0) for Learning with AI's "View in 3D" depth explorer
# (optional: compose profile "depth"). A small Rust service; ONNX Runtime is linked in.
# The model is downloaded and checked while building; at runtime the container runs completely
# offline as a non-root user on an internal network, with no GPU needed.
FROM rust:1-trixie AS build
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN cargo test --release --locked --lib && cargo build --release --locked
# The licences of the libraries that end up in the program.
RUN cd /usr/local/cargo/registry/src/*/ && for f in */LICEN[CS]E* */COPYING* */NOTICE*; do \
      [ ! -f "$f" ] || install -Dm644 "$f" "/licenses/$f"; done

FROM debian:trixie-slim AS model
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl && rm -rf /var/lib/apt/lists/*
ARG MODEL_URL=https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx
ARG MODEL_SHA256=fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d
RUN curl -fsSL "$MODEL_URL" -o /model.onnx && echo "$MODEL_SHA256  /model.onnx" | sha256sum -c -

FROM debian:trixie-slim
COPY --from=build /src/target/release/lwa-depth /usr/local/bin/lwa-depth
COPY --from=build /licenses /usr/share/licenses/lwa-depth/crates
COPY NOTICE.txt /usr/share/licenses/lwa-depth/
COPY --from=model /model.onnx /opt/model/model.onnx
RUN DEPTH_CACHE=/tmp/smoke lwa-depth --smoke && rm -rf /tmp/smoke \
    && useradd --system --uid 10002 --no-create-home depth && mkdir /cache && chown depth /cache
USER depth
EXPOSE 8881
CMD ["lwa-depth"]
