FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npx tsc

# yt-dlp (public domain), for the captions of YouTube videos. Its small version, which runs on the system's Python.
FROM --platform=$BUILDPLATFORM node:22-bookworm-slim AS ytdlp
COPY fetch-ytdlp.mjs ./
RUN node fetch-ytdlp.mjs /yt-dlp

FROM node:22-bookworm-slim
ARG APP_COMMIT=unknown
WORKDIR /app
ENV NODE_ENV=production
ENV APP_COMMIT=$APP_COMMIT
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
RUN npm prune --omit=dev --no-audit --no-fund
COPY --from=build /app/dist ./dist
RUN apt-get update && apt-get install -y --no-install-recommends python3 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY --from=ytdlp --chmod=755 /yt-dlp /usr/local/bin/yt-dlp
RUN yt-dlp --version
USER node
EXPOSE 4000
CMD ["node", "dist/server.js"]
