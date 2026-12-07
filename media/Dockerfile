# Media Lambda image (cloud mode, linux/arm64): the studio's server code plus a static ffmpeg / ffprobe, for what the API
# image cannot do (it has no ffmpeg). One image, two functions (deploy/cdk/lib/compute.ts):
#   Ingest    handler server/lambda/media.ingest  S3 "Object Created" of a direct upload -> checked, made an asset
#   MediaOps  handler server/lambda/media.ops     synchronous ops the API calls: media info, thumbnail, poster, frame
# Code: server/src/media-lambda.ts.
#
# Build from the repository root (the root .dockerignore applies; nothing here pushes it anywhere):
#
#   docker build --platform linux/arm64 -f media/Dockerfile -t kiloframe-media .
#
# Lambda's file system is read-only except /tmp: the S3 store's cache and every scratch file go under /tmp/kiloframe.

FROM public.ecr.aws/lambda/nodejs:24 AS build
RUN microdnf install -y tar xz && microdnf clean all
# Static ffmpeg, the same pinned build as the render image (render/Dockerfile): a new upstream release fails the build
# until the checksum here is updated.
ARG FFMPEG_URL=https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-arm64-static.tar.xz
ARG FFMPEG_SHA256=f4149bb2b0784e30e99bdda85471c9b5930d3402014e934a5098b41d0f7201b1
RUN curl -fsSLo /tmp/ffmpeg.tar.xz "$FFMPEG_URL" \
    && echo "$FFMPEG_SHA256  /tmp/ffmpeg.tar.xz" | sha256sum -c - \
    && mkdir -p /opt/ffmpeg && tar -xJf /tmp/ffmpeg.tar.xz -C /opt/ffmpeg --strip-components=1 \
    && rm /tmp/ffmpeg.tar.xz
WORKDIR /var/task
# Node 25+ no longer bundles corepack
RUN npm install -g pnpm@10.30.3
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY shared/package.json shared/
COPY server/package.json server/
RUN pnpm install --frozen-lockfile --prod --filter server...
COPY shared/ shared/
COPY server/ server/
RUN rm -rf server/test

FROM public.ecr.aws/lambda/nodejs:24
COPY --from=build /opt/ffmpeg/ffmpeg /opt/ffmpeg/ffprobe /usr/local/bin/
COPY --from=build /var/task /var/task
ENV NODE_ENV=production \
    KILOFRAME_MODE=cloud \
    KILOFRAME_DATA_DIR=/tmp/kiloframe \
    HOME=/tmp
# The functions set their own handler (ImageConfig command); this is the ingest's
CMD ["server/lambda/media.ingest"]
