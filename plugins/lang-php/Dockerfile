ARG VERSION=8.5
FROM php:${VERSION}-cli-trixie
LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.title="alllang-php" \
      org.opencontainers.image.licenses="PHP-3.01 AND MIT"
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps unzip \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
ENV COMPOSER_HOME=/cache/composer COMPOSER_CACHE_DIR=/cache/composer/cache COMPOSER_ALLOW_SUPERUSER=1
WORKDIR /workspace
