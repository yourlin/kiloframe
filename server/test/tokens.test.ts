/**
 * Tool tokens for the MCP bridge (src/acp/tokens.ts): memory and DynamoDB stores keep only the SHA-256 of a token,
 * expire after 24 hours and can be revoked; the DynamoDB store runs against a fake client. Also the bridge callback URL.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-tokens-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const {
  MemoryTokenStore,
  DynamoTokenStore,
  createTokenStore,
  hashToken,
  setTokenStore,
  issueToolToken,
  scopeFromToolToken,
  revokeToolToken,
  TOOL_TOKEN_TTL_MS,
} = await import('../src/acp/tokens.ts');
const { agentApiUrl, PORT } = await import('../src/config.ts');

const scope = { userId: 'u1', projectId: 'p1', chatId: 'c1' };
const DAY = 24 * 3600_000;

/** Fake DynamoDB: a Map keyed by PK, answering PutItem / GetItem / DeleteItem */
function fakeDynamo() {
  const items = new Map<string, Record<string, any>>();
  const calls: { name: string; input: any }[] = [];
  return {
    items,
    calls,
    send: async (cmd: any) => {
      const name = cmd.constructor.name as string;
      calls.push({ name, input: cmd.input });
      if (name === 'PutItemCommand') items.set(cmd.input.Item.PK.S, cmd.input.Item);
      else if (name === 'GetItemCommand') return { Item: items.get(cmd.input.Key.PK.S) };
      else if (name === 'DeleteItemCommand') items.delete(cmd.input.Key.PK.S);
      else throw new Error(`unexpected ${name}`);
      return {};
    },
  };
}

test('memory store: keyed by hash, expires, revokes', async () => {
  let t = 1_000_000;
  const s = new MemoryTokenStore(() => t);
  await s.put('secret-token', { ...scope, extra: 'dropped' } as any, DAY);
  assert.deepEqual(s.keys(), [hashToken('secret-token')]);
  assert.ok(!s.keys().some((k) => k.includes('secret-token')));
  assert.deepEqual(await s.get('secret-token'), scope);
  assert.equal(await s.get('other'), undefined);
  t += DAY + 1;
  assert.equal(await s.get('secret-token'), undefined);
  assert.deepEqual(s.keys(), []);
  await s.put('t2', scope, DAY);
  await s.delete('t2');
  assert.equal(await s.get('t2'), undefined);
});

test('DynamoDB store: PK=TOOLTOK#<sha256>, SK=TOKEN, expiresAt 24h, no plaintext token stored', async () => {
  let t = 1_700_000_000_000;
  const db = fakeDynamo();
  const s = new DynamoTokenStore(db as any, 'kiloframe', () => t);
  await s.put('plain-token-value', { userId: 'u1', projectId: 'p1', workflowId: 'w1' }, TOOL_TOKEN_TTL_MS);
  const put = db.calls[0];
  assert.equal(put.name, 'PutItemCommand');
  assert.equal(put.input.TableName, 'kiloframe');
  assert.equal(put.input.Item.PK.S, `TOOLTOK#${hashToken('plain-token-value')}`);
  assert.equal(put.input.Item.SK.S, 'TOKEN');
  assert.equal(Number(put.input.Item.expiresAt.N), (t + DAY) / 1000);
  assert.ok(!JSON.stringify(put.input).includes('plain-token-value'));

  assert.deepEqual(await s.get('plain-token-value'), { userId: 'u1', projectId: 'p1', workflowId: 'w1' });
  const get = db.calls[1];
  assert.equal(get.name, 'GetItemCommand');
  assert.equal(get.input.ConsistentRead, true);
  assert.equal(await s.get('unknown'), undefined);

  // DynamoDB TTL deletes lazily: an expired item still in the table is refused
  t += DAY + 1000;
  assert.equal(db.items.size, 1);
  assert.equal(await s.get('plain-token-value'), undefined);

  t -= DAY;
  await s.delete('plain-token-value');
  assert.equal(db.calls.at(-1)!.name, 'DeleteItemCommand');
  assert.equal(await s.get('plain-token-value'), undefined);
});

test('issue / look up / revoke go through the configured store', async () => {
  const db = fakeDynamo();
  setTokenStore(new DynamoTokenStore(db as any, 'tbl'));
  const tok = await issueToolToken(scope);
  assert.match(tok, /^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(await scopeFromToolToken(tok), scope);
  assert.equal(await scopeFromToolToken(undefined), undefined);
  await revokeToolToken(tok);
  assert.equal(await scopeFromToolToken(tok), undefined);
  assert.ok(!JSON.stringify([...db.items.values()]).includes(tok));
  setTokenStore(new MemoryTokenStore());
});

test('store choice: memory locally; DynamoDB in cloud mode, which needs KILOFRAME_TABLE', () => {
  assert.ok(createTokenStore({}) instanceof MemoryTokenStore);
  assert.ok(createTokenStore({ KILOFRAME_TABLE: 'kiloframe' }) instanceof MemoryTokenStore);
  assert.throws(() => createTokenStore({ KILOFRAME_MODE: 'cloud' }), /KILOFRAME_TABLE/);
  assert.ok(
    createTokenStore({ KILOFRAME_MODE: 'cloud', KILOFRAME_TABLE: 'kiloframe', AWS_REGION: 'us-east-1' }) instanceof DynamoTokenStore,
  );
});

test('bridge callback URL: loopback by default, KILOFRAME_AGENT_API_URL when set, http(s) only', () => {
  assert.equal(agentApiUrl({}), `http://127.0.0.1:${PORT}`);
  assert.equal(agentApiUrl({ KILOFRAME_AGENT_API_URL: 'https://studio.internal.example/' }), 'https://studio.internal.example');
  assert.throws(() => agentApiUrl({ KILOFRAME_AGENT_API_URL: 'file:///etc/passwd' }), /http\(s\)/);
});
