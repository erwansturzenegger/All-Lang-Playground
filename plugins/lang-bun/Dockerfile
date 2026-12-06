ARG VERSION=1
FROM oven/bun:${VERSION}-debian
LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.title="alllang-bun" \
      org.opencontainers.image.licenses="MIT AND LGPL-2.0-only"
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV BUN_INSTALL_CACHE_DIR=/cache/bun
WORKDIR /workspace
ENTRYPOINT []
