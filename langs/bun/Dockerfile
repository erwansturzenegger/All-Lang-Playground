FROM oven/bun:1-debian
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps  \
    && rm -rf /var/lib/apt/lists/*
ENV BUN_INSTALL_CACHE_DIR=/cache/bun
WORKDIR /workspace
ENTRYPOINT []
