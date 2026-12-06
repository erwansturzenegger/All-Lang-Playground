ARG VERSION=9
ARG SUITE=trixie
FROM debian:${SUITE}-slim
ARG VERSION
LABEL org.opencontainers.image.title="allLang Octave" \
      org.opencontainers.image.description="GNU Octave (MATLAB-compatible)" \
      org.opencontainers.image.licenses="GPL-3.0-or-later" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps octave \
    && rm -rf /var/lib/apt/lists/*
ENV OCTAVE_HISTFILE=/dev/null
WORKDIR /workspace
