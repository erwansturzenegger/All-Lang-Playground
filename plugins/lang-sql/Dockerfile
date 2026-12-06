ARG VERSION=latest
FROM debian:trixie-slim
ARG VERSION
LABEL org.opencontainers.image.title="allLang SQL" \
      org.opencontainers.image.description="SQLite 3 and DuckDB command-line shells" \
      org.opencontainers.image.licenses="blessing AND MIT" \
      org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.version="${VERSION}"

RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps sqlite3 \
    && arch="$(dpkg --print-architecture)" \
    && if [ "$VERSION" = latest ]; then url="https://github.com/duckdb/duckdb/releases/latest/download"; \
       else url="https://github.com/duckdb/duckdb/releases/download/v${VERSION}"; fi \
    && curl -fsSL "$url/duckdb-cli-linux-${arch}.tar.gz" | tar -xz -C /usr/local/bin duckdb \
    && rm -rf /var/lib/apt/lists/*
COPY sqlrun /usr/local/bin/sqlrun
WORKDIR /workspace
