FROM php:8.3-cli-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps unzip \
    && rm -rf /var/lib/apt/lists/*
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
ENV COMPOSER_HOME=/cache/composer COMPOSER_CACHE_DIR=/cache/composer/cache COMPOSER_ALLOW_SUPERUSER=1
WORKDIR /workspace
