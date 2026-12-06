ARG VERSION=11
ARG TAG=stable
FROM swipl:${TAG}
ARG VERSION
LABEL org.opencontainers.image.title="allLang Prolog" \
      org.opencontainers.image.description="SWI-Prolog" \
      org.opencontainers.image.licenses="BSD-2-Clause" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV XDG_DATA_HOME=/cache/swipl
COPY plrun /usr/local/bin/plrun
WORKDIR /workspace
