/** Reuse across runs: unchanged paid steps keep an earlier run's result; a changed setting or upstream input makes them again */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import type { WorkflowGraph } from '@kiloframe/shared';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-reuse-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { run, now } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { fingerprints, reusable } = await import('../src/reuse.ts');

run(
  'INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
  'u1',
  'reuse',
  'x',
  'user',
  now(),
  now(),
);
run(
  'INSERT INTO projects (id, owner_id, name, description, cover_color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  'p1',
  'u1',
  'P',
  '',
  '#000',
  now(),
  now(),
);

// A narration line -> voice-over, a picture -> AI shot, a song; then a local compose step
const film = (narration: string, shotPrompt: string): WorkflowGraph =>
  ({
    nodes: [
      { id: 'line', type: 'input.text', position: { x: 0, y: 0 }, data: { params: { text: narration } } },
      { id: 'voice', type: 'audio.tts', position: { x: 0, y: 0 }, data: { params: { voice: 'a' } } },
      { id: 'shot', type: 'video.generate', position: { x: 0, y: 0 }, data: { params: { prompt: shotPrompt, seed: 7 } } },
      { id: 'song', type: 'music.generate', position: { x: 0, y: 0 }, data: { params: { style: 'calm', note: 'like @{line}' } } },
      { id: 'cut', type: 'edit.compose', position: { x: 0, y: 0 }, data: { params: { tail: 2 } } },
    ],
    edges: [
      { id: 'e1', source: 'line', sourceHandle: 'text', target: 'voice', targetHandle: 'text' },
      { id: 'e2', source: 'voice', sourceHandle: 'audio', target: 'cut', targetHandle: 'audio' },
      { id: 'e3', source: 'shot', sourceHandle: 'video', target: 'cut', targetHandle: 'video' },
    ],
  }) as WorkflowGraph;

function addRun(id: string, graph: WorkflowGraph, at: number, ok: string[]) {
  const states: Record<string, unknown> = {};
  for (const n of graph.nodes) {
    if (!ok.includes(n.id)) {
      states[n.id] = { status: 'failed', error: 'x' };
      continue;
    }
    const assetId = `${id}-${n.id}`;
    run(
      "INSERT INTO assets (id, project_id, task_id, node_id, kind, name, created_at) VALUES (?, 'p1', ?, ?, 'video', ?, ?)",
      assetId,
      id,
      n.id,
      n.id,
      at,
    );
    states[n.id] = { status: 'succeeded', outputs: { out: { assetId, kind: 'video' } } };
  }
  run(
    `INSERT INTO tasks (id, project_id, workflow_id, title, source, module, status, progress, graph_json, node_states_json, created_by, created_at)
     VALUES (?, 'p1', 'w1', 'film', 'agent', 'video', 'succeeded', 1, ?, ?, 'u1', ?)`,
    id,
    JSON.stringify(graph),
    JSON.stringify(states),
    at,
  );
}

test('fingerprints: same settings in any key order match; a changed upstream input changes the steps after it', async () => {
  const a = fingerprints(film('hello', 'river'));
  const b = fingerprints(film('hello', 'river'));
  const g = film('hello', 'river');
  g.nodes[2].data.params = { seed: 7, prompt: 'river' };
  assert.equal(fingerprints(g).get('shot'), a.get('shot'));
  assert.deepEqual([...a], [...b]);
  const c = fingerprints(film('hello again', 'river'));
  assert.notEqual(c.get('voice'), a.get('voice'), 'narration changed -> voice-over changes');
  assert.notEqual(c.get('song'), a.get('song'), 'the song refers to @{line} -> changes with it');
  assert.equal(c.get('shot'), a.get('shot'), 'the shot does not depend on the narration');
});

test('reusable: keeps unchanged paid steps (from a failed run too), remakes changed ones and those asked for', async () => {
  addRun('t1', film('hello', 'river'), 1000, ['line', 'voice', 'shot', 'song', 'cut']);
  // A later run that failed after its voice-over was made with new narration
  addRun('t2', film('hello again', 'river'), 2000, ['line', 'voice']);

  const r = await reusable('p1', 'w1', film('hello again', 'river'));
  assert.deepEqual(Object.keys(r.states).sort(), ['shot', 'voice']);
  assert.equal(r.from.voice, 't2', 'the newest matching result wins');
  assert.equal(r.from.shot, 't1');
  assert.equal(r.states.shot.status, 'succeeded');
  assert.equal(r.states.shot.reusedFrom, 't1');
  assert.ok(!r.states.song, 'song refers to the changed narration');
  assert.ok(!r.states.cut && !r.states.line, 'local steps run again');

  assert.ok(!(await reusable('p1', 'w1', film('hello again', 'river'), ['shot'])).states.shot, 'regenerate makes it again');
  assert.ok(!(await reusable('p1', 'w1', film('hello again', 'sea'))).states.shot, 'a changed prompt makes it again');

  run("DELETE FROM assets WHERE id = 't1-shot'");
  assert.ok(!(await reusable('p1', 'w1', film('hello again', 'river'))).states.shot, 'a deleted result is not reused');
});

test('instance time on one endpoint is charged once across steps waiting at the same time', async () => {
  const { unchargedSeconds } = await import('../src/tasks.ts');
  const t = Date.now() - 3600_000;
  const s = (x: number) => t + x * 1000;
  // Four AI shots queued together for 100 s, finishing one after another: one instance, 100 s in all
  const shots = [
    await unchargedSeconds('ep', s(0), s(40)),
    await unchargedSeconds('ep', s(0), s(70)),
    await unchargedSeconds('ep', s(0), s(90)),
    await unchargedSeconds('ep', s(0), s(100)),
  ];
  assert.deepEqual(shots, [40, 30, 20, 10]);
  // A step that finished earlier than a longer one started it: only its own time
  assert.equal(await unchargedSeconds('ep2', s(10), s(20)), 10);
  assert.equal(await unchargedSeconds('ep2', s(0), s(30)), 20, 'the 10 s already charged are not charged again');
  // Another endpoint is its own instance
  assert.equal(await unchargedSeconds('ep3', s(0), s(100)), 100);
});
