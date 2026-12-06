# syntax=docker/dockerfile:1.7
# "alllang-core" image: UI + Go API + docker CLI (drives the language sidecars)

# --- 1. Frontend (TS + esbuild) -> /src/server/web
FROM node:26-bookworm-slim AS web
WORKDIR /src/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend/ ./
COPY server/licenses /src/server/licenses
# the build writes to ../server/web
RUN mkdir -p /src/server && npm run build

# --- 2. Static Go backend with embedded web UI
FROM golang:1.27-bookworm AS gobuild
ARG VERSION=dev
# base64 ed25519 public key of the official registry, set by the release (empty = unsigned index accepted)
ARG REGISTRY_PUBKEY=
WORKDIR /src/server
COPY server/go.mod server/go.sum* ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY server/ ./
COPY --from=web /src/server/web ./web
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    CGO_ENABLED=0 go build -trimpath -ldflags "-s -w -X main.version=${VERSION} -X main.registryPubKey=${REGISTRY_PUBKEY}" -o /out/alllang .

# --- 3. Docker CLI + buildx
FROM docker:29-cli AS dockercli

# --- 4. Final image
FROM debian:trixie-slim
RUN apt-get update && apt-get install -y --no-install-recommends \
      bash git curl ca-certificates procps less nano ripgrep tini \
    && rm -rf /var/lib/apt/lists/*
COPY --from=dockercli /usr/local/bin/docker /usr/local/bin/docker
COPY --from=dockercli /usr/local/libexec/docker/cli-plugins/docker-buildx /usr/local/libexec/docker/cli-plugins/docker-buildx
COPY --from=gobuild /out/alllang /app/alllang
COPY plugins/ /app/plugins/
ENV PG_ADDR=:7000 PG_WORKSPACE=/workspace PG_CORE_CONTAINER=pg-core \
    PG_PLUGINS_DIR=/app/plugins PG_STATE_DIR=/cache/.alllang \
    BUILDX_BUILDER=default DOCKER_BUILDKIT=1
WORKDIR /workspace
EXPOSE 7000
# root: required to read /proc/<pid>/environ of the sidecars (--pid container:)
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -fsS -o /dev/null http://127.0.0.1:7000/_/login || exit 1
ENTRYPOINT ["/usr/bin/tini", "--", "/app/alllang"]
