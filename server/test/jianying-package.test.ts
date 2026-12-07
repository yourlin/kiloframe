/**
 * JianYing draft packages: the draft is written into a scratch folder (jianying-pro is stubbed here: it is not installed
 * on test machines), its paths are made relative to the draft folder, the folder is zipped and stored as
 * p/<projectId>/exports/<taskId>-<time>.zip, and the zip is downloadable by the project owner and admins only.
 * Whether JianYing opens the unzipped draft is checked by hand on a computer with JianYing (see the PR).
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import test from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import multipart from '@fastify/multipart';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-jy-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { run, now } = await import('../src/db.ts');
await (await import('../src/repo/index.ts')).repo.init();
const { createSession } = await import('../src/auth.ts');
const { ASSETS_DIR } = await import('../src/config.ts');
const { rewriteDraftPaths, zipDir, packageDraft, jianyingDraftsDir } = await import('../src/jianying.ts');
const { registerRoutes } = await import('../src/routes.ts');
type DraftSpec = import('../src/jianying.ts').DraftSpec;
type DraftWriter = import('../src/jianying.ts').DraftWriter;

const user = (id: string, role = 'user') =>
  run(
    'INSERT INTO users (id, username, password_hash, role, must_change_password, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)',
    id,
    id,
    'x',
    role,
    now(),
    now(),
  );
user('owner');
user('other');
user('boss', 'admin');
run("INSERT INTO projects (id, owner_id, name, created_at, updated_at) VALUES ('p1', 'owner', 'P', ?, ?)", now(), now());

// A finished work with one video (no film node: the draft is that one clip)
const film = path.join(ASSETS_DIR, 'p1', 't1', 'n1', 'film.mp4');
fs.mkdirSync(path.dirname(film), { recursive: true });
fs.writeFileSync(film, Buffer.from('fake mp4 bytes'));
run(
  "INSERT INTO tasks (id, project_id, title, source, status, graph_json, node_states_json, created_at) VALUES ('t1', 'p1', '片子', 'workflow', 'succeeded', ?, '{}', ?)",
  JSON.stringify({ nodes: [], edges: [] }),
  now(),
);
run(
  "INSERT INTO assets (id, project_id, task_id, node_id, kind, name, file_path, mime, size, meta_json, created_at) VALUES ('a1', 'p1', 't1', 'n1', 'video', 'Film', ?, 'video/mp4', 14, ?, ?)",
  film,
  JSON.stringify({ seconds: 3, width: 1280, height: 720 }),
  now(),
);

const JY_CACHE = '/Users/someone/Movies/JianyingPro/User Data/Cache/effect/7416258989467374091/2a50';
/**
 * Writes what jianying-pro writes (checked against a real run of export_draft.py): draft_info.json with absolute paths
 * to the copies in materials/<md5>.<ext>, draft_meta_info.json, the .skill.json copies, a non-JSON draft_settings.
 * The first clip is "left outside" (jianying-pro's copy failed), as its fallback does.
 */
const calls: { spec: DraftSpec; draftsRoot?: string }[] = [];
const stubWriter: DraftWriter = async (spec, opts = {}) => {
  calls.push({ spec, draftsRoot: opts.draftsRoot });
  const root = opts.draftsRoot ?? path.join(TEST_DATA, 'jianying-drafts');
  const dir = path.join(root, spec.name);
  fs.mkdirSync(path.join(dir, 'materials'), { recursive: true });
  const stage = (f: string) => {
    const to = path.join(dir, 'materials', crypto.createHash('md5').update(f).digest('hex') + path.extname(f));
    fs.copyFileSync(f, to);
    return to;
  };
  const videos = spec.clips.map((c, i) => ({ id: `v${i}`, material_name: path.basename(c), type: 'video', path: i === 0 ? c : stage(c) }));
  const content = {
    materials: {
      videos,
      audios: spec.bgm ? [{ id: 'm', name: 'bgm', type: 'extract_music', path: stage(spec.bgm) }] : [],
      effects: [{ id: 'e', path: JY_CACHE }],
      texts: [{ id: 't', content: '/not a path, just text' }],
    },
  };
  fs.writeFileSync(path.join(dir, 'draft_info.json'), JSON.stringify(content));
  fs.writeFileSync(path.join(dir, 'draft_info.skill.json'), JSON.stringify(content));
  const meta = { draft_fold_path: dir, draft_root_path: root, draft_name: spec.name, draft_materials: [{ type: 0, value: [] }] };
  fs.writeFileSync(path.join(dir, 'draft_meta_info.json'), JSON.stringify(meta));
  fs.writeFileSync(path.join(dir, 'draft_settings'), `[General]\nroot=${root}\n`);
  return { name: spec.name, dir, seconds: 3, vip: [] };
};

