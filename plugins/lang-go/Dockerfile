ARG VERSION=1.27
FROM golang:${VERSION}-trixie
LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.title="alllang-go" \
      org.opencontainers.image.licenses="BSD-3-Clause"
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV GOPATH=/cache/go \
    GOMODCACHE=/cache/go/pkg/mod \
    GOCACHE=/cache/go/build \
    GOFLAGS=-buildvcs=false \
    PATH=/cache/go/bin:/usr/local/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
WORKDIR /workspace
