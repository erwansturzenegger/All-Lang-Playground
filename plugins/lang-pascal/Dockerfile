ARG VERSION=3.2
FROM debian:trixie-slim
ARG VERSION
LABEL org.opencontainers.image.title="allLang Pascal" \
      org.opencontainers.image.description="Free Pascal compiler" \
      org.opencontainers.image.licenses="GPL-2.0-or-later AND LGPL-2.0-or-later WITH FPC-modified-LGPL-exception" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps fp-compiler fp-units-rtl fp-units-fcl \
    && rm -rf /var/lib/apt/lists/*
COPY pasrun /usr/local/bin/pasrun
WORKDIR /workspace
