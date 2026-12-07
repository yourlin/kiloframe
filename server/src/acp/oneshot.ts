// Agent runs that are not a chat: a workflow agent node (one prompt, text back) and Settings → Agents "Test". Both go
// through createAgentRunner, so in the cloud they run on AgentCore like the chat, on this machine as an agent process.
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type * as acp from '@agentclientprotocol/sdk';
import { getSettings, type AgentConfig } from '../settings.ts';
import { pickOption, resolveAgent, runTurn, workspaceDir } from './manager.ts';
import { AgentCoreRunner } from './agentcore.ts';
import { createAgentRunner, type AgentRunner, type RunnerOptions } from './runner.ts';

const rejectAll = async (req: acp.RequestPermissionRequest) => pickOption(req, ['reject_once', 'reject_always']);

/** For tests: replace how runners are made */
let makeRunner: (o: RunnerOptions) => AgentRunner = (o) => createAgentRunner(o);
export function setOneShotRunnerFactory(f?: (o: RunnerOptions) => AgentRunner) {
  makeRunner = f ?? ((o) => createAgentRunner(o));
}

/**
 * One-shot text generation used by workflow agent nodes: a fresh agent and session, no studio tools, and every tool
 * permission is rejected — pure text in/out. On AgentCore each call is its own runtime session with an empty workspace,
 * stopped when the call ends.
 */
export async function agentComplete(
  prompt: string,
  opts: { projectId: string; agentId?: string; signal?: AbortSignal; onText?: (t: string) => void },
) {
  const agent = resolveAgent(opts.agentId);
  const cwd = path.join(workspaceDir(opts.projectId), '.agent-nodes');
  fs.mkdirSync(cwd, { recursive: true });
  const p = makeRunner({ agent, cwd, decide: rejectAll, chatId: `agent-node-${randomUUID()}` });
  const onAbort = () => p.kill();
  opts.signal?.addEventListener('abort', onAbort, { once: true });
  try {
    await p.start();
    const { session } = await p.newSession();
    let text = '';
    await runTurn(
      session,
      prompt,
      {
        text: (c) => {
          text += c;
          opts.onText?.(text);
        },
      },
      getSettings().agentTimeoutSeconds * 1000,
      opts.signal,
    );
    return text.trim();
  } finally {
    opts.signal?.removeEventListener('abort', onAbort);
    await end(p);
  }
}

/**
 * Settings → Agents "Test": start the agent and report its initialize response. An agent process answers initialize on
 * start; on AgentCore the container starts the agent with the first session, so one is opened (no tools, no workspace).
 */
export async function testAgent(agent: AgentConfig) {
  const p = makeRunner({ agent, cwd: workspaceDir('_agent-test'), decide: rejectAll, chatId: `agent-test-${randomUUID()}` });
  try {
    await p.start();
    if (!p.init) await p.newSession();
    const init = p.init!;
    return {
      ok: true as const,
      agentInfo: init.agentInfo ?? null,
      protocolVersion: init.protocolVersion,
      authMethods: init.authMethods ?? [],
      capabilities: init.agentCapabilities ?? {},
    };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  } finally {
    await end(p);
  }
}

/** Stop the agent; on AgentCore also end its runtime session (a one-shot run never uses it again) */
async function end(p: AgentRunner) {
  if (p instanceof AgentCoreRunner) await p.stopRuntimeSession();
  else p.kill();
}
