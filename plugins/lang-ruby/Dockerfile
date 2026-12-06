ARG VERSION=4.0
FROM ruby:${VERSION}-slim-trixie
LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.title="alllang-ruby" \
      org.opencontainers.image.licenses="Ruby OR BSD-2-Clause AND MIT"
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps gcc make libc6-dev \
    && rm -rf /var/lib/apt/lists/*
ENV GEM_HOME=/cache/gem GEM_SPEC_CACHE=/cache/gem/specs BUNDLE_PATH=/cache/gem BUNDLE_APP_CONFIG=/cache/gem/bundle \
    PATH=/cache/gem/bin:/usr/local/bundle/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
WORKDIR /workspace
