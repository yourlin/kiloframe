# Kiloframe studio container (the web UI + API; model inference runs on Amazon SageMaker, not in this container).
#
#   docker compose up --build        # → http://localhost:8787 (published on 127.0.0.1 only, see compose.yaml)
#
# Inside the container the server binds 0.0.0.0 so the port mapping can reach it; the host side is published to
# 127.0.0.1 only. Do not publish it on all interfaces — use an SSH tunnel to reach it from another machine.
FROM node:26-bookworm-slim AS build
WORKDIR /app
RUN npm install -g pnpm@10.30.3
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY web/package.json web/
RUN pnpm install --frozen-lockfile
COPY shared/ shared/
COPY server/ server/
COPY web/ web/
RUN pnpm --filter web build

FROM node:26-bookworm-slim
# python3 + venv: one-click deployment scripts (boto3 is installed into data/pyenv on first deploy)
# ffmpeg: demo-mode placeholders, trimming, composing, frame grabs; git: ACP agents launched through npx
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-venv ffmpeg git ca-certificates \
    && apt-get clean && rm -rf /var/lib/apt/lists/* && npm install -g pnpm@10.30.3
WORKDIR /app
COPY --from=build /app /app
COPY sagemaker/ sagemaker/
COPY config/models.example.yaml config/
COPY scripts/ scripts/
# run as the unprivileged "node" user that ships with the image; data lives on a volume
RUN mkdir -p /app/data && chown -R node:node /app/data /app/config
USER node
ENV NODE_ENV=production \
    KILOFRAME_HOST=0.0.0.0 \
    KILOFRAME_PORT=8787 \
    KILOFRAME_DATA_DIR=/app/data
EXPOSE 8787
VOLUME ["/app/data"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:8787/api/auth/me').then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
CMD ["pnpm", "--filter", "server", "start"]
