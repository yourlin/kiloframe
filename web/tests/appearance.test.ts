import { test } from 'node:test';
import assert from 'node:assert/strict';
import { APPEARANCE_KEY, DEFAULT_APPEARANCE, readAppearance, writeAppearance } from '../src/lib/appearance.ts';

test('new and invalid preferences use the requested paper default', () => {
  assert.equal(DEFAULT_APPEARANCE, 'paper');
  for (const value of [null, '', 'dark', 'system', 'unknown', 'paper']) {
    assert.equal(readAppearance({ getItem: () => value }), 'paper');
  }
  assert.equal(readAppearance(), 'paper');
});
test('a deliberate choice of the existing dark theme survives a reload', () => {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
  writeAppearance('cinematic', storage);
  assert.equal(values.get(APPEARANCE_KEY), 'cinematic');
  assert.equal(readAppearance(storage), 'cinematic');
  writeAppearance('paper', storage);
  assert.equal(readAppearance(storage), 'paper');
});
test('restricted or full storage never prevents using the application', () => {
  assert.equal(
    readAppearance({
      getItem: () => {
        throw new Error('Access denied');
      },
    }),
    'paper',
  );
  assert.doesNotThrow(() =>
    writeAppearance('cinematic', {
      setItem: () => {
        throw new Error('Quota exceeded');
      },
    }),
  );
  assert.doesNotThrow(() => writeAppearance('paper'));
});

test('the pre-paint script applies the same theme before React loads', async () => {
  const { readFileSync } = await import('node:fs');
  const { runInNewContext } = await import('node:vm');
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const source = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(source);
  for (const saved of [null, 'paper', 'cinematic', 'invalid']) {
    const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> };
    const meta = { content: '' };
    runInNewContext(source, {
      localStorage: { getItem: () => saved },
      document: { documentElement: root, querySelector: () => meta },
    });
    assert.equal(root.dataset.theme, saved === 'cinematic' ? 'cinematic' : 'paper');
    assert.equal(root.style.colorScheme, saved === 'cinematic' ? 'dark' : 'light');
    assert.equal(meta.content, saved === 'cinematic' ? '#151719' : '#F7F3EC');
  }
  const root = { dataset: {} as Record<string, string>, style: {} as Record<string, string> };
  assert.doesNotThrow(() => runInNewContext(source, { document: { documentElement: root, querySelector: () => ({ content: '' }) } }));
  assert.equal(root.dataset.theme, 'paper');
});
