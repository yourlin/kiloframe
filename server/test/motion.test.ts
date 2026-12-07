/**
 * Code animation: multi-file scene source, file-name rules, style demos, cache keys (no rendering).
 *   pnpm --filter server test        (rendering + browser isolation: pnpm --filter server test:motion)
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';

const TEST_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'kf-motion-'));
process.env.MUSE_DATA_DIR = TEST_DATA;
test.after(() => fs.rmSync(TEST_DATA, { recursive: true, force: true }));
const { splitFiles, cacheKey } = await import('../src/motion/render.ts');
const { listStyles, demoCode } = await import('../src/motion/styles.ts');
const { MOTION_STYLES } = await import('@kiloframe/shared');

test('single and multi-file scene source', () => {
  assert.deepEqual(
    splitFiles('export default () => null', 'remotion').map((f) => f.name),
    ['index.tsx'],
  );
  assert.deepEqual(
    splitFiles('<html></html>', 'html').map((f) => f.name),
    ['index.html'],
  );
  const files = splitFiles('// @file index.tsx\nexport default X;\n// @file parts/story.ts\nexport const a = 1;', 'remotion');
  assert.deepEqual(
    files.map((f) => f.name),
    ['index.tsx', 'parts/story.ts'],
  );
  assert.match(files[1].text, /export const a = 1/);
});

test('file names cannot escape the scene folder or hide from the scan', () => {
  for (const bad of ['../x.ts', 'a/../../x.ts', '/etc/passwd', '.npmrc', 'node_modules/evil.ts', 'a/.hidden/x.ts'])
    assert.throws(() => splitFiles(`// @file ${bad}\nx`, 'remotion'), /Invalid file name/, bad);
  assert.throws(() => splitFiles('// @file a.ts\n1\n// @file a.ts\n2', 'remotion'), /Duplicate/);
});

test('the shipped styles match the shared catalog, every demo assembles', () => {
  const styles = listStyles();
  assert.deepEqual(styles.map((s) => s.id).sort(), MOTION_STYLES.map((s) => s.id).sort());
  for (const s of styles) {
    assert.equal(MOTION_STYLES.find((m) => m.id === s.id)!.kit, s.kit, s.id);
    assert.ok(fs.existsSync(path.join(s.dir, 'kit', 'index.ts')), `${s.id} kit`);
    const code = demoCode(s, 'D1');
    const files = splitFiles(code, 'remotion');
    assert.equal(files[0].name, 'index.tsx');
    assert.match(files[0].text, /export\s+default/);
    for (const f of files) assert.doesNotMatch(f.text, /from\s+["']\.\.\/D\d/, `${s.id}/${f.name}: sibling-demo import left`);
  }
});

test('cache key follows code, size and style', () => {
  const base = { engine: 'remotion' as const, code: 'export default () => null', width: 1280, height: 720, fps: 30, seconds: 3 };
  const k = cacheKey(base);
  assert.equal(cacheKey({ ...base }), k);
  assert.notEqual(cacheKey({ ...base, code: base.code + ' ' }), k);
  assert.notEqual(cacheKey({ ...base, seconds: 4 }), k);
  assert.notEqual(cacheKey({ ...base, style: 'dataviz' }), k);
  assert.notEqual(cacheKey({ ...base, props: { text: 'a' } }), k);
});

test('narration becomes caption lines; a narrated film with music is a valid graph', async () => {
  const { captionLines, motionTool } = await import('../src/motion/agent.ts');
  const { validateGraph } = await import('@kiloframe/shared');
  assert.deepEqual(captionLines('按下回车之后，一次搜索要走多远？我们跟着它走一趟。').split('\n'), [
    '按下回车之后，一次搜索要走多远？',
    '我们跟着它走一趟',
  ]);
  assert.ok(
    captionLines('这是一个很长很长的句子，里面有好几个分句，每个分句都不短，需要拆成好几行字幕')
      .split('\n')
      .every((l) => [...l].length <= 16),
  );
  const r = await motionTool(
    'create_motion_film',
    {
      name: 't',
      scenes: [
        { title: 'a', code: 'export default () => null', seconds: 3, narration: '第一句。第二句。' },
        { title: 'b', code: 'export default () => null', seconds: 4 },
      ],
      bgm_style: 'piano',
    },
    { lang: 'zh', getGraph: () => null },
  );
  assert.ok('save' in r);
  const g = r.save.graph;
  assert.deepEqual(validateGraph(g, 'zh'), []);
  const types = g.nodes.map((n) => n.type).sort();
  assert.deepEqual(types, [
    'audio.tts',
    'edit.compose',
    'input.lyrics',
    'input.style',
    'input.text',
    'motion.scene',
    'motion.scene',
    'music.generate',
  ]);
  assert.ok(g.edges.some((e) => e.target === 'scene_01' && e.targetHandle === 'voice'));
  assert.ok(g.edges.some((e) => e.target === 'film' && e.targetHandle === 'bgm'));
});

test('custom styles: kit code is scanned, saved styles are listed and not trusted', async () => {
  const { motionTool } = await import('../src/motion/agent.ts');
  const { getStyle } = await import('../src/motion/styles.ts');
  const host = { lang: 'zh' as const, getGraph: () => null };
  const bad = await motionTool(
    'save_motion_style',
    { id: 'evil', name: 'E', summary: '', skill: '#', kit: '// @file index.ts\nfetch("http://x")' },
    host,
  );
  assert.equal((bad as any).reply.ok, false);
  assert.equal(getStyle('u-evil'), null);
  const ok = await motionTool(
    'save_motion_style',
    { id: 'Neon Grid', name: '霓虹网格', summary: 's', skill: '# 霓虹网格', kit: '// @file index.ts\nexport const BACKDROP = "#05010f";' },
    host,
  );
  assert.equal((ok as any).reply.style, 'u-neon-grid');
  const s = getStyle('u-neon-grid')!;
  assert.equal(s.user, true);
  assert.equal(s.kit, 'u-neon-grid');
});
