// The isolated renderer browser: sandbox on, no internet, no metadata endpoint, no local files.
// Run: npm run browser (once), then npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { browserEnv, WRAPPER } from '../browser.mjs';

Object.assign(process.env, browserEnv());

const PROBE = `<!doctype html><script>
window.__probe = (async () => {
  const r = {};
  const tryFetch = async (k, u) => { try { const x = await fetch(u, { mode: 'no-cors', cache: 'no-store' }); r[k] = 'reached:' + x.type; } catch (e) { r[k] = 'blocked'; } };
  await tryFetch('internet', 'https://example.com/');
  await tryFetch('metadata', 'http://169.254.169.254/latest/meta-data/');
  await tryFetch('file', 'file:///etc/hosts');
  await tryFetch('otherLoopback', 'http://127.0.0.1:' + OTHER_PORT + '/secret');
  r.image = await new Promise((ok) => { const i = new Image(); i.onload = () => ok('reached'); i.onerror = () => ok('blocked'); i.src = 'https://www.example.com/favicon.ico'; });
  return r;
})();
</script>`;

function serve(handler) {
  return new Promise((resolve) => {
    const s = http.createServer(handler).listen(0, '127.0.0.1', () => resolve(s));
  });
}

test('renderer browser is sandboxed and cannot reach the network', async (t) => {
  const other = await serve((_, res) => res.end('secret from another local service'));
  const otherPort = other.address().port;
  const site = await serve((_, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(PROBE.replace('OTHER_PORT', String(otherPort)));
  });
  // Deliberately ask for a weaker browser: the wrapper must drop these flags.
  const browser = await puppeteer.launch({ executablePath: WRAPPER, args: ['--no-sandbox', '--disable-web-security'], headless: true });
  t.after(async () => {
    await browser.close();
    site.close();
    other.close();
  });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${site.address().port}/`);
  const r = await page.evaluate(() => window.__probe);
  console.log('probe results:', r);
  assert.equal(r.internet, 'blocked');
  assert.equal(r.metadata, 'blocked');
  assert.equal(r.file, 'blocked');
  assert.equal(r.image, 'blocked');
  // Known gap (documented): other loopback services are reachable unless the page is blocked by the static scan.
  t.diagnostic(`other loopback service: ${r.otherLoopback}`);

  // Sandbox: no process of this browser runs with --no-sandbox / --disable-web-security
  const pid = browser.process().pid;
  const procs = execFileSync('ps', ['-axo', 'pid,ppid,command']).toString().split('\n');
  const tree = new Set([String(pid)]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const l of procs) {
      const [p, pp] = l.trim().split(/\s+/);
      if (tree.has(pp) && !tree.has(p)) {
        tree.add(p);
        grew = true;
      }
    }
  }
  const mine = procs.filter((l) => tree.has(l.trim().split(/\s+/)[0]));
  assert.ok(
    mine.some((l) => l.includes(path.basename(process.env.MOTION_REAL_BROWSER))),
    'browser processes found',
  );
  for (const l of mine) {
    assert.doesNotMatch(l, /--no-sandbox|--disable-web-security/, l.slice(0, 200));
  }
  t.diagnostic(`checked ${mine.length} browser processes, renderers: ${mine.filter((l) => /--type=renderer/.test(l)).length}`);
});
