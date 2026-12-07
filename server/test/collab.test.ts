/** B3: cost estimates / budget alerts, director persona import (.md -> skill) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-collab-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { db, run, get, now } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { updateSettings, getSettings, endpointsPatch } = await import('../src/settings.ts');
const { estimateCost, estimateGraph, recordTaskCost, projectBudget, setProjectBudget } = await import('../src/cost.ts');
const { saveDirector, listDirectors, directorOf, deleteDirector, slugify } = await import('../src/directors.ts');
void db;

run(
  "INSERT INTO users (id, username, display_name, password_hash, role, must_change_password, created_at, updated_at) VALUES ('u1', 't', 't', 'x', 'admin', 0, ?, ?)",
  now(),
  now(),
);
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'u1', 'Test', ?, ?)", now(), now());
run(
  "INSERT INTO tasks (id, project_id, title, source, module, status, progress, graph_json, node_states_json, provider, created_by, created_at) VALUES ('t1', 'p1', 't', 'test', 'video', 'running', 0, '{}', '{}', '{}', 'u1', ?)",
  now(),
);
await updateSettings({
  modules: {
    ...getSettings().modules,
    video: {
      ...endpointsPatch('video', [{ endpointName: 'v', profile: 'video-plus', variantId: 'wan22-a14b-q8', instanceType: 'ml.g7.4xlarge' }]),
      expectedSeconds: 600,
    },
  },
} as any);

test('estimate: unit price × (generation time + cold start); no cold start when already running; workflows summed per module', async () => {
  const cold = estimateCost('video');
  const warm = estimateCost('video', { warm: true });
  assert.equal(cold.instanceType, 'ml.g7.4xlarge');
  assert.ok(cold.usd > warm.usd && warm.usd > 0);
  assert.equal(warm.seconds, 600);
  const g = estimateGraph({
    nodes: [
      { id: 'a', type: 'video.generate', position: { x: 0, y: 0 }, data: { params: {} } },
      { id: 'b', type: 'video.upscale', position: { x: 0, y: 0 }, data: { params: {} } },
    ],
    edges: [],
  });
  assert.deepEqual(g.modules, ['video']);
  assert.ok(g.usd > cold.usd, 'two cloud nodes');
});

test("accounting and budget: one alert when over budget, re-checked after the budget changes; alert follows the owner's language", async () => {
  await setProjectBudget('p1', 0.5);
  await recordTaskCost('t1', 'ml.g7.4xlarge', 300); // ≈ $0.32
  assert.equal(get<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u1'")!.n, 0);
  await recordTaskCost('t1', 'ml.g7.4xlarge', 300);
  assert.ok((await projectBudget('p1')).spentUsd >= 0.6);
  assert.equal(get<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u1'")!.n, 1);
  const latest = () => get<{ title: string }>("SELECT title FROM notifications WHERE user_id = 'u1' ORDER BY rowid DESC LIMIT 1")!.title;
  assert.equal(latest(), 'Project "Test" has reached its cost budget');
  await recordTaskCost('t1', 'ml.g7.4xlarge', 300);
  assert.equal(get<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u1'")!.n, 1, 'only one alert');
  run(`UPDATE users SET prefs_json = '{"language":"zh"}' WHERE id = 'u1'`);
  await setProjectBudget('p1', 0.8);
  assert.equal(
    get<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u1'")!.n,
    2,
    'a new budget is checked immediately',
  );
  assert.equal(latest(), '项目「Test」已达到成本预算');
  run("UPDATE users SET prefs_json = '{}' WHERE id = 'u1'");
});

test('director personas: imported .md becomes a skill (frontmatter added), same name overwrites, bad slugs rejected', async () => {
  const d = await saveDirector('p1', {
    name: 'Wes Anderson style',
    content: '# Wes Anderson\n\n- Symmetrical framing\n- Lateral tracking shots\n',
  });
  assert.equal(d.slug, 'wes-anderson-style');
  const file = fs.readFileSync(path.join(process.env.MUSE_DATA_DIR!, 'workspaces', 'p1', d.relPath), 'utf8');
  assert.match(file, /^---\nname: "Wes Anderson style"\ndescription: /);
  assert.match(file, /Symmetrical framing/);
  await saveDirector('p1', { name: 'Wes Anderson style', content: '---\nname: x\ndescription: y\n---\nNew content' });
  assert.equal((await listDirectors('p1')).length, 1);
  assert.equal(await directorOf('p1', '../../etc'), null);
  // A non-ASCII (all-Chinese) name falls back to a hex slug
  assert.match(slugify('胡金铨武侠'), /^director-[0-9a-f]+$/);
  await assert.rejects(async () => await saveDirector('p1', { content: '   ' }));
  assert.ok(await deleteDirector('p1', d.slug));
  assert.equal((await listDirectors('p1')).length, 0);
});

test('external agent tokens: only hashes stored, scope checked, revocation is immediate, forgeries invalid', async () => {
  const { createAgentToken, scopeFromAgentToken, revokeAgentToken, listAgentTokens } = await import('../src/agentTokens.ts');
  const { id, token } = await createAgentToken('u1', 'p1', 'claude');
  assert.match(token, /^kf_[A-Za-z0-9_-]{43}$/);
  const row = get<{ token_hash: string; prefix: string }>('SELECT token_hash, prefix FROM agent_tokens WHERE id = ?', id)!;
  assert.notEqual(row.token_hash, token, 'no plaintext in the DB');
  assert.ok(token.startsWith(row.prefix));
  assert.deepEqual(await scopeFromAgentToken(token), { userId: 'u1', projectId: 'p1', allowCostly: false });
  assert.ok((await listAgentTokens('u1'))[0].lastUsedAt);
  assert.equal(await scopeFromAgentToken(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')), undefined);
  assert.equal(await scopeFromAgentToken('kf_'), undefined);
  assert.equal(await scopeFromAgentToken('muse_'), undefined);
  assert.equal(await scopeFromAgentToken(undefined), undefined);
  assert.equal(await revokeAgentToken('someone-else', id), false, "cannot revoke another user's token");
  assert.ok(await revokeAgentToken('u1', id));
  assert.equal(await scopeFromAgentToken(token), undefined);
  // Paid generations are off by default and must be enabled per token
  const paid = await createAgentToken('u1', 'p1', 'trusted', true);
  assert.equal((await scopeFromAgentToken(paid.token))?.allowCostly, true);
  assert.equal((await listAgentTokens('u1')).find((t) => t.id === paid.id)?.allowCostly, true);
});

test('character library: create / add images (one main image) / description text / files removed on delete; only own characters accessible', async () => {
  const ch = await import('../src/characters.ts');
  const img = path.join(process.env.MUSE_DATA_DIR!, 'a.png');
  fs.writeFileSync(img, Buffer.from('89504e470d0a1a0a', 'hex'));
  const c = await ch.saveCharacter('u1', { name: 'Rain', appearance: 'shoulder-length black hair, beige trench coat' });
  await ch.addCharacterImage('u1', c.id, img, 'main');
  const c2 = await ch.addCharacterImage('u1', c.id, img, 'main');
  assert.equal(c2.images.filter((i) => i.role === 'main').length, 1, 'only one main image is kept');
  await ch.addCharacterImage('u1', c.id, img, 'turnaround');
  const row = await ch.characterRow('u1', c.id);
  assert.equal(ch.mainImage(row)?.role, 'main');
  assert.equal(ch.characterText(row), 'Rain: shoulder-length black hair, beige trench coat');
  assert.equal(ch.characterText(row, 'zh'), 'Rain：shoulder-length black hair, beige trench coat');
  await assert.rejects(async () => await ch.characterRow('someone-else', c.id));
  const dir = path.join(process.env.MUSE_DATA_DIR!, 'users', 'u1', 'characters', c.id);
  assert.equal(fs.readdirSync(dir).length, 2);
  await ch.deleteCharacter('u1', c.id);
  assert.ok(!fs.existsSync(dir));
  assert.equal((await ch.listCharacters('u1')).length, 0);
});
