import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { scan } from '../scan.mjs';

test('trusted directories are skipped only at their project path', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'motion-scan-skip-'));
  fs.mkdirSync(path.join(d, 'src/kit/x'), { recursive: true });
  fs.mkdirSync(path.join(d, 'src/scenes/01/kit'), { recursive: true });
  fs.writeFileSync(path.join(d, 'src/kit/x/a.ts'), 'performance.now()');
  fs.writeFileSync(path.join(d, 'src/scenes/01/kit/b.ts'), "fetch('/x')");
  const found = scan(d, { skipPaths: ['src/kit'] });
  assert.deepEqual(
    found.map((f) => f.file),
    ['src/scenes/01/kit/b.ts'],
  );
  fs.rmSync(d, { recursive: true });
});

test('violations are found', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'motion-scan-'));
  const bad = {
    'a.js': "fetch('/x')",
    'b.html': '<img src="https://evil.example/x.png">',
    'c.tsx': 'const m = await import(name)',
    'd.js': 'window.open("x")',
    'e.html': '<iframe src="x"></iframe>',
    'f.js': 'const r = Math.random()',
    'g.js': 'setTimeout(() => {}, 10)',
    'h.js': 'new Function("return 1")',
    'remotion.config.ts': 'export {}',
  };
  for (const [f, s] of Object.entries(bad)) fs.writeFileSync(path.join(d, f), s);
  fs.symlinkSync('/etc', path.join(d, 'link'));
  const rules = new Set(scan(d).map((x) => x.rule));
  for (const r of [
    'network-api',
    'external-url',
    'dynamic-import',
    'navigation',
    'iframe',
    'nondeterministic',
    'eval',
    'forbidden-file',
    'symlink',
  ])
    assert.ok(rules.has(r), `missing ${r}: ${[...rules]}`);
  // allowed: relative dynamic import, SVG namespace
  fs.rmSync(d, { recursive: true });
  const ok = fs.mkdtempSync(path.join(os.tmpdir(), 'motion-scan-ok-'));
  fs.writeFileSync(path.join(ok, 'x.tsx'), "const m = import('./part');\nconst ns = 'http://www.w3.org/2000/svg';");
  assert.deepEqual(scan(ok), []);
  fs.rmSync(ok, { recursive: true });
});
