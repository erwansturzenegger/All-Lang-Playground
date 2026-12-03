FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps  \
    && rm -rf /var/lib/apt/lists/*
ENV npm_config_cache=/cache/npm \
    npm_config_update_notifier=false \
    PNPM_HOME=/cache/pnpm \
    npm_config_store_dir=/cache/pnpm/store \
    PATH=/cache/pnpm:$PATH
RUN npm install -g --no-fund --no-audit pnpm tsx typescript && npm cache clean --force
WORKDIR /workspace
