ARG VERSION=14
ARG SUITE=trixie
FROM debian:${SUITE}-slim
ARG VERSION
LABEL org.opencontainers.image.title="allLang Fortran" \
      org.opencontainers.image.description="GNU Fortran (gfortran)" \
      org.opencontainers.image.licenses="GPL-3.0-or-later WITH GCC-exception-3.1" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps gfortran make \
    && rm -rf /var/lib/apt/lists/*
COPY frun /usr/local/bin/frun
WORKDIR /workspace
