ARG VERSION=1.12
FROM julia:${VERSION}
ARG VERSION
LABEL org.opencontainers.image.title="allLang Julia" \
      org.opencontainers.image.description="Julia" \
      org.opencontainers.image.licenses="MIT" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV JULIA_DEPOT_PATH=/cache/julia
# keep julia on PATH in login shells (bash -l resets PATH from /etc/profile)
RUN echo 'export PATH="$PATH:/usr/local/julia/bin"' > /etc/profile.d/julia.sh
WORKDIR /workspace
