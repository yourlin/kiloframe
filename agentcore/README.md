# Agent container for Amazon Bedrock AgentCore Runtime

The studio's chat agent (Claude Code through `@agentclientprotocol/claude-agent-acp`) packaged for AgentCore Runtime.
`src/server.ts` is the AgentCore HTTP contract on port 8080 (`GET /ping`, `POST /invocations`) turned into ACP for an
agent process it spawns in the container. On this machine the studio keeps spawning the agent itself; this container
is used only when the studio runs with `KILOFRAME_MODE=cloud` and `KILOFRAME_AGENTCORE_RUNTIME_ARN` (see
`server/src/acp/runner.ts`).

## Protocol

One AgentCore runtime session (`X-Amzn-Bedrock-AgentCore-Runtime-Session-Id`) is one studio chat: one agent process
and one temporary workspace. Requests are JSON with a `type`; responses are **NDJSON** (`application/x-ndjson`, one JSON
object per line, written as things happen).

| Request                                      | Response lines                                                                                                                      |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `{type:'start', mcp?:{api, token, motion?}}` | `{type:'started', sessionId, init}`                                                                                                 |
| `{type:'prompt', prompt}`                    | `{type:'update', notification}` (ACP `session/update`), `{type:'permission', requestId, request}`, then `{type:'stop', stopReason}` |
| `{type:'permission', requestId, response}`   | `{type:'ok'}`: answers a `permission` line of the open prompt                                                                       |
| `{type:'cancel'}`                            | `{type:'ok'}`; the open prompt then stops with `cancelled`                                                                          |
| `{type:'close'}`                             | `{type:'ok', synced}`: stops the agent, copies the workspace to S3 when configured, removes it                                      |

Any request may answer `{type:'error', message, exited?, stderr?}` instead; `exited` means the agent process is gone
and the studio starts a new one on the next message. Permission requests are decided by the studio (costly tools still
need the user's approval there), not in the container. If the studio drops a prompt stream, the turn is cancelled.

With `mcp`, the agent gets the studio tools: the MCP bridge (`server/src/mcp/bridge.mjs`, copied into the image) calls
`<api>/api/agent-tools/*` with the session's tool token. `api` is the studio's `KILOFRAME_AGENT_API_URL`.

## Environment

Set in the AgentCore runtime configuration; nothing is baked into the image. AWS credentials come from the runtime's
execution role.

| Variable                                                     | Use                                                                                    |
| ------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| `CLAUDE_CODE_USE_BEDROCK=1`, `AWS_REGION`, `ANTHROPIC_MODEL` | read by Claude Code                                                                    |
| `KILOFRAME_ACP_COMMAND`, `KILOFRAME_ACP_ARGS` (JSON array)   | the ACP agent; default `claude-agent-acp`                                              |
| `KILOFRAME_BRIDGE`                                           | MCP bridge script; default `agentcore/bridge.mjs`                                      |
| `KILOFRAME_WORKSPACE_BUCKET`, `KILOFRAME_WORKSPACE_PREFIX`   | copy each closed session's workspace to `s3://<bucket>/<prefix>/<session>/` (optional) |

## Build

From the repository root (arm64, as AgentCore Runtime requires):

```sh
docker build --platform linux/arm64 -f agentcore/Dockerfile -t kiloframe-agentcore .
```

The Claude Code adapter version is the one pinned in `AGENT_PACKAGES.claude` (`server/src/settings.ts`); a server test
checks the Dockerfile matches. Tests: `pnpm test:server` (`server/test/agentcore-adapter.test.ts` runs this adapter
against a fake ACP agent).
