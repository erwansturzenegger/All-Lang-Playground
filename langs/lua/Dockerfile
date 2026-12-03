FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps lua5.4 \
    && rm -rf /var/lib/apt/lists/*
RUN ln -s /usr/bin/lua5.4 /usr/local/bin/lua
WORKDIR /workspace
