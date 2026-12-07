/**
 * Code-animation fonts: catalog shape, which fonts a scene ships, zip extraction, user fonts, project install.
 *   (real renders: pnpm --filter server test:fonts)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-fonts-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const {
  catalogFonts,
  fontsUsed,
  zipMember,
  userFonts,
  installFonts,
  fontList,
  sceneChars,
  USER_FONTS_DIR,
  writeFontconfig,
  FONTCONFIG_FILE,
} = await import('../src/motion/fonts.ts');

test('catalog: unique ids, pinned https URLs, sha256, licences, the two defaults', () => {
  const list = catalogFonts();
  assert.ok(list.length >= 12 && list.length <= 60);
  assert.equal(new Set(list.map((f) => f.id)).size, list.length);
  for (const f of list) {
    assert.match(f.id, /^[a-z0-9-]+$/);
    assert.match(f.url!, /^https:\/\//);
    assert.ok(!/\/main\/|\/master\//.test(f.url!), `${f.id}: URL must be pinned`);
    assert.match(f.sha256, /^[0-9a-f]{64}$/);
    assert.match(f.license.name, /Open Font License|Apache License 2.0/);
    assert.ok(f.tags.length && f.use);
    assert.match(f.weight, /^\d{3}( \d{3})?$/);
    if (f.archive) assert.match(f.archive.sha256, /^[0-9a-f]{64}$/);
  }
  assert.equal(list.find((f) => f.default === 'sans')?.family, 'Noto Sans SC');
  assert.equal(list.find((f) => f.default === 'serif')?.family, 'Noto Serif SC');
  // The kits name the CJK families of the system fonts: they land on the shipped Noto fonts
  assert.ok(list.find((f) => f.id === 'noto-sans-sc')!.aliases.includes('Noto Sans CJK SC'));
  assert.ok(list.find((f) => f.id === 'noto-serif-sc')!.aliases.includes('Noto Serif CJK SC'));
});

test('fonts a scene ships: named families and aliases, whole words only, Noto Sans SC always', () => {
  const ids = (t: string) => fontsUsed([t]).map((f) => f.id);
  assert.deepEqual(ids('const x = interpolate(frame, [0, 1], [0, 1]);'), ['noto-sans-sc']);
  assert.deepEqual(ids(`fontFamily: '"Inter", "LXGW WenKai", sans-serif'`).sort(), ['inter', 'lxgw-wenkai', 'noto-sans-sc']);
  assert.deepEqual(ids('font-family: 霞鹜文楷;'), ['lxgw-wenkai', 'noto-sans-sc']);
  assert.deepEqual(ids('"Noto Serif CJK SC", serif'), ['noto-serif-sc', 'noto-sans-sc']);
  assert.ok(!ids('JostleBox').includes('jost'));
});

test('zip member extraction (deflated)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-zip-'));
  const r = spawnSync('python3', [
    '-I',
    '-c',
    'import zipfile,sys;z=zipfile.ZipFile(sys.argv[1],"w",zipfile.ZIP_DEFLATED);z.writestr("a.txt","x"*1000);z.writestr("dir/b.woff2",b"wOF2"+bytes(range(256))*10);z.close()',
    path.join(dir, 't.zip'),
  ]);
  assert.equal(r.status, 0, String(r.stderr));
  const zip = fs.readFileSync(path.join(dir, 't.zip'));
  const b = zipMember(zip, 'dir/b.woff2');
  assert.equal(b.length, 4 + 2560);
  assert.equal(b.toString('latin1', 0, 4), 'wOF2');
  assert.throws(() => zipMember(zip, 'missing'), /not in the archive/);
});

test('user fonts are listed with a user licence note; install writes family + aliases', () => {
  fs.mkdirSync(USER_FONTS_DIR, { recursive: true });
  fs.writeFileSync(path.join(USER_FONTS_DIR, 'My_Brand-Bold.woff2'), Buffer.from('wOF2fake'));
  const u = userFonts();
  assert.equal(u.length, 1);
  assert.equal(u[0].family, 'My Brand Bold');
  assert.match(u[0].license.name, /用户提供/);
  assert.ok(fontList().some((f) => f.family === 'My Brand Bold' && f.user));
  // A scene naming it ships it
  assert.ok(fontsUsed(['font-family: "My Brand Bold"']).some((f) => f.user));
  const pub = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-pub-'));
  const faces = installFonts(pub, u);
  assert.deepEqual(faces, [{ family: 'My Brand Bold', file: `fonts/${u[0].id}.woff2`, format: 'woff2', weight: '400', style: 'normal' }]);
  assert.ok(fs.existsSync(path.join(pub, faces[0].file)));
});

test('scene characters include ASCII, CJK punctuation and the scene text; fontconfig file', () => {
  const c = sceneChars(['落霞与孤鹜齐飞']);
  for (const ch of 'Aa0，。落霞') assert.ok(c.includes(ch), ch);
  writeFontconfig();
  const conf = fs.readFileSync(FONTCONFIG_FILE, 'utf8');
  assert.match(conf, /<include ignore_missing="yes">\/etc\/fonts\/fonts.conf<\/include>/);
  assert.match(conf, /<family>sans-serif<\/family>/);
});
