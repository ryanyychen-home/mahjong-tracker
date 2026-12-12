FROM node:24-alpine
ARG REVISION=local
LABEL org.opencontainers.image.source="https://github.com/ryanyychen-home/mahjong-tracker" \
      org.opencontainers.image.revision="${REVISION}" \
      org.opencontainers.image.title="Mahjong Tracker"
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/mahjong.sqlite
WORKDIR /app
COPY --chown=node:node package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --chown=node:node src ./src
COPY --chown=node:node migrations ./migrations
COPY --chown=node:node public ./public
RUN mkdir /data /backups && chown node:node /data /backups
USER node
EXPOSE 3000
CMD ["node", "src/server.js"]
