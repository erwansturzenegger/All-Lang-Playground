ARG VERSION=15
FROM gcc:${VERSION} AS gcc

FROM debian:trixie-slim
ARG VERSION
LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.title="alllang-cpp" \
      org.opencontainers.image.licenses="GPL-3.0-or-later WITH GCC-exception-3.1 AND BSD-3-Clause AND Apache-2.0 WITH LLVM-exception"
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps binutils libc6-dev make cmake gdb clang-format libgmp10 libmpfr6 libmpc3 libisl23 libzstd1 \
    && rm -rf /var/lib/apt/lists/*
# the official gcc image installs the compiler in /usr/local: copy only that (the Debian toolchain stays the linker/libc provider)
COPY --from=gcc /usr/local/ /usr/local/
RUN ldconfig /usr/local/lib64 /usr/local/lib
WORKDIR /workspace
