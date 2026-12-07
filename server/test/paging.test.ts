/**
 * Large lists answer in pages under the ALB's 1 MB response limit: pageOf, and the routes that use it (task logs,
 * chat messages with an over-long message cut, tasks, assets). Following `next` gives every row once, in order.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-paging-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { repo } = await import('../src/repo/index.ts');
await repo.init();
const { run, now } = await import('../src/db.ts');
const { createSession } = await import('../src/auth.ts');
const { pageOf, PAGE_BYTES } = await import('../src/paging.ts');
const { registerRoutes } = await import('../src/routes.ts');

run(
  "INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES ('owner', 'owner', 'x', 'user', 0, ?, ?)",
  now(),
  now(),
);
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'owner', 'P', ?, ?)", now(), now());
const app = Fastify();
await app.register(cookie);
await app.register(multipart);
await registerRoutes(app);
test.after(() => app.close());
const headers = { cookie: `kf_sid=${await createSession('owner')}` };

/** Every page of a list route: the rows, and the size of the biggest response */
async function all(url: string, key: string) {
  const rows: any[] = [];
  let biggest = 0;
  let pages = 0;
  for (let offset: number | null = 0; offset !== null; pages++) {
    const res = await app.inject({ url: offset ? `${url}${url.includes('?') ? '&' : '?'}offset=${offset}` : url, headers });
    assert.equal(res.statusCode, 200, res.body);
    biggest = Math.max(biggest, Buffer.byteLength(res.body));
    const body = res.json();
    rows.push(...body[key]);
    offset = body.next;
  }
  return { rows, biggest, pages };
}

test('pageOf: at least one item, about maxBytes per page, next is null on the last', () => {
  const items = Array.from({ length: 10 }, (_, i) => ({ i, pad: 'x'.repeat(100) }));
  const p1 = pageOf(items, 0, 400); // ~119 bytes each
  assert.deepEqual([p1.items.length, p1.next], [3, 3]);
  assert.deepEqual(pageOf(items, 9, 400).next, null);
  assert.equal(pageOf(items, 0, 1).items.length, 1, 'one item even when it alone is bigger');
  assert.deepEqual(pageOf(items, 'junk').items[0], items[0]);
  assert.deepEqual(pageOf(items, 99), { items: [], next: null });
});

test('task logs: long logs come in pages under 1 MB, every line once and in order', async () => {
  await repo.tasks.create({
    id: 't1',
    project_id: 'p1',
    workflow_id: null,
    chat_id: null,
    batch_id: null,
    title: 'T',
    source: 'test',
    module: 'image',
    status: 'succeeded',
    progress: 1,
    graph_json: '{"nodes":[],"edges":[]}',
    node_states_json: '{}',
    provider: '{}',
    created_by: 'owner',
    created_at: now(),
  });
  for (let i = 0; i < 400; i++) await repo.taskLogs.add('t1', { ts: i, level: 'info', nodeId: null, message: `${i} ${'日'.repeat(2600)}` });
  const { rows, biggest, pages } = await all('/api/tasks/t1/logs', 'logs');
  assert.ok(pages > 1, `${pages} pages`);
  assert.ok(biggest < 1024 * 1024 && biggest <= PAGE_BYTES + 64 * 1024, `biggest page ${biggest} bytes`);
  assert.deepEqual(
    rows.map((l) => Number(l.message.split(' ')[0])),
    Array.from({ length: 400 }, (_, i) => i),
  );
});

test('chat messages: paged oldest first; one message over 100k characters is cut and marked', async () => {
  await repo.chats.create({
    id: 'c1',
    project_id: 'p1',
    user_id: 'owner',
    workflow_id: null,
    title: 'Chat',
    agent_id: null,
    created_at: now(),
    updated_at: now(),
  });
  await repo.messages.add({ id: 'm0', chat_id: 'c1', role: 'user', content: '简'.repeat(400_000), meta_json: '{}', created_at: 1 });
  for (let i = 1; i <= 30; i++)
    await repo.messages.add({
      id: `m${i}`,
      chat_id: 'c1',
      role: 'assistant',
      content: 'r'.repeat(60_000),
      meta_json: '{}',
      created_at: 1 + i,
    });
  const { rows, biggest, pages } = await all('/api/chats/c1/messages', 'messages');
  assert.ok(pages > 1 && biggest < 1024 * 1024, `${pages} pages, biggest ${biggest}`);
  assert.deepEqual(
    rows.map((m) => m.id),
    Array.from({ length: 31 }, (_, i) => `m${i}`),
  );
  assert.equal(rows[0].content.length, 100_000);
  assert.equal(rows[0].meta.contentTruncated, true);
  assert.equal(rows[1].meta.contentTruncated, undefined);
});

test('tasks and assets of a project: paged when their JSON is large', async () => {
  const graph = JSON.stringify({
    nodes: [{ id: 'n', type: 'input.text', position: { x: 0, y: 0 }, data: { params: { text: 'g'.repeat(60_000) } } }],
    edges: [],
  });
  for (let i = 0; i < 25; i++) {
    await repo.tasks.create({
      id: `big-${i}`,
      project_id: 'p1',
      workflow_id: null,
      chat_id: null,
      batch_id: null,
      title: `Big ${i}`,
      source: 'test',
      module: 'image',
      status: 'succeeded',
      progress: 1,
      graph_json: graph,
      node_states_json: '{}',
      provider: '{}',
      created_by: 'owner',
      created_at: 1000 + i,
    });
    await repo.assets.create({
      id: `a-${i}`,
      project_id: 'p1',
      task_id: null,
      node_id: null,
      kind: 'image',
      name: `A ${i}`,
      file_path: null,
      mime: 'image/png',
      size: 1,
      text_content: null,
      meta_json: JSON.stringify({ request: { prompt: 'p'.repeat(60_000) } }),
      favorite: 0,
      created_at: 1000 + i,
    });
  }
  const tasks = await all('/api/projects/p1/tasks', 'tasks');
  assert.ok(tasks.pages > 1 && tasks.biggest < 1024 * 1024);
  assert.equal(tasks.rows.filter((t) => t.id.startsWith('big-')).length, 25);
  assert.equal(new Set(tasks.rows.map((t) => t.id)).size, tasks.rows.length);
  const assets = await all('/api/projects/p1/assets', 'assets');
  assert.ok(assets.pages > 1 && assets.biggest < 1024 * 1024);
  assert.deepEqual(
    assets.rows.map((a) => a.id),
    Array.from({ length: 25 }, (_, i) => `a-${24 - i}`),
  );
});
