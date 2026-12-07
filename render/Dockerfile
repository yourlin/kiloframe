# Render image for code-generated animation (linux/arm64): one scene per run.
#   - Lambda: handler render/index.handler (server/src/motion/lambda.ts).
#   - Fargate, for scenes longer than one Lambda invocation: the same image with
#     entryPoint ["node", "/var/task/render/fargate.mjs"] and the event in RENDER_EVENT.
# Contents: the motion runtime (server/motion-runtime, npm ci from its lockfile, install scripts off, as the studio
# installs it), the pinned chrome-headless-shell its setup.mjs downloads, and a static ffmpeg.
#
# Build from the repository root (nothing here pushes it anywhere):
#   docker build --platform linux/arm64 -f render/Dockerfile -t kiloframe-render .
#
# The browser runs with --no-sandbox in here (no user namespaces in Lambda / Fargate); see the top of lambda.ts for
# what isolates it instead (isolated subnet, a role limited to render/, the static scan).

FROM public.ecr.aws/lambda/nodejs:24 AS build
RUN microdnf install -y tar xz && microdnf clean all
# Static ffmpeg (HyperFrames encodes with it; HTML stills are grabbed with it). Pinned by checksum: a new upstream
# release fails the build until the checksum here is updated.
ARG FFMPEG_URL=https://johnvansickle.com/ffmpeg/releases/ffmpeg-release-arm64-static.tar.xz
ARG FFMPEG_SHA256=f4149bb2b0784e30e99bdda85471c9b5930d3402014e934a5098b41d0f7201b1
RUN curl -fsSLo /tmp/ffmpeg.tar.xz "$FFMPEG_URL" \
    && echo "$FFMPEG_SHA256  /tmp/ffmpeg.tar.xz" | sha256sum -c - \
    && mkdir -p /opt/ffmpeg && tar -xJf /tmp/ffmpeg.tar.xz -C /opt/ffmpeg --strip-components=1 \
    && rm /tmp/ffmpeg.tar.xz
WORKDIR /var/task/server/motion-runtime
COPY server/motion-runtime/package.json server/motion-runtime/package-lock.json server/motion-runtime/setup.mjs ./
RUN npm ci --ignore-scripts --no-audit --no-fund --loglevel=error \
    && node setup.mjs > /tmp/browser-path \
    && ln -s "$(tail -n 1 /tmp/browser-path)" /var/task/server/motion-runtime/chrome-headless-shell
WORKDIR /var/task
COPY render/package.json render/package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund --loglevel=error

FROM public.ecr.aws/lambda/nodejs:24
# Shared libraries chrome-headless-shell needs, fontconfig + a fallback font (scenes ship their own fonts)
RUN microdnf install -y nss nspr atk at-spi2-atk cups-libs libdrm libxkbcommon libXcomposite libXdamage libXfixes \
      libXrandr libXext libX11 libxcb mesa-libgbm alsa-lib pango cairo dbus-libs expat glib2 fontconfig freetype \
      dejavu-sans-fonts \
    && microdnf clean all
COPY --from=build /opt/ffmpeg/ffmpeg /opt/ffmpeg/ffprobe /usr/local/bin/
COPY --from=build /var/task /var/task
COPY server/motion-runtime/guard.mjs server/motion-runtime/scan.mjs server/motion-runtime/worker.mjs \
     server/motion-runtime/chrome-wrapper.sh /var/task/server/motion-runtime/
COPY server/src/motion/lambda.ts /var/task/server/src/motion/
COPY render/index.mjs render/fargate.mjs /var/task/render/
RUN chmod 755 /var/task/server/motion-runtime/chrome-wrapper.sh
ENV CHROME_BIN=/var/task/server/motion-runtime/chrome-headless-shell \
    FFMPEG_BIN=/usr/local/bin/ffmpeg \
    RENDER_WORK_DIR=/tmp \
    HOME=/tmp
CMD ["render/index.handler"]
