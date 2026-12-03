FROM rust:1-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps  \
    && rm -rf /var/lib/apt/lists/*
# binaires (cargo, rustc) restent dans l'image (/usr/local/cargo/bin) ; registry/git/install dans /cache/cargo
ENV CARGO_HOME=/cache/cargo \
    CARGO_TARGET_DIR=/cache/cargo-target \
    CARGO_INCREMENTAL=0 \
    PATH=/usr/local/cargo/bin:/cache/cargo/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
WORKDIR /workspace
