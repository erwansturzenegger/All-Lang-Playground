FROM golang:1.23-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps  \
    && rm -rf /var/lib/apt/lists/*
ENV GOPATH=/cache/go \
    GOMODCACHE=/cache/go/pkg/mod \
    GOCACHE=/cache/go/build \
    GOFLAGS=-buildvcs=false \
    PATH=/cache/go/bin:/usr/local/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
WORKDIR /workspace
