# syntax=docker/dockerfile:1.7

FROM oven/bun:1.3.14 AS dependencies

WORKDIR /src/web

COPY web/package.json web/bun.lock ./
RUN bun install --frozen-lockfile

FROM golang:1.26.12-alpine3.24 AS site-types

WORKDIR /src/api

COPY api/go.mod api/go.sum ./
RUN go mod download
COPY api/ ./
RUN mkdir -p ../web/src/lib/api \
    && go run github.com/gzuidhof/tygo@v0.2.21 generate --config tygo.yaml

FROM node:24-bookworm-slim AS build

WORKDIR /src/web

COPY --from=dependencies /src/web/node_modules ./node_modules
COPY web/ ./
COPY --from=site-types /src/web/src/lib/api/shapes.ts ./src/lib/api/shapes.ts
COPY --from=site-types /src/web/src/lib/api/shapes/ ./src/lib/api/shapes/

ARG ILLARIN_VERSION=development
ENV API_URL=http://api:8080 \
    ILLARIN_VERSION=${ILLARIN_VERSION} \
    NEXT_TELEMETRY_DISABLED=1

RUN node node_modules/next/dist/bin/next build

FROM node:24-bookworm-slim

WORKDIR /app

ENV HOSTNAME=0.0.0.0 \
    PORT=3000 \
    NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1

COPY --from=build --chown=node:node /src/web/public ./public
COPY --from=build --chown=node:node /src/web/.next/standalone ./
COPY --from=build --chown=node:node /src/web/.next/static ./.next/static

USER node

EXPOSE 3000

CMD ["node", "server.js"]
