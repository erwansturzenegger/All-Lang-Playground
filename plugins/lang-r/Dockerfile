ARG VERSION=4.5
FROM rocker/r-ver:${VERSION}
ARG VERSION
LABEL org.opencontainers.image.title="allLang R" \
      org.opencontainers.image.description="R with Rscript, renv and pak" \
      org.opencontainers.image.licenses="GPL-2.0-or-later" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV R_LIBS_USER=/cache/R/library \
    RENV_PATHS_CACHE=/cache/R/renv \
    R_PKG_CACHE_DIR=/cache/R/pak
RUN Rscript -e 'install.packages(c("renv", "pak"), repos = "https://p3m.dev/cran/__linux__/jammy/latest")' \
    && rm -rf /tmp/Rtmp* /tmp/downloaded_packages
WORKDIR /workspace
