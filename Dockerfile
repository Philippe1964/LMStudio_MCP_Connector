# [AI-GENERATED FILE]
# This file was generated with the assistance of AI
# (Google Antigravity / Gemini 3.8 Flash & LM Studio local).
#
# Hardened Multi-Stage Dockerfile for LM Studio MCP Connector

# --- Builder Stage ---
FROM node:22-alpine AS builder
RUN apk update && apk upgrade --no-cache && rm -rf /var/cache/apk/*
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci --no-audit --no-fund
COPY src ./src
RUN npm run build

# --- Runtime Stage ---
FROM node:22-alpine AS runtime
RUN apk update && apk upgrade --no-cache && rm -rf /var/cache/apk/* \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn*

RUN addgroup -S -g 10001 appgroup \
    && adduser -S -D -H -s /sbin/nologin -u 10001 -G appgroup appuser \
    && mkdir -p /app /data \
    && chown -R 10001:10001 /app /data \
    && chmod 755 /data

WORKDIR /app
COPY --from=builder --chown=10001:10001 /app/package.json ./package.json
COPY --from=builder --chown=10001:10001 /app/dist ./dist

ENV NODE_ENV=production \
    LMSTUDIO_DAEMON=true \
    LMSTUDIO_DAEMON_PORT=9123 \
    LMSTUDIO_PERSIST_FILE=/data/instances.json

USER 10001
EXPOSE 9123

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:9123/api/status').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/index.js", "--daemon"]
