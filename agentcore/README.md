# Agent container for Amazon Bedrock AgentCore Runtime

The studio's chat agent (Claude Code through `@agentclientprotocol/claude-agent-acp`) packaged for AgentCore Runtime.
`src/server.ts` is the AgentCore HTTP contract on port 8080 (`GET /ping`, `POST /invocations`) turned into ACP for an
agent process it spawns in the container. On this machine the studio keeps spawning the agent itself; this container
is used only when the studio runs with `KILOFRAME_MODE=cloud` and `KILOFRAME_AGENTCORE_RUNTIME_ARN` (see
`server/src/acp/runner.ts`).

## Protocol

One AgentCore runtime session (`X-Amzn-Bedrock-AgentCore-Runtime-Session-Id`) is one studio chat: one agent process
and one workspace directory, restored from the project's workspace in S3 when the agent starts. Requests are JSON with a `type`; responses are **NDJSON** (`application/x-ndjson`, one JSON
object per line, written as things happen).

| Request                                                              | Response lines                                                                                                                                                          |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `{type:'start', mcp?:{api, token, motion?}, workspace?:{projectId}}` | `{type:'started', sessionId, init}`; with `workspace` the project's files are restored first                                                                            |
| `{type:'prompt', prompt, relay?:{turnId}}`                           | `{type:'update', notification}` (ACP `session/update`), `{type:'permission', requestId, request}`, then `{type:'stop', stopReason}` (sent after the workspace is saved) |
| `{type:'permission', requestId, response}`                           | `{type:'ok'}`: answers a `permission` line of the open prompt                                                                                                           |
| `{type:'cancel'}`                                                    | `{type:'ok'}`; the open prompt then stops with `cancelled`                                                                                                              |
| `{type:'close'}`                                                     | `{type:'ok', synced}`: stops the agent, saves the workspace to S3 when it has one, removes it                                                                           |

Any request may answer `{type:'error', message, exited?, stderr?}` instead; `exited` means the agent process is gone
and the studio starts a new one on the next message. Permission requests are decided by the studio (costly tools still
need the user's approval there), not in the container. If the studio drops a prompt stream, the turn is cancelled.

**Relay channel.** AgentCore does not document whether a runtime session takes a second request while a response is
still streaming. With `relay` in a prompt, the studio sends no `permission` or `cancel` request during the turn: it
puts them as items in its DynamoDB table (`PK = AGENTCTL#<runtime session id>`, written by `repo.agentControl` in
`server/src/repo/dynamo.ts`), and the adapter reads and deletes them about once a second while the turn is open
(`src/control.ts`). A cancel names its turn, so one left over from an earlier turn does nothing. The studio uses the
relay by default; `KILOFRAME_AGENTCORE_CONTROL=invoke` switches it to separate requests.

**Workspace.** The studio's blob store keeps a project's agent workspace at `p/<projectId>/workspace/` (in S3
`media/p/<projectId>/workspace/`). The adapter restores it into the session directory before the agent starts and
writes every file back after each turn and at close. Files the agent deleted stay in S3.

With `mcp`, the agent gets the studio tools: the MCP bridge (`server/src/mcp/bridge.mjs`, copied into the image) calls
`<api>/api/agent-tools/*` with the session's tool token. `api` is the studio's `KILOFRAME_AGENT_API_URL`.

## Environment

Set in the AgentCore runtime configuration; nothing is baked into the image. AWS credentials come from the runtime's
execution role.

| Variable                                                     | Use                                                                                      |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `CLAUDE_CODE_USE_BEDROCK=1`, `AWS_REGION`, `ANTHROPIC_MODEL` | read by Claude Code                                                                      |
| `KILOFRAME_ACP_COMMAND`, `KILOFRAME_ACP_ARGS` (JSON array)   | the ACP agent; default `claude-agent-acp`                                                |
| `KILOFRAME_BRIDGE`                                           | MCP bridge script; default `agentcore/bridge.mjs`                                        |
| `KILOFRAME_WORKSPACE_BUCKET`, `KILOFRAME_WORKSPACE_PREFIX`   | project workspaces at `s3://<bucket>/<prefix>/p/<projectId>/workspace/` (prefix `media`) |
| `KILOFRAME_TABLE`, `KILOFRAME_CONTROL_POLL_MS`               | the studio's table for the relay channel; polling interval (default 1000 ms)             |
| `KILOFRAME_AGENT_API_URL`                                    | where the MCP bridge calls the studio (internal ALB); replaces the `api` of `start`      |

## Build

From the repository root (arm64, as AgentCore Runtime requires):

```sh
docker build --platform linux/arm64 -f agentcore/Dockerfile -t kiloframe-agentcore .
```

The Claude Code adapter version is the one pinned in `AGENT_PACKAGES.claude` (`server/src/settings.ts`); a server test
checks the Dockerfile matches. Tests: `pnpm test:server` (`server/test/agentcore-adapter.test.ts` runs this adapter
against a fake ACP agent).
