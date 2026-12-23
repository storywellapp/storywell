# Storywell in a container, for a server or a computer of your own.
# docs/self-hosting.md explains how to run it. Everything it keeps is in /data.

FROM --platform=$BUILDPLATFORM node:26-bookworm-slim AS build
WORKDIR /storywell
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run build:server

FROM node:26-alpine
LABEL org.opencontainers.image.title="Storywell" \
      org.opencontainers.image.description="An online archive that a community, a museum or one person can run for themselves" \
      org.opencontainers.image.source="https://github.com/storywellapp/storywell" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8080 STORYWELL_DATA=/data
COPY --from=build /storywell/build/server /storywell
RUN mkdir /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/robots.txt').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--disable-warning=ExperimentalWarning", "/storywell/storywell-server.mjs"]
