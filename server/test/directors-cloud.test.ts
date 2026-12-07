/**
 * Cloud mode (KILOFRAME_MODE=cloud): director personas live in the blob store under p/<projectId>/workspace/, the prefix
 * an AgentCore session restores its working directory from, never on the API's own disk. S3 is an in-memory fake; no
 * AWS call is made.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeS3 } from './fake-s3.ts';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-directors-cloud-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
process.env.KILOFRAME_MODE = 'cloud';
process.env.KILOFRAME_BUCKET = 'test-bucket';
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { setRepo, repo } = await import('../src/repo/index.ts');
setRepo(new (await import('../src/repo/sqlite.ts')).SqliteRepo());
await repo.init();
const { run, now } = await import('../src/db.ts');
const { localBlobs, setBlobStore } = await import('../src/blob.ts');
const { S3BlobStore } = await import('../src/blob-s3.ts');
const s3 = new FakeS3('test-bucket');
setBlobStore(new S3BlobStore({ bucket: s3.bucket, client: s3, cache: localBlobs }));
const { saveDirector, listDirectors, directorOf, deleteDirector } = await import('../src/directors.ts');
const { WORKSPACES_DIR } = await import('../src/config.ts');

run(
  "INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES ('u1', 'u1', 'x', 'user', 0, ?, ?)",
  now(),
  now(),
);
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'u1', 'P', ?, ?)", now(), now());

test('director personas are stored in the S3 workspace prefix, listed and deleted from there', async () => {
  const d = await saveDirector('p1', { name: 'Wes Anderson style', content: '# Wes Anderson\n\n- Symmetrical framing\n' });
  const key = 'media/p/p1/workspace/.claude/skills/wes-anderson-style/SKILL.md';
  assert.match(s3.objects.get(key)!.body.toString(), /^---\nname: "Wes Anderson style"\ndescription: [\s\S]*Symmetrical framing/);
  assert.equal(d.relPath, path.join('.claude', 'skills', 'wes-anderson-style', 'SKILL.md'));
  // Nothing in the local agent workspace (a Lambda's disk is not the agent's)
  assert.equal(fs.existsSync(path.join(WORKSPACES_DIR, 'p1', '.claude')), false);

  // Another instance (an empty cache) sees what is in S3, including a persona the agent session saved there
  s3.putRaw('media/p/p1/workspace/.claude/skills/kurosawa/SKILL.md', '---\nname: Kurosawa\ndescription: d\n---\nRain');
  s3.putRaw('media/p/p1/workspace/.claude/skills/notes.md', 'not a persona');
  fs.rmSync(path.join(TEST_DATA, 'assets'), { recursive: true, force: true });
  assert.deepEqual((await listDirectors('p1')).map((x) => x.slug).sort(), ['kurosawa', 'wes-anderson-style']);
  assert.equal((await directorOf('p1', 'kurosawa'))?.name, 'Kurosawa');
  assert.equal(await directorOf('p1', '../../etc'), null);
  assert.deepEqual(await listDirectors('p2'), []);

  s3.putRaw('media/p/p1/workspace/.claude/skills/kurosawa/ref.md', 'extra file in the folder');
  assert.ok(await deleteDirector('p1', 'kurosawa'));
  assert.equal(
    [...s3.objects.keys()].some((k) => k.includes('/kurosawa/')),
    false,
  );
  assert.equal(await deleteDirector('p1', 'kurosawa'), false);
  assert.deepEqual(
    (await listDirectors('p1')).map((x) => x.slug),
    ['wes-anderson-style'],
  );
});
