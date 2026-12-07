// Which agents this studio can run. On this machine: every enabled agent of Settings → Agents. In the cloud: only
// Claude Code, the one CLI in the AgentCore container (agentcore/); chats that picked another agent run on it.
import { DEFAULT_AGENTS, getSettings, type AgentConfig, type AppSettings } from '../settings.ts';
import { isCloud } from '../mode.ts';

/** The agent of the AgentCore container */
export const CLOUD_AGENT_ID = 'claude';

export function availableAgents(s: AppSettings = getSettings(), env: NodeJS.ProcessEnv = process.env): AgentConfig[] {
  if (!isCloud(env)) return s.agents.filter((a) => a.enabled);
  const claude = s.agents.find((a) => a.id === CLOUD_AGENT_ID) ?? DEFAULT_AGENTS.find((a) => a.id === CLOUD_AGENT_ID)!;
  return [{ ...claude, enabled: true }];
}

export function defaultAgentId(s: AppSettings = getSettings(), env: NodeJS.ProcessEnv = process.env): string {
  return isCloud(env) ? CLOUD_AGENT_ID : s.defaultAgentId;
}

/** The agent a chat's stored agent_id runs on: itself when available, otherwise the first one (in the cloud: Claude) */
export function effectiveAgent(agentId?: string | null, s: AppSettings = getSettings(), env: NodeJS.ProcessEnv = process.env) {
  const agents = availableAgents(s, env);
  return agents.find((a) => a.id === (agentId || defaultAgentId(s, env))) ?? agents[0];
}
