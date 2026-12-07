// Container entry point: the AgentCore Runtime contract wants HTTP on 0.0.0.0:8080 (GET /ping, POST /invocations).
//
// Environment (set in the AgentCore runtime configuration, not baked into the image):
//   CLAUDE_CODE_USE_BEDROCK=1, AWS_REGION, ANTHROPIC_MODEL ...   read by Claude Code itself
//   KILOFRAME_ACP_COMMAND / KILOFRAME_ACP_ARGS (JSON array)      the ACP agent (default: claude-agent-acp)
//   KILOFRAME_BRIDGE                                             MCP bridge script (default: ../bridge.mjs)
//   KILOFRAME_WORKSPACE_BUCKET / KILOFRAME_WORKSPACE_PREFIX      copy each closed session's workspace to S3 (optional)
import path from 'node:path';
import { S3Client } from '@aws-sdk/client-s3';
import { createAdapter } from './server.ts';
import { S3WorkspaceSync } from './workspace-sync.ts';

const env = process.env;
const args = env.KILOFRAME_ACP_ARGS ? (JSON.parse(env.KILOFRAME_ACP_ARGS) as unknown) : [];
if (!Array.isArray(args) || !args.every((a) => typeof a === 'string'))
  throw new Error('KILOFRAME_ACP_ARGS must be a JSON array of strings');
const bucket = env.KILOFRAME_WORKSPACE_BUCKET?.trim();

const server = createAdapter({
  command: env.KILOFRAME_ACP_COMMAND || 'claude-agent-acp',
  args,
  bridgePath: env.KILOFRAME_BRIDGE || path.join(import.meta.dirname, '..', 'bridge.mjs'),
  sync: bucket ? new S3WorkspaceSync(new S3Client({}), bucket, env.KILOFRAME_WORKSPACE_PREFIX || undefined) : undefined,
});
const port = Number(env.PORT || 8080);
server.listen(port, '0.0.0.0', () => console.log(`kiloframe agentcore adapter on :${port}`));
for (const sig of ['SIGTERM', 'SIGINT'] as const)
  process.on(sig, () => {
    server.closeAll();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  });
