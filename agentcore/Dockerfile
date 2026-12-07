# Agent container for Amazon Bedrock AgentCore Runtime (linux/arm64): Claude Code through its ACP adapter, behind the
# HTTP adapter of agentcore/src (GET /ping, POST /invocations on :8080). Build from the repository root:
#
#   docker build --platform linux/arm64 -f agentcore/Dockerfile -t kiloframe-agentcore .
#
# Claude Code's model access (CLAUDE_CODE_USE_BEDROCK=1, AWS_REGION, ANTHROPIC_MODEL ...) and the optional workspace
# bucket are runtime environment variables set in the AgentCore runtime configuration; AWS credentials come from the
# runtime's execution role. Nothing secret is baked into the image.
FROM --platform=linux/arm64 node:26-bookworm-slim AS deps
WORKDIR /app
# Node 25+ images no longer ship corepack: install the pnpm version of package.json "packageManager"
RUN npm install -g pnpm@10.30.3
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY agentcore/package.json agentcore/
RUN pnpm install --frozen-lockfile --prod --filter @kiloframe/agentcore

FROM --platform=linux/arm64 node:26-bookworm-slim
# Same pinned version as AGENT_PACKAGES.claude in server/src/settings.ts (a server test checks they match)
ARG CLAUDE_AGENT_ACP=@agentclientprotocol/claude-agent-acp@0.100.0
# git, ripgrep: tools Claude Code runs in the workspace
RUN apt-get update && apt-get install -y --no-install-recommends git ripgrep ca-certificates \
    && apt-get clean && rm -rf /var/lib/apt/lists/* \
    && npm install -g "$CLAUDE_AGENT_ACP" && npm cache clean --force
WORKDIR /app
COPY --from=deps /app /app
COPY agentcore/src/ agentcore/src/
# The studio's MCP bridge; it resolves its packages from agentcore/node_modules
COPY server/src/mcp/bridge.mjs agentcore/bridge.mjs
USER node
ENV NODE_ENV=production \
    PORT=8080 \
    HOME=/home/node
EXPOSE 8080
CMD ["node", "agentcore/src/main.ts"]
