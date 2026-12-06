# upstream publishes a single floating tag per OS for the current major (2.x)
ARG VERSION=2
FROM denoland/deno:debian
ARG VERSION
LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.title="alllang-deno" \
      org.opencontainers.image.licenses="MIT"
LABEL alllang.line="${VERSION}"
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV DENO_DIR=/cache/deno DENO_NO_UPDATE_CHECK=1
WORKDIR /workspace
ENTRYPOINT []
