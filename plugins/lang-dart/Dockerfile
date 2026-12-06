ARG VERSION=3
FROM dart:${VERSION}
ARG VERSION
LABEL org.opencontainers.image.title="allLang Dart" \
      org.opencontainers.image.description="Dart SDK" \
      org.opencontainers.image.licenses="BSD-3-Clause" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV PUB_CACHE=/cache/pub
# keep the SDK on PATH in login shells (bash -l resets PATH from /etc/profile)
RUN echo 'export PATH="$PATH:/usr/lib/dart/bin:/cache/pub/bin"' > /etc/profile.d/dart.sh
WORKDIR /workspace
