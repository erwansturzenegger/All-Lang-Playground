ARG VERSION=3.2
FROM debian:trixie-slim
ARG VERSION
LABEL org.opencontainers.image.title="allLang COBOL" \
      org.opencontainers.image.description="GnuCOBOL" \
      org.opencontainers.image.licenses="GPL-3.0-or-later AND LGPL-3.0-or-later" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps gnucobol3 gcc libc6-dev \
    && rm -rf /var/lib/apt/lists/*
COPY cobrun /usr/local/bin/cobrun
WORKDIR /workspace
