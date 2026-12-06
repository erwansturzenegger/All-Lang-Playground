FROM debian:trixie-slim
ARG VERSION=5.4
LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.title="alllang-lua" \
      org.opencontainers.image.licenses="MIT"
# VERSION: 5.4 | 5.1 | luajit (Debian packages; `lua` is always on the PATH)
RUN set -eux; apt-get update; \
    case "$VERSION" in luajit) pkg=luajit; bin=luajit;; *) pkg="lua$VERSION"; bin="lua$VERSION";; esac; \
    apt-get install -y --no-install-recommends bash git curl ca-certificates procps "$pkg"; \
    ln -s "$(command -v "$bin")" /usr/local/bin/lua; \
    rm -rf /var/lib/apt/lists/*
WORKDIR /workspace
