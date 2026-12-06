ARG VERSION=14
ARG SUITE=trixie
FROM debian:${SUITE}-slim
ARG VERSION
LABEL org.opencontainers.image.title="allLang Ada" \
      org.opencontainers.image.description="GNAT and gprbuild" \
      org.opencontainers.image.licenses="GPL-3.0-or-later WITH GCC-exception-3.1" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps gnat gprbuild make \
    && rm -rf /var/lib/apt/lists/*
COPY adarun /usr/local/bin/adarun
WORKDIR /workspace
