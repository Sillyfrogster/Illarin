# syntax=docker/dockerfile:1.7

FROM ghcr.io/sillytavern/sillytavern:1.20.1@sha256:80f7e48a34c6f7189cef14181ab1064ab790ab7b76c0d4d18da3077a24acda57 AS sillytavern

FROM ghcr.io/prolix-oc/lumiverse:1.3.0@sha256:f50b9e850dddc4fa67c90fc821a15f096f2f059d6f2ba2bc00a955318b988625

USER root

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        chromium fonts-liberation fonts-noto-core fonts-noto-cjk fonts-noto-color-emoji \
    && rm -rf /var/lib/apt/lists/*

COPY --from=sillytavern /home/node/app /sillytavern
RUN rm /sillytavern/config.yaml

WORKDIR /photos
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production
COPY . ./

RUN mkdir /run/photos && chown 10001:10001 /run/photos

USER 10001:10001
ENV HOME=/tmp NODE_ENV=production
HEALTHCHECK NONE
ENTRYPOINT []
CMD ["bun", "server.ts"]
