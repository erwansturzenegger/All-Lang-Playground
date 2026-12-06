ARG VERSION=latest
FROM debian:trixie-slim
ARG VERSION
LABEL org.opencontainers.image.title="allLang Assembly" \
      org.opencontainers.image.description="GNU as, NASM and ld" \
      org.opencontainers.image.licenses="GPL-3.0-or-later AND BSD-2-Clause" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps binutils gcc libc6-dev make nasm gdb \
    && rm -rf /var/lib/apt/lists/*
COPY asmrun /usr/local/bin/asmrun
WORKDIR /workspace
