# Explainer videos for Learning with AI (optional: compose profile "explainer").
# The AI writes a scene description, never code: this Rust service checks it, draws each
# frame and pipes them to ffmpeg. Runs offline as a non-root user on an internal network.
FROM rust:1-trixie AS build
RUN apt-get update && apt-get install -y --no-install-recommends fonts-dejavu-core && rm -rf /var/lib/apt/lists/*
WORKDIR /src
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN cargo test --release --locked --lib && cargo build --release --locked
# The licences of the libraries that end up in the program.
RUN cd /usr/local/cargo/registry/src/*/ && for f in */LICEN[CS]E* */COPYING* */NOTICE*; do \
      [ ! -f "$f" ] || install -Dm644 "$f" "/licenses/$f"; done

FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /src/target/release/lwa-explainer /usr/local/bin/lwa-explainer
COPY --from=build /licenses /usr/share/licenses/lwa-explainer/crates
COPY NOTICE.txt /usr/share/licenses/lwa-explainer/
RUN useradd --system --uid 10003 --no-create-home explainer && mkdir /cache && chown explainer /cache
USER explainer
RUN EXPLAINER_CACHE=/tmp/smoke lwa-explainer --smoke
EXPOSE 8882
CMD ["lwa-explainer"]
