FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps build-essential cmake gdb clang-format \
    && rm -rf /var/lib/apt/lists/*
ENV CCACHE_DIR=/cache/ccache
WORKDIR /workspace
