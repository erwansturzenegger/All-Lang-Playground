ARG VERSION=14
ARG SUITE=trixie
FROM debian:${SUITE}-slim
ARG VERSION
LABEL org.opencontainers.image.title="allLang Objective-C" \
      org.opencontainers.image.description="GCC Objective-C and GNUstep Base" \
      org.opencontainers.image.licenses="GPL-3.0-or-later AND LGPL-2.1-or-later" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps gobjc gobjc++ gnustep-make libgnustep-base-dev make \
    && rm -rf /var/lib/apt/lists/*
COPY objcrun /usr/local/bin/objcrun
WORKDIR /workspace
