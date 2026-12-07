FROM rust:1-slim-trixie
ARG VERSION=stable
LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.title="alllang-rust" \
      org.opencontainers.image.licenses="MIT OR Apache-2.0"
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
# the base image ships the stable channel; other channels replace it through rustup
RUN if [ "$VERSION" != stable ]; then \
      rustup toolchain install "$VERSION" --profile minimal && rustup default "$VERSION" && rustup toolchain uninstall stable; \
    fi \
    && rustup component add rustfmt
# binaries (cargo, rustc) stay in the image (/usr/local/cargo/bin); registry/git/install go to /cache/cargo
ENV CARGO_HOME=/cache/cargo \
    CARGO_TARGET_DIR=/cache/cargo-target \
    CARGO_INCREMENTAL=0 \
    PATH=/usr/local/cargo/bin:/cache/cargo/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
WORKDIR /workspace
