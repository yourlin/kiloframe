# Kiloframe API for AWS Lambda (cloud mode): the Fastify server behind the AWS Lambda Web Adapter, linux/arm64.
# Build from the repository root (the root .dockerignore applies):
#
#   docker build --platform linux/arm64 -f server/lambda/Dockerfile -t kiloframe-api .
#
# Target `tasks` is the image of the task Lambdas (Step Functions step + SageMaker notifications): the same code and
# dependencies, without the adapter (it would take the invocations), started through a small Runtime API loop
# (server/src/lambda/tasks.ts; KILOFRAME_HANDLER picks the handler):
#
#   docker build --platform linux/arm64 -f server/lambda/Dockerfile --target tasks -t kiloframe-tasks .
#
# Only server/ and shared/ with production dependencies. No web app (CloudFront serves it from S3), no ffmpeg and no
# Python (media processing and one-click deploys run elsewhere in the cloud), no sagemaker/ scripts.
# Lambda's file system is read-only except /tmp, and the function runs as a non-root user.

FROM --platform=linux/arm64 node:26-bookworm-slim AS build
WORKDIR /app
# Node 25+ no longer bundles corepack
RUN npm install -g pnpm@10.30.3
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
RUN pnpm install --frozen-lockfile --prod --filter server...
COPY shared/ shared/
COPY server/ server/
RUN rm -rf server/test server/lambda

FROM --platform=linux/arm64 node:26-bookworm-slim AS tasks
WORKDIR /app
COPY --from=build /app /app
ENV NODE_ENV=production \
    KILOFRAME_MODE=cloud \
    KILOFRAME_DATA_DIR=/tmp/kiloframe \
    HOME=/tmp
WORKDIR /app/server
CMD ["node", "--import", "tsx", "src/lambda/tasks.ts"]

# The API (the default target: last in the file)
FROM --platform=linux/arm64 node:26-bookworm-slim AS api
# The adapter runs as a Lambda extension: it starts the app, waits for the readiness check, then turns each ALB event
# into an HTTP request to 127.0.0.1:$AWS_LWA_PORT. Pinned; bump deliberately.
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter
WORKDIR /app
COPY --from=build /app /app
ENV NODE_ENV=production \
    KILOFRAME_MODE=cloud \
    KILOFRAME_DATA_DIR=/tmp/kiloframe \
    HOME=/tmp \
    AWS_LWA_PORT=8080 \
    AWS_LWA_READINESS_CHECK_PATH=/api/health
WORKDIR /app/server
CMD ["node", "--import", "tsx", "src/index.ts"]
