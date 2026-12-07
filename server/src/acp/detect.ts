import { spawn } from 'node:child_process';
import { getSettings } from '../settings.ts';
import { isCloud } from '../mode.ts';
import { availableAgents } from './agents.ts';
import { resolveCommand } from './manager.ts';
import { ll, type Lang } from '../lang.ts';

/** The CLI each preset agent really needs to be logged in to (ACP adapters are fetched via npx but rely on these CLIs' login state). */
const CLI: Record<string, { bin: string; login: (lang?: Lang) => string; whoami?: string[] }> = {
  claude: { bin: 'claude', login: (l) => ll(l, 'claude（首次运行会引导登录）', 'claude (the first run walks you through login)') },
  codex: { bin: 'codex', login: () => 'codex login' },
  gemini: { bin: 'gemini', login: (l) => ll(l, 'gemini（首次运行会引导登录）', 'gemini (the first run walks you through login)') },
  kiro: { bin: 'kiro-cli', login: () => 'kiro-cli login', whoami: ['whoami'] },
};

function run(cmd: string, args: string[], timeoutMs = 5000): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (out += d));
    const t = setTimeout(() => p.kill('SIGKILL'), timeoutMs);
    p.on('error', () => {
      clearTimeout(t);
      resolve({ code: -1, out });
    });
    p.on('close', (code) => {
      clearTimeout(t);
      resolve({ code, out });
    });
  });
}

/** `lang` picks the language of the login hints (English by default). */
export async function detectAgents(lang?: Lang) {
  const out: Record<string, { installed: boolean; viaNpx?: boolean; loggedIn?: boolean | null; loginCmd?: string; version?: string }> = {};
  // In the cloud the agent CLI is in the AgentCore container (agentcore/Dockerfile), not where this server runs
  if (isCloud()) return Object.fromEntries(availableAgents().map((a) => [a.id, { installed: true }])) as typeof out;
  await Promise.all(
    getSettings().agents.map(async (a) => {
      const cli = CLI[a.id];
      const bin = cli?.bin ?? a.command;
      const path = resolveCommand(bin);
      const installed = path !== bin || bin.includes('/');
      if (!installed) {
        out[a.id] = { installed: false, viaNpx: a.command === 'npx', loginCmd: cli?.login(lang) };
        return;
      }
      const v = await run(path, ['--version']);
      const version =
        v.code === 0
          ? v.out
              .trim()
              .split('\n')[0]
              .match(/\d+\.\d+(\.\d+)?/)?.[0]
          : undefined;
      let loggedIn: boolean | null = null;
      if (cli?.whoami) {
        const w = await run(path, cli.whoami);
        loggedIn = w.code === 0 && !/not logged in/i.test(w.out);
      }
      out[a.id] = { installed: true, version, loggedIn, loginCmd: cli?.login(lang) };
    }),
  );
  return out;
}
