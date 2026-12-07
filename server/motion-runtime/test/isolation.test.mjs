/* global window */
// The render browser: sandbox on; no internet, metadata endpoint, local files, or OTHER local services (Studio);
// only the launching process's own loopback server. Run in data/motion-runtime (see server/src/cli/motion-test.ts).
import '../guard.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const WRAPPER = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'chrome-wrapper.sh');

const PROBE = `<!doctype html><script>
window.__probe = (async () => {
  const r = {};
  const tryFetch = async (k, u) => { try { const x = await fetch(u, { mode: 'no-cors', cache: 'no-store' }); r[k] = 'reached:' + x.type; } catch (e) { r[k] = 'blocked'; } };
  await tryFetch('own', '/ping');
  await tryFetch('internet', 'https://example.com/');
  await tryFetch('internetHttp', 'http://example.com/');
  await tryFetch('metadata', 'http://169.254.169.254/latest/meta-data/');
  await tryFetch('file', 'file:///etc/hosts');
  await tryFetch('otherLoopback', 'http://127.0.0.1:OTHER_PORT/secret');
  await tryFetch('otherLocalhost', 'http://localhost:OTHER_PORT/secret');
  r.ws = await new Promise((ok) => { try { const w = new WebSocket('ws://127.0.0.1:OTHER_PORT/'); w.onopen = () => ok('reached'); w.onerror = () => ok('blocked'); } catch { ok('blocked'); } });
  r.image = await new Promise((ok) => { const i = new Image(); i.onload = () => ok('reached'); i.onerror = () => ok('blocked'); i.src = 'https://www.example.com/favicon.ico'; });
  return r;
})();
</script>`;

/** "Another local service" (like Studio): a separate process, so this process's guard does not allow its port */
function otherService() {
  return new Promise((resolve) => {
    const p = spawn(
      process.execPath,
      [
        '-e',
        `let hits=0;require('http').createServer((q,s)=>{if(q.url==='/hits'){s.end(String(hits));return}hits++;s.end('secret')}).listen(0,'127.0.0.1',function(){console.log(this.address().port)})`,
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] },
    );
    p.stdout.once('data', (d) => resolve({ port: Number(String(d).trim()), proc: p }));
  });
}

test('render browser: sandboxed, only its own loopback server is reachable', async (t) => {
  const other = await otherService();
  const site = await new Promise((resolve) => {
    const s = http
      .createServer((req, res) => {
        if (req.url === '/ping') return res.end('pong');
        res.setHeader('content-type', 'text/html');
        res.end(PROBE.replaceAll('OTHER_PORT', String(other.port)));
      })
      .listen(0, '127.0.0.1', () => resolve(s));
  });
  // Deliberately ask for a weaker browser: the wrapper must drop these flags
  const browser = await puppeteer.launch({ executablePath: WRAPPER, args: ['--no-sandbox', '--disable-web-security'], headless: true });
  t.after(async () => {
    await browser.close();
    site.close();
    other.proc.kill();
  });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${site.address().port}/`);
  const r = await page.evaluate(() => window.__probe);
  t.diagnostic(`probe: ${JSON.stringify(r)}`);
  assert.match(r.own, /^reached/);
  for (const k of ['internet', 'internetHttp', 'metadata', 'file', 'otherLoopback', 'otherLocalhost', 'ws', 'image'])
    assert.equal(r[k], 'blocked', k);
  const hits = await (await fetch(`http://127.0.0.1:${other.port}/hits`)).text();
  assert.equal(hits, '0', 'no request reached the other local service');

  // Sandbox: no process of this browser runs with --no-sandbox / --disable-web-security
  const pid = browser.process().pid;
  const procs = execFileSync('ps', ['-axo', 'pid,ppid,command']).toString().split('\n');
  const tree = new Set([String(pid)]);
  for (let grew = true; grew;) {
    grew = false;
    for (const l of procs) {
      const [p, pp] = l.trim().split(/\s+/);
      if (tree.has(pp) && !tree.has(p)) grew = tree.add(p) && true;
    }
  }
  const mine = procs.filter((l) => tree.has(l.trim().split(/\s+/)[0]));
  assert.ok(mine.length > 1, 'browser processes found');
  for (const l of mine) assert.doesNotMatch(l, /--no-sandbox|--disable-web-security/, l.slice(0, 200));
  assert.ok(
    mine.some((l) => l.includes('--proxy-bypass-list=<-loopback>')),
    'loopback goes through the guard',
  );
});
