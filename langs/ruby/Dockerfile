FROM ruby:3.3-slim-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps gcc make libc6-dev \
    && rm -rf /var/lib/apt/lists/*
ENV GEM_HOME=/cache/gem GEM_SPEC_CACHE=/cache/gem/specs BUNDLE_PATH=/cache/gem BUNDLE_APP_CONFIG=/cache/gem/bundle \
    PATH=/cache/gem/bin:/usr/local/bundle/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
WORKDIR /workspace
