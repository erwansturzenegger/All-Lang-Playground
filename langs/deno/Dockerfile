FROM denoland/deno:debian
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps  \
    && rm -rf /var/lib/apt/lists/*
ENV DENO_DIR=/cache/deno DENO_NO_UPDATE_CHECK=1
WORKDIR /workspace
ENTRYPOINT []
