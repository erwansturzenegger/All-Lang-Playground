ARG VERSION=6.2
FROM swift:${VERSION}
ARG VERSION
LABEL org.opencontainers.image.title="allLang Swift" \
      org.opencontainers.image.description="Swift toolchain" \
      org.opencontainers.image.licenses="Apache-2.0 WITH LLVM-exception" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV CLANG_MODULE_CACHE_PATH=/cache/swift/clang
WORKDIR /workspace
