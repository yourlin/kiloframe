// What a chat needs from an agent, behind one interface: on this machine an ACP agent process spawned over stdio
// (AgentProcess), in the cloud the same CLI in a container on Amazon Bedrock AgentCore Runtime (AgentCoreRunner).
import type * as acp from '@agentclientprotocol/sdk';
import type { AgentConfig } from '../settings.ts';
import { optionalCloudSetting } from '../mode.ts';
import { AgentProcess, type PermissionDecider } from './manager.ts';
import { AgentCoreRunner } from './agentcore.ts';
import type { ToolScope } from './tokens.ts';

/** One ACP session: send a prompt turn, read its updates until a `stop` message. ActiveSession of the ACP SDK is one */
export interface TurnSession {
  readonly sessionId: string;
  /** Resolves when the turn ends; the same end is queued as a `stop` message for nextUpdate() */
  prompt(text: string): Promise<acp.PromptResponse>;
  nextUpdate(): Promise<acp.ActiveSessionMessage>;
}

export interface AgentRunner {
  readonly agent: AgentConfig;
  /** The agent's initialize response (agentInfo shown in the chat), once started */
  readonly init?: acp.InitializeResponse;
  /** Recent agent stderr lines, used to explain an "Internal error" */
  readonly stderr: string[];
  /** True once the agent is gone: the chat starts a new one on the next message */
  readonly closed: boolean;
  start(): Promise<this>;
  /** Open a session. With a scope the agent gets the studio tools (MCP bridge) and the token issued for them */
  newSession(scope?: ToolScope): Promise<{ session: TurnSession; token?: string }>;
  /** Ask the agent to stop the running turn; the turn then ends with stopReason "cancelled" */
  cancel(sessionId: string): Promise<unknown>;
  /** Stop the agent and drop the connection */
  kill(): void;
}

export interface RunnerOptions {
  agent: AgentConfig;
  /** Workspace directory on this machine */
  cwd: string;
  /** Asked for each permission request of the agent (the studio's approval logic) */
  decide: PermissionDecider;
  /** The chat this runner serves: the AgentCore runtime session is bound to it */
  chatId: string;
}

/** AgentCore runtime ARN (KILOFRAME_AGENTCORE_RUNTIME_ARN), only in cloud mode */
export const agentCoreRuntimeArn = (env: NodeJS.ProcessEnv = process.env) => optionalCloudSetting('AGENTCORE_RUNTIME_ARN', env);

/** AgentCore when KILOFRAME_MODE=cloud and a runtime ARN is configured, otherwise an agent process on this machine */
export function createAgentRunner(o: RunnerOptions, env: NodeJS.ProcessEnv = process.env): AgentRunner {
  const runtimeArn = agentCoreRuntimeArn(env);
  if (!runtimeArn) return new AgentProcess(o.agent, o.cwd, o.decide);
  return new AgentCoreRunner(o.agent, {
    runtimeArn,
    qualifier: optionalCloudSetting('AGENTCORE_QUALIFIER', env),
    chatId: o.chatId,
    decide: o.decide,
  });
}