/** Entries of a stored (method 0) zip, read from its central directory; CRCs checked */
function readZip(buf: Buffer) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd >= 0, 'end of central directory');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const out = new Map<string, Buffer>();
  for (let i = 0; i < count; i++) {
    assert.equal(buf.readUInt32LE(p), 0x02014b50);
    assert.equal(buf.readUInt16LE(p + 8) & 0x0800, 0x0800, 'UTF-8 names');
    assert.equal(buf.readUInt16LE(p + 10), 0, 'stored');
    const crc = buf.readUInt32LE(p + 16);
    const size = buf.readUInt32LE(p + 24);
    const nameLen = buf.readUInt16LE(p + 28);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString('utf8');
    assert.equal(buf.readUInt32LE(local), 0x04034b50);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    assert.equal(zlib.crc32(data) >>> 0, crc, `crc of ${name}`);
    out.set(name, data);
    p += 46 + nameLen + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}

const spec = (name: string): DraftSpec => ({
  name,
  width: 1280,
  height: 720,
  clips: [film, film],
  transition: 'cut',
  transitionSeconds: 0.5,
  keepAudio: true,
  bgm: film,
  bgmVolume: 1,
  bgmOffset: 0,
  fadeOut: 0,
  subtitles: [],
});

test('paths: inside the draft become relative, the folder path is cleared, a source left outside is copied in', async () => {
  const root = fs.mkdtempSync(path.join(TEST_DATA, 'drafts-'));
  const r = await stubWriter(spec('草稿 A'), { draftsRoot: root });
  const res = rewriteDraftPaths(r.dir, [film]);
  assert.equal(res.copied, 1);
  for (const f of ['draft_info.json', 'draft_info.skill.json']) {
    const c = JSON.parse(fs.readFileSync(path.join(r.dir, f), 'utf8'));
    for (const v of c.materials.videos) {
      assert.match(v.path, /^materials\/[0-9a-f]{32}\.mp4$/, f);
      assert.ok(fs.existsSync(path.join(r.dir, v.path)), `${v.path} is in the draft`);
    }
    assert.match(c.materials.audios[0].path, /^materials\//);
    assert.equal(c.materials.effects[0].path, JY_CACHE, "JianYing's own cache paths are left alone");
    assert.equal(c.materials.texts[0].content, '/not a path, just text');
  }
  const meta = JSON.parse(fs.readFileSync(path.join(r.dir, 'draft_meta_info.json'), 'utf8'));
  assert.equal(meta.draft_fold_path, '');
  assert.equal(meta.draft_root_path, '');
  assert.equal(meta.draft_name, '草稿 A');
  // nothing in a JSON file still points at the scratch folder
  for (const f of fs.readdirSync(r.dir).filter((x) => x.endsWith('.json')))
    assert.ok(!fs.readFileSync(path.join(r.dir, f), 'utf8').includes(root), f);
  // a path that is not one of the work's files is never copied in
  const other = path.join(TEST_DATA, 'secret.txt');
  fs.writeFileSync(other, 'secret');
  fs.writeFileSync(path.join(r.dir, 'extra.json'), JSON.stringify({ path: other }));
  rewriteDraftPaths(r.dir, [film]);
  assert.equal(JSON.parse(fs.readFileSync(path.join(r.dir, 'extra.json'), 'utf8')).path, other);
});

test('zip: one top folder named after the draft, every file, stored with UTF-8 names', async () => {
  const dir = fs.mkdtempSync(path.join(TEST_DATA, 'zipme-'));
  fs.mkdirSync(path.join(dir, 'materials'));
  fs.writeFileSync(path.join(dir, 'draft_info.json'), '{"a":1}');
  fs.writeFileSync(path.join(dir, 'materials', '镜头.mp4'), crypto.randomBytes(3 << 20)); // spans read buffers
  fs.writeFileSync(path.join(dir, 'empty'), '');
  const out = path.join(TEST_DATA, 'out.zip');
  await zipDir(dir, out, '我的草稿/');
  const z = readZip(fs.readFileSync(out));
  assert.deepEqual([...z.keys()].sort(), ['我的草稿/draft_info.json', '我的草稿/empty', '我的草稿/materials/镜头.mp4']);
  assert.ok(z.get('我的草稿/materials/镜头.mp4')!.equals(fs.readFileSync(path.join(dir, 'materials', '镜头.mp4'))));
  assert.equal(z.get('我的草稿/draft_info.json')!.toString(), '{"a":1}');
});

test('packageDraft: stored as p/<project>/exports/<task>-<time>.zip, scratch removed, day-old packages pruned', async () => {
  const exportsDir = path.join(ASSETS_DIR, 'p1', 'exports');
  fs.mkdirSync(exportsDir, { recursive: true });
  const old = path.join(exportsDir, 't0-20000101T000000.zip');
  fs.writeFileSync(old, 'old');
  const past = new Date(Date.now() - 2 * 24 * 3600_000);
  fs.utimesSync(old, past, past);
  const tmpBefore = fs.readdirSync(path.join(TEST_DATA, 'tmp')).filter((f) => f.startsWith('jy-pack-'));
  const r = await packageDraft(spec('打包 v1'), { projectId: 'p1', taskId: 't1' }, stubWriter);
  assert.match(r.key, /^p\/p1\/exports\/t1-\d{8}T\d{6}\.zip$/);
  assert.equal(r.url, `/media/${r.key.split('/').map(encodeURIComponent).join('/')}?download=${encodeURIComponent('打包 v1.zip')}`);
  assert.equal(r.dir, '打包 v1', 'no server path in the result');
  const zip = path.join(ASSETS_DIR, ...r.key.slice(2).split('/'));
  const z = readZip(fs.readFileSync(zip));
  const info = JSON.parse(z.get('打包 v1/draft_info.json')!.toString());
  for (const v of info.materials.videos) assert.ok(z.has(`打包 v1/${v.path}`), `${v.path} is in the zip`);
  assert.ok(z.has('打包 v1/draft_meta_info.json') && z.has('打包 v1/draft_settings'));
  assert.ok(!fs.existsSync(old), 'a package older than a day is removed');
  assert.deepEqual(
    fs.readdirSync(path.join(TEST_DATA, 'tmp')).filter((f) => f.startsWith('jy-pack-')),
    tmpBefore,
    'scratch folder removed',
  );
});

test('route: package when there is no JianYing here or when asked; download for the owner and admins only', async () => {
  let draftsDir: string | null = null;
  const app = Fastify();
  await app.register(cookie);
  await app.register(multipart);
  await registerRoutes(app, { jianying: { available: () => true, draftsDir: () => draftsDir, writeDraft: stubWriter } });
  const as = async (who: string) => ({ cookie: `kf_sid=${await createSession(who)}` });

  assert.deepEqual((await app.inject({ url: '/api/jianying', headers: await as('owner') })).json(), {
    available: true,
    local: false,
    package: true,
  });
  calls.length = 0;
  const res = await app.inject({ method: 'POST', url: '/api/tasks/t1/jianying', headers: await as('owner'), payload: {} });
  assert.equal(res.statusCode, 200, res.body);
  const body = res.json();
  assert.equal(body.mode, 'package');
  assert.equal(body.clips, 1);
  assert.ok(calls[0].draftsRoot, 'written into a scratch folder');
  assert.match(body.url, /^\/media\/p\/p1\/exports\/t1-/);

  const dl = await app.inject({ url: body.url, headers: await as('owner') });
  assert.equal(dl.statusCode, 200);
  assert.match(String(dl.headers['content-disposition']), /attachment/);
  assert.ok(readZip(dl.rawPayload).size > 0);
  assert.equal((await app.inject({ url: body.url, headers: await as('boss') })).statusCode, 200, 'admin');
  assert.equal((await app.inject({ url: body.url, headers: await as('other') })).statusCode, 404, 'another user');
  assert.equal((await app.inject({ url: body.url })).statusCode, 401, 'signed out');
  assert.equal(
    (await app.inject({ method: 'POST', url: '/api/tasks/t1/jianying', headers: await as('other'), payload: {} })).statusCode,
    404,
  );

  // JianYing on this machine: straight into its drafts folder, unless a package is asked for
  draftsDir = path.join(TEST_DATA, 'jianying-drafts');
  fs.mkdirSync(draftsDir, { recursive: true });
  calls.length = 0;
  const local = await app.inject({ method: 'POST', url: '/api/tasks/t1/jianying', headers: await as('owner'), payload: {} });
  assert.equal(local.json().mode, 'local', local.body);
  assert.equal(calls[0].draftsRoot, undefined);
  const asked = await app.inject({ method: 'POST', url: '/api/tasks/t1/jianying', headers: await as('owner'), payload: { package: true } });
  assert.equal(asked.json().mode, 'package', asked.body);
  await app.close();
});

test('drafts folder: the one set or found on this machine, null when it does not exist', async () => {
  process.env.KILOFRAME_JIANYING_DRAFTS_DIR = path.join(TEST_DATA, 'missing');
  assert.equal(jianyingDraftsDir(), null);
  process.env.KILOFRAME_JIANYING_DRAFTS_DIR = TEST_DATA;
  assert.equal(jianyingDraftsDir(), TEST_DATA);
  delete process.env.KILOFRAME_JIANYING_DRAFTS_DIR;
});

test('route: unavailable when jianying-pro is not installed', async () => {
  const app = Fastify();
  await app.register(cookie);
  await registerRoutes(app, { jianying: { available: () => false, draftsDir: () => null, writeDraft: stubWriter } });
  const h = { cookie: `kf_sid=${await createSession('owner')}` };
  assert.equal((await app.inject({ url: '/api/jianying', headers: h })).json().available, false);
  const r = await app.inject({ method: 'POST', url: '/api/tasks/t1/jianying', headers: h, payload: {} });
  assert.equal(r.statusCode, 400);
  assert.equal(r.json().error, 'jianying_unavailable');
  await app.close();
});
