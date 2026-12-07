/**
 * Cloud blob store (S3BlobStore) and the repository's S3 spill store, against an in-memory S3: object keys under
 * media/, the local cache (paths keyOf maps back, ETag checks, eviction), Content-Type by extension, the 1-day tag
 * of exports, download URLs. No AWS call is made.
 *   pnpm --filter server test
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeS3 } from './fake-s3.ts';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-blob-s3-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { LocalBlobStore } = await import('../src/blob.ts');
const { S3BlobStore, EXPIRE_TAGGING } = await import('../src/blob-s3.ts');
const { S3SpillStore } = await import('../src/repo/spill-s3.ts');
const { ASSETS_DIR, USERS_DIR } = await import('../src/config.ts');

const make = (maxCacheBytes?: number) => {
  const s3 = new FakeS3();
  const cache = new LocalBlobStore();
  return { s3, cache, store: new S3BlobStore({ bucket: s3.bucket, client: s3, cache, maxCacheBytes }) };
};

test('put / putFile: objects under media/<key>, Content-Type by extension, exports tagged to expire after a day', async () => {
  const { s3, store } = make();
  await store.put('p/p1/t1/a.png', Buffer.from('png'));
  assert.equal(s3.objects.get('media/p/p1/t1/a.png')?.body.toString(), 'png');
  assert.equal(s3.objects.get('media/p/p1/t1/a.png')?.contentType, 'image/png');
  assert.equal(s3.objects.get('media/p/p1/t1/a.png')?.tagging, undefined);
  // The cached copy is the path the key maps back to
  assert.equal(fs.readFileSync(path.join(ASSETS_DIR, 'p1', 't1', 'a.png'), 'utf8'), 'png');
  assert.equal(store.keyOf(path.join(ASSETS_DIR, 'p1', 't1', 'a.png')), 'p/p1/t1/a.png');

  const zip = path.join(TEST_DATA, 'draft.zip');
  fs.writeFileSync(zip, 'zipzip');
  await store.putFile('p/p1/exports/t1-1.zip', zip, { link: true });
  const exp = s3.objects.get('media/p/p1/exports/t1-1.zip')!;
  assert.equal(exp.body.toString(), 'zipzip');
  assert.equal(exp.tagging, EXPIRE_TAGGING);
  assert.equal(decodeURIComponent(EXPIRE_TAGGING), 'kiloframe:expire=1d');
  assert.equal(exp.contentType, 'application/octet-stream');

  await store.put('u/u1/covers/c.json', '{}');
  assert.equal(s3.objects.get('media/u/u1/covers/c.json')?.tagging, undefined);
  await assert.rejects(store.put('p/p1/../x', 'x'), /invalid key/);
});

test('stat / exists / delete read S3, not the local disk', async () => {
  const { s3, store } = make();
  assert.equal(await store.exists('p/p1/none.mp4'), false);
  assert.equal(await store.stat('p/p1/none.mp4'), null);
  s3.putRaw('media/p/p1/v.mp4', '0123456789');
  assert.deepEqual(await store.stat('p/p1/v.mp4'), { size: 10, mtimeMs: s3.objects.get('media/p/p1/v.mp4')!.lastModified.getTime() });
  assert.equal(await store.exists('p/p1/v.mp4'), true);
  await store.localPath('p/p1/v.mp4');
  await store.delete('p/p1/v.mp4');
  assert.equal(s3.objects.has('media/p/p1/v.mp4'), false);
  assert.equal(fs.existsSync(path.join(ASSETS_DIR, 'p1', 'v.mp4')), false, 'the cached copy goes too');
  await store.delete('p/p1/v.mp4'); // no error when already gone
});

test('localPath downloads once, keeps the copy while the ETag matches, downloads again when the object changes', async () => {
  const { s3, store } = make();
  s3.putRaw('media/u/u1/characters/c1/x.png', 'one');
  const f = await store.localPath('u/u1/characters/c1/x.png');
  assert.equal(f, path.join(USERS_DIR, 'u1', 'characters', 'c1', 'x.png'));
  assert.equal(fs.readFileSync(f, 'utf8'), 'one');
  const gets = () => s3.calls.filter((c) => c.op === 'GetObject').length;
  const before = gets();
  await Promise.all([store.localPath('u/u1/characters/c1/x.png'), store.localPath('u/u1/characters/c1/x.png')]);
  assert.equal(gets(), before, 'served from the cache');
  s3.putRaw('media/u/u1/characters/c1/x.png', 'two!'); // another instance replaced it
  assert.equal(fs.readFileSync(await store.localPath('u/u1/characters/c1/x.png'), 'utf8'), 'two!');
  assert.equal(gets(), before + 1);
  // What this instance wrote is cached as written: no download back
  await store.put('p/p2/w.png', 'mine');
  await store.localPath('p/p2/w.png');
  assert.equal(gets(), before + 1);
  await assert.rejects(store.localPath('p/p2/missing.png'), (e: any) => e.statusCode === 404);
});

test('the cache keeps at most maxCacheBytes of objects, least recently used first out', async () => {
  const { s3, store } = make(25);
  for (const n of ['a', 'b', 'c']) s3.putRaw(`media/p/p3/${n}.png`, n.repeat(10));
  const file = (n: string) => path.join(ASSETS_DIR, 'p3', `${n}.png`);
  await store.localPath('p/p3/a.png');
  await store.localPath('p/p3/b.png');
  await store.localPath('p/p3/a.png'); // a is now the most recently used
  await store.localPath('p/p3/c.png');
  assert.equal(fs.existsSync(file('b')), false, 'b went first');
  assert.equal(fs.existsSync(file('a')), true);
  assert.equal(fs.existsSync(file('c')), true);
  assert.ok(store.cacheBytes <= 25, String(store.cacheBytes));
});

test('list: keys under a folder prefix from every ListObjectsV2 page, without the media/ prefix', async () => {
  const { s3, store } = make();
  s3.pageSize = 2;
  for (const k of ['p/p1/ws/a.md', 'p/p1/ws/b/c.md', 'p/p1/ws/d.md', 'p/p1/wsx/e.md', 'p/p2/ws/f.md']) s3.putRaw(`media/${k}`, k);
  const got = await store.list('p/p1/ws/');
  assert.deepEqual(
    got.map((e) => e.key),
    ['p/p1/ws/a.md', 'p/p1/ws/b/c.md', 'p/p1/ws/d.md'],
  );
  assert.equal(got[0].size, 'p/p1/ws/a.md'.length);
  assert.equal(got[0].mtimeMs, s3.objects.get('media/p/p1/ws/a.md')!.lastModified.getTime());
  assert.equal(s3.calls.filter((c) => c.op === 'ListObjectsV2').length, 2);
  await assert.rejects(store.list('p/p1/ws'), /invalid key prefix/);
});

test('url: the same /media/<key>; a download asks S3 for the saved file name', () => {
  const { store } = make();
  assert.equal(store.url('p/p1/t1/clip 1%.mp4'), '/media/p/p1/t1/clip%201%25.mp4');
  const u = new URL(store.url('p/p1/a.mp4', { download: 'My clip.mp4' }), 'https://x.test');
  assert.equal(u.pathname, '/media/p/p1/a.mp4');
  assert.equal(u.searchParams.get('response-content-disposition'), "attachment; filename*=UTF-8''My%20clip.mp4");
  assert.deepEqual([...u.searchParams.keys()], ['response-content-disposition']);
});

test('S3 spill store: repo/ keys only, missing reads as undefined', async () => {
  const s3 = new FakeS3('spill-bucket');
  const spill = new S3SpillStore('spill-bucket', s3);
  await spill.put('repo/TASK%23t1/TASK/graph_json', '{"big":true}');
  assert.equal(await spill.get('repo/TASK%23t1/TASK/graph_json'), '{"big":true}');
  assert.equal(await spill.get('repo/TASK%23t2/TASK/graph_json'), undefined);
  await spill.delete('repo/TASK%23t1/TASK/graph_json');
  assert.equal(s3.objects.size, 0);
  await assert.rejects(spill.put('media/p/p1/x', 'x'), /not a repository spill key/);
});
