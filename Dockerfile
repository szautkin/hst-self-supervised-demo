FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
# Baked v2 catalog + sample images (read-only production)
COPY data_source_v2/hst_cluster.sqlite /app/data_source_v2/hst_cluster.sqlite
COPY data_source_v2/cluster_samples /app/data_source_v2/cluster_samples
ENV NODE_ENV=production
ENV PORT=8080
ENV HST_CLUSTER_DB=/app/data_source_v2/hst_cluster.sqlite
ENV HST_CLUSTER_SAMPLES_DIR=/app/data_source_v2/cluster_samples
ENV SAMPLE_IMAGE_BASE_URL=/api/cluster-samples
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "dist/server.js"]
