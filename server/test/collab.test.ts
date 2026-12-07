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
updateSettings({
  modules: {
    ...getSettings().modules,
    video: {
      ...endpointsPatch('video', [{ endpointName: 'v', profile: 'video-plus', variantId: 'wan22-a14b-q8', instanceType: 'ml.g7.4xlarge' }]),
      expectedSeconds: 600,
    },
  },
} as any);

test('estimate: unit price × (generation time + cold start); no cold start when already running; workflows summed per module', () => {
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

test("accounting and budget: one alert when over budget, re-checked after the budget changes; alert follows the owner's language", () => {
  setProjectBudget('p1', 0.5);
  recordTaskCost('t1', 'ml.g7.4xlarge', 300); // ≈ $0.32
  assert.equal(get<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u1'")!.n, 0);
  recordTaskCost('t1', 'ml.g7.4xlarge', 300);
  assert.ok(projectBudget('p1').spentUsd >= 0.6);
  assert.equal(get<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u1'")!.n, 1);
  const latest = () => get<{ title: string }>("SELECT title FROM notifications WHERE user_id = 'u1' ORDER BY rowid DESC LIMIT 1")!.title;
  assert.equal(latest(), 'Project "Test" has reached its cost budget');
  recordTaskCost('t1', 'ml.g7.4xlarge', 300);
  assert.equal(get<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u1'")!.n, 1, 'only one alert');
  run(`UPDATE users SET prefs_json = '{"language":"zh"}' WHERE id = 'u1'`);
  setProjectBudget('p1', 0.8);
  assert.equal(
    get<{ n: number }>("SELECT COUNT(*) AS n FROM notifications WHERE user_id = 'u1'")!.n,
    2,
    'a new budget is checked immediately',
  );
  assert.equal(latest(), '项目「Test」已达到成本预算');
  run("UPDATE users SET prefs_json = '{}' WHERE id = 'u1'");
});

test('director personas: imported .md becomes a skill (frontmatter added), same name overwrites, bad slugs rejected', () => {
  const d = saveDirector('p1', {
    name: 'Wes Anderson style',
    content: '# Wes Anderson\n\n- Symmetrical framing\n- Lateral tracking shots\n',
  });
  assert.equal(d.slug, 'wes-anderson-style');
  const file = fs.readFileSync(path.join(process.env.MUSE_DATA_DIR!, 'workspaces', 'p1', d.relPath), 'utf8');
  assert.match(file, /^---\nname: "Wes Anderson style"\ndescription: /);
  assert.match(file, /Symmetrical framing/);
  saveDirector('p1', { name: 'Wes Anderson style', content: '---\nname: x\ndescription: y\n---\nNew content' });
  assert.equal(listDirectors('p1').length, 1);
  assert.equal(directorOf('p1', '../../etc'), null);
  // A non-ASCII (all-Chinese) name falls back to a hex slug
  assert.match(slugify('胡金铨武侠'), /^director-[0-9a-f]+$/);
  assert.throws(() => saveDirector('p1', { content: '   ' }));
  assert.ok(deleteDirector('p1', d.slug));
  assert.equal(listDirectors('p1').length, 0);
});

test('external agent tokens: only hashes stored, scope checked, revocation is immediate, forgeries invalid', async () => {
  const { createAgentToken, scopeFromAgentToken, revokeAgentToken, listAgentTokens } = await import('../src/agentTokens.ts');
  const { id, token } = createAgentToken('u1', 'p1', 'claude');
  assert.match(token, /^kf_[A-Za-z0-9_-]{43}$/);
  const row = get<{ token_hash: string; prefix: string }>('SELECT token_hash, prefix FROM agent_tokens WHERE id = ?', id)!;
  assert.notEqual(row.token_hash, token, 'no plaintext in the DB');
  assert.ok(token.startsWith(row.prefix));
  assert.deepEqual(scopeFromAgentToken(token), { userId: 'u1', projectId: 'p1', allowCostly: false });
  assert.ok(listAgentTokens('u1')[0].lastUsedAt);
  assert.equal(scopeFromAgentToken(token.slice(0, -1) + (token.endsWith('A') ? 'B' : 'A')), undefined);
  assert.equal(scopeFromAgentToken('kf_'), undefined);
  assert.equal(scopeFromAgentToken('muse_'), undefined);
  assert.equal(scopeFromAgentToken(undefined), undefined);
  assert.equal(revokeAgentToken('someone-else', id), false, "cannot revoke another user's token");
  assert.ok(revokeAgentToken('u1', id));
  assert.equal(scopeFromAgentToken(token), undefined);
  // Paid generations are off by default and must be enabled per token
  const paid = createAgentToken('u1', 'p1', 'trusted', true);
  assert.equal(scopeFromAgentToken(paid.token)?.allowCostly, true);
  assert.equal(listAgentTokens('u1').find((t) => t.id === paid.id)?.allowCostly, true);
});

test('character library: create / add images (one main image) / description text / files removed on delete; only own characters accessible', async () => {
  const ch = await import('../src/characters.ts');
  const img = path.join(process.env.MUSE_DATA_DIR!, 'a.png');
  fs.writeFileSync(img, Buffer.from('89504e470d0a1a0a', 'hex'));
  const c = ch.saveCharacter('u1', { name: 'Rain', appearance: 'shoulder-length black hair, beige trench coat' });
  ch.addCharacterImage('u1', c.id, img, 'main');
  const c2 = ch.addCharacterImage('u1', c.id, img, 'main');
  assert.equal(c2.images.filter((i) => i.role === 'main').length, 1, 'only one main image is kept');
  ch.addCharacterImage('u1', c.id, img, 'turnaround');
  const row = ch.characterRow('u1', c.id);
  assert.equal(ch.mainImage(row)?.role, 'main');
  assert.equal(ch.characterText(row), 'Rain: shoulder-length black hair, beige trench coat');
  assert.equal(ch.characterText(row, 'zh'), 'Rain：shoulder-length black hair, beige trench coat');
  assert.throws(() => ch.characterRow('someone-else', c.id));
  const dir = path.join(process.env.MUSE_DATA_DIR!, 'users', 'u1', 'characters', c.id);
  assert.equal(fs.readdirSync(dir).length, 2);
  ch.deleteCharacter('u1', c.id);
  assert.ok(!fs.existsSync(dir));
  assert.equal(ch.listCharacters('u1').length, 0);
});
