#!/usr/bin/env node
// A fake ACP agent over stdio (JSON-RPC, one JSON object per line) for the AgentCore adapter tests. No model.
// A prompt is echoed back; words in it trigger more:
//   "permission"  ask the client for permission (create_image) and report the outcome
//   "write"       write out.txt in the session cwd through fs/write_text_file
//   "wait"        keep the turn open until session/cancel, then stop with "cancelled"
//   "crash"       exit with code 3 in the middle of the turn
import readline from 'node:readline';

let nextId = 1;
const waiting = new Map();
let cwd = '';
let cancelTurn;
const send = (m) => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...m }) + '\n');
const request = (method, params) =>
  new Promise((resolve) => {
    const id = `a${nextId++}`;
    waiting.set(id, resolve);
    send({ id, method, params });
  });
const say = (sessionId, text) =>
  send({
    method: 'session/update',
    params: { sessionId, update: { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text } } },
  });

async function prompt(id, params) {
  const sessionId = params.sessionId;
  const text = params.prompt.map((b) => b.text ?? '').join('');
  say(sessionId, `echo: ${text}`);
  send({
    method: 'session/update',
    params: {
      sessionId,
      update: { sessionUpdate: 'tool_call', toolCallId: 't1', title: 'thinking tool', kind: 'other', status: 'in_progress' },
    },
  });
  if (text.includes('permission')) {
    const r = await request('session/request_permission', {
      sessionId,
      toolCall: { toolCallId: 't2', title: 'mcp__kiloframe__create_image', kind: 'execute', rawInput: { prompt: 'cat' } },
      options: [
        { optionId: 'yes', name: 'Allow', kind: 'allow_once' },
        { optionId: 'no', name: 'Reject', kind: 'reject_once' },
      ],
    });
    say(sessionId, `outcome: ${r.outcome.outcome === 'selected' ? r.outcome.optionId : 'cancelled'}`);
  }
  if (text.includes('write')) await request('fs/write_text_file', { sessionId, path: `${cwd}/out.txt`, content: 'written by the agent' });
  if (text.includes('crash')) process.exit(3);
  if (text.includes('wait')) {
    await new Promise((r) => (cancelTurn = r));
    return send({ id, result: { stopReason: 'cancelled' } });
  }
  send({ id, result: { stopReason: 'end_turn' } });
}

readline.createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  const m = JSON.parse(line);
  if (m.method === undefined) {
    waiting.get(m.id)?.(m.result ?? {});
    waiting.delete(m.id);
    return;
  }
  switch (m.method) {
    case 'initialize':
      return send({
        id: m.id,
        result: { protocolVersion: 1, agentInfo: { name: 'fake-agent', version: '0.0.1' }, agentCapabilities: {}, authMethods: [] },
      });
    case 'session/new':
      cwd = m.params.cwd;
      // Tell the test what MCP servers it was given
      process.stderr.write(`mcp: ${JSON.stringify(m.params.mcpServers)}\n`);
      return send({ id: m.id, result: { sessionId: 'fake-session-1' } });
    case 'session/prompt':
      return void prompt(m.id, m.params);
    case 'session/cancel':
      return cancelTurn?.();
    default:
      if (m.id !== undefined) send({ id: m.id, error: { code: -32601, message: `no method ${m.method}` } });
  }
});
