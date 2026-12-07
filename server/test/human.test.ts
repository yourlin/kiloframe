/**
 * Human in the loop + batch-run engine tests: run with the demo (mock) provider in a temp data dir; no cloud access.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.MUSE_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'muse-test-'));
const { db, get, run, now, uid } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { createTask } = await import('../src/tasks.ts');
const { submitReview } = await import('../src/human.ts');
const { reseedGraph } = await import('@kiloframe/shared');
const { curate, ensureThumb } = await import('../src/media.ts');
const { setFeedback, lessonsBlock, feedbackSummary } = await import('../src/feedback.ts');
const prompts = await import('../src/acp/prompts.ts');

const userId = uid();
run(
  "INSERT INTO users (id, username, display_name, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, 't', 't', 'x', 'admin', 0, ?, ?)",
  userId,
  now(),
  now(),
);
const projectId = uid();
run(
  'INSERT INTO projects (id, owner_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  projectId,
  userId,
  'p',
  '',
  now(),
  now(),
);
// A second account whose UI language is Chinese: task text it sees must be Chinese
const zhUserId = uid();
run(
  "INSERT INTO users (id, username, display_name, password_hash, role, must_change_password, prefs_json, created_at, updated_at) VALUES (?, 'z', 'z', 'x', 'user', 0, '{\"language\":\"zh\"}', ?, ?)",
  zhUserId,
  now(),
  now(),
);
const zhProjectId = uid();
run(
  'INSERT INTO projects (id, owner_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
  zhProjectId,
  zhUserId,
  'pz',
  '',
  now(),
  now(),
);

const node = (id: string, type: string, params: Record<string, unknown>) => ({ id, type, position: { x: 0, y: 0 }, data: { params } });
const edge = (s: string, sh: string, t: string, th: string) => ({
  id: `${s}-${t}`,
  source: s,
  sourceHandle: sh,
  target: t,
  targetHandle: th,
});
const task = (id: string) => get<any>('SELECT * FROM tasks WHERE id = ?', id);
const states = (id: string) => JSON.parse(task(id).node_states_json);
async function until(fn: () => boolean, ms = 30_000) {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 100));
  }
}

test('QC fails -> auto re-roll N times (new seeds) -> escalated to human -> approved', async () => {
  const graph = {
    nodes: [
      node('gen', 'image.generate', {
        prompt: 'cat',
        model_id: 'Tongyi-MAI/Z-Image-Turbo',
        aspect: '1:1',
        long_edge: '1024',
        num_images: 1,
        seed: 1,
      }),
      node('qc', 'quality.check', { mode: 'technical', onFail: 'retry', maxRetries: 2, minEdge: 99999, timeoutHours: 0 }),
      node('out', 'output.save', { name: 'x' }),
    ],
    edges: [edge('gen', 'image', 'qc', 'value'), edge('qc', 'value', 'out', 'media')],
  };
  const id = await createTask({ projectId, graph: graph as any, title: 't', source: 'test', userId });
  await until(() => states(id).qc?.review?.status === 'waiting');
  const st = states(id);
  assert.equal(st.qc.attempts, 2, 'should auto re-roll twice');
  const imgs = get<{ c: number }>("SELECT COUNT(*) AS c FROM assets WHERE task_id = ? AND kind = 'image'", id)!.c;
  assert.equal(imgs, 3, '1 original + 2 re-rolls = 3 images');
  const seed = JSON.parse(task(id).graph_json).nodes.find((n: any) => n.id === 'gen').data.params.seed;
  assert.notEqual(seed, 1, 'seed changed after re-roll');
  assert.ok(await submitReview(id, 'qc', { decision: 'approve' }));
  await until(() => task(id).status === 'succeeded');
});

test('human review rejected -> task fails (English by default, Chinese for a zh account)', async () => {
  const graph = {
    nodes: [
      node('text', 'input.text', { text: 'hello' }),
      node('rv', 'human.review', { instructions: 'check', allowEdit: true, timeoutHours: 0 }),
    ],
    edges: [edge('text', 'text', 'rv', 'value')],
  };
  const id = await createTask({ projectId, graph: graph as any, title: 't2', source: 'test', userId });
  await until(() => states(id).rv?.review?.status === 'waiting');
  assert.ok(await submitReview(id, 'rv', { decision: 'reject', comment: 'no good' }));
  await until(() => task(id).status === 'failed');
  assert.match(task(id).error, /Rejected by reviewer: no good/);
  const zid = await createTask({ projectId: zhProjectId, graph: graph as any, title: 't2z', source: 'test', userId: zhUserId });
  await until(() => states(zid).rv?.review?.status === 'waiting');
  assert.ok(await submitReview(zid, 'rv', { decision: 'reject', comment: '不行' }));
  await until(() => task(zid).status === 'failed');
  assert.match(task(zid).error, /人工驳回：不行/);
});

test('reseedGraph only changes nodes that have a seed', async () => {
  const g = { nodes: [node('a', 'image.generate', { seed: 1 }), node('b', 'input.text', { text: 'x' })], edges: [] } as any;
  const r = reseedGraph(g);
  assert.notEqual(r.nodes[0].data.params.seed, 1);
  assert.equal(r.nodes[1].data.params.text, 'x');
  assert.equal(g.nodes[0].data.params.seed, 1, 'the original graph is not modified');
});

test('batch curation: keep 1, delete the rest (files + records), fully emptied tasks removed; image thumbnails can be generated', async () => {
  const graph = {
    nodes: [
      node('gen', 'image.generate', {
        prompt: 'dog',
        model_id: 'Tongyi-MAI/Z-Image-Turbo',
        aspect: '1:1',
        long_edge: '1024',
        num_images: 1,
        seed: 7,
      }),
      node('out', 'output.save', { name: 'd' }),
    ],
    edges: [edge('gen', 'image', 'out', 'media')],
  };
  const batchId = uid();
  const ids = await Promise.all(
    [0, 1, 2].map(() => createTask({ projectId, graph: reseedGraph(graph as any), title: 'b', source: 'test', userId, batchId })),
  );
  await until(() => ids.every((id) => task(id).status === 'succeeded'), 60_000);
  const assets = ids.map((id) => get<any>("SELECT * FROM assets WHERE task_id = ? AND kind = 'image'", id));
  assert.equal(get<{ c: number }>('SELECT COUNT(*) AS c FROM tasks WHERE batch_id = ?', batchId)!.c, 3);
  const thumb = await ensureThumb(assets[0]);
  assert.ok(thumb && fs.existsSync(thumb) && fs.statSync(thumb).size > 0, 'thumbnail generated');
  const r = await curate(projectId, [assets[0].id], [assets[1].id, assets[2].id]);
  assert.equal(r.deleted, 2);
  assert.equal(r.tasksRemoved, 2);
  assert.ok(!fs.existsSync(assets[1].file_path), 'discarded files deleted');
  assert.ok(fs.existsSync(assets[0].file_path), 'kept file still exists');
  assert.equal(get<any>('SELECT favorite FROM assets WHERE id = ?', assets[0].id).favorite, 1);
  assert.equal(task(ids[1]), undefined);
});

test('upscale nodes: generate -> image upscale ×2 / video upscale ×2 (demo-mode ffmpeg)', async () => {
  const graph = {
    nodes: [
      node('img', 'image.generate', {
        prompt: 'sr',
        model_id: 'Tongyi-MAI/Z-Image-Turbo',
        aspect: '1:1',
        long_edge: '1024',
        num_images: 1,
        seed: 3,
      }),
      node('up', 'image.upscale', { size: '2048', model: 'swinir-l-x4' }),
      node('vid', 'video.generate', { prompt: 'sr video', task: 'auto', duration: 4, aspect_ratio: '16:9', seed: 5 }),
      node('vup', 'video.upscale', { size: 'x2' }),
    ],
    edges: [edge('img', 'image', 'up', 'image'), edge('vid', 'video', 'vup', 'video')],
  };
  const id = await createTask({ projectId, graph: graph as any, title: 'sr', source: 'test', userId });
  await until(() => ['succeeded', 'failed'].includes(task(id).status), 120_000);
  assert.equal(task(id).status, 'succeeded', task(id).error);
  const st = states(id);
  const src = get<any>('SELECT meta_json FROM assets WHERE id = ?', st.img.outputs.image.assetId);
  const up = get<any>('SELECT meta_json, kind FROM assets WHERE id = ?', st.up.outputs.image.assetId);
  assert.equal(Math.max(JSON.parse(up.meta_json).width, JSON.parse(up.meta_json).height), 2048, 'target long edge 2048');
  assert.equal(JSON.parse(up.meta_json).upscale.model, 'swinir-l-x4');
  const v = get<any>('SELECT meta_json, kind FROM assets WHERE id = ?', st.vup.outputs.video.assetId);
  const vsrc = get<any>('SELECT meta_json FROM assets WHERE id = ?', st.vid.outputs.video.assetId);
  assert.equal(v.kind, 'video');
  assert.equal(JSON.parse(v.meta_json).height, JSON.parse(vsrc.meta_json).height * 2);
});

test('thumbs-down reasons -> injected into the matching skill prompt; thumbs-up and unrelated reasons are not', async () => {
  const mk = (module: string) => {
    const id = uid();
    run(
      "INSERT INTO tasks (id, project_id, title, source, module, status, progress, graph_json, node_states_json, provider, created_by, created_at) VALUES (?, ?, 't', 'test', ?, 'succeeded', 1, '{\"nodes\":[],\"edges\":[]}', '{}', '{}', ?, ?)",
      id,
      projectId,
      module,
      userId,
      now(),
    );
    return get<any>('SELECT * FROM tasks WHERE id = ?', id);
  };
  assert.equal(await lessonsBlock('image'), '', 'no thumbs-down leaves the prompt unchanged');
  await setFeedback(mk('image'), userId, {
    rating: 'down',
    reasons: ['text_wrong', 'blurry', 'bogus'],
    comment: 'the sign text is misspelled',
  });
  await setFeedback(mk('image'), userId, { rating: 'down', reasons: ['text_wrong'] });
  await setFeedback(mk('image'), userId, { rating: 'up' });
  const p = await prompts.imagePrompt('convenience store on a rainy night');
  assert.match(p, /quote the exact wording.*\(Wrong text, 2×\)/s);
  assert.doesNotMatch(p, /Blurry/, 'image-quality reasons are only counted, not injected');
  assert.equal(await lessonsBlock('video'), '', 'other modules are unaffected');
  const sum = await feedbackSummary('image', { userId, admin: true });
  assert.equal(sum.up, 1);
  assert.equal(sum.down, 2);
  assert.equal(sum.reasons[0].id, 'text_wrong');
  assert.equal(
    sum.reasons.find((r) => r.id === 'bogus'),
    undefined,
    'unknown reasons are filtered out',
  );
  assert.equal(sum.recent[0].comment === 'the sign text is misspelled' || sum.recent[1].comment === 'the sign text is misspelled', true);
  // Music: pronunciation issues go to "AI lyrics", style issues to "AI style"
  await setFeedback(mk('music'), userId, { rating: 'down', reasons: ['pronunciation', 'style_off'] });
  assert.match(await prompts.lyricsPrompt({ theme: 'x', language: 'zh', structure: 'Verse' }), /ambiguous-pronunciation/);
  assert.match(await prompts.stylePrompt('x'), /1–2 core genres/);
  assert.doesNotMatch(await prompts.stylePrompt('x'), /ambiguous-pronunciation/);
  // Clearing the rating
  const t = mk('video');
  await setFeedback(t, userId, { rating: 'down', reasons: ['motion'] });
  assert.match(await lessonsBlock('video'), /physically plausible/);
  await setFeedback(t, userId, { rating: null });
  assert.equal(await lessonsBlock('video'), '');
});

test.after(() => db.close());
