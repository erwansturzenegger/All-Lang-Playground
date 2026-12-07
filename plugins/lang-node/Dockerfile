ARG VERSION=24
FROM node:${VERSION}-trixie-slim
LABEL org.opencontainers.image.source="https://github.com/erwansturzenegger/All-Lang-Playground" \
      org.opencontainers.image.title="alllang-node" \
      org.opencontainers.image.licenses="MIT AND Artistic-2.0 AND Apache-2.0"
RUN apt-get update && apt-get install -y --no-install-recommends bash git curl ca-certificates procps \
    && rm -rf /var/lib/apt/lists/*
ENV npm_config_cache=/cache/npm \
    npm_config_update_notifier=false \
    PNPM_HOME=/cache/pnpm \
    npm_config_store_dir=/cache/pnpm/store \
    PATH=/cache/pnpm:$PATH
RUN npm install -g --no-fund --no-audit pnpm tsx typescript prettier && npm cache clean --force
# vscode-js-debug in DAP server mode, the debugger behind Debug (F5)
ARG JS_DEBUG_VERSION=1.140.1
ARG JS_DEBUG_SHA256=c72fab31bcbfdce6ad1f42adfd28eff8d4681dd3b03b5e2e6f9e72e6f9927faf
RUN curl -fsSLo /tmp/js-debug.tgz "https://github.com/microsoft/vscode-js-debug/releases/download/v${JS_DEBUG_VERSION}/js-debug-dap-v${JS_DEBUG_VERSION}.tar.gz"     && echo "${JS_DEBUG_SHA256}  /tmp/js-debug.tgz" | sha256sum -c -     && tar xzf /tmp/js-debug.tgz -C /opt && rm /tmp/js-debug.tgz
COPY --chmod=755 alllang-node-debug /usr/local/bin/alllang-node-debug
WORKDIR /workspace
