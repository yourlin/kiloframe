// A link added as material (a blog post, an online doc): fetched once and reduced to its main text, so the agent works
// from the content itself. Only public http(s) addresses: hosts resolving to this machine or a private network are
// refused (every redirect hop is checked), the body is capped, and only HTML / plain text is read.
import dns from 'node:dns/promises';
import net from 'node:net';
import { Readability } from '@mozilla/readability';
import { parseHTML } from 'linkedom';

const MAX_BYTES = 5 * 1024 * 1024;
const MAX_CHARS = 60_000;
const TIMEOUT_MS = 20_000;

function privateIp(ip: string) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return (
      a === 10 ||
      a === 127 ||
      a === 0 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v.startsWith('::ffff:')) return privateIp(v.slice(7));
  return v === '::1' || v === '::' || v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe80') || v.startsWith('ff');
}

async function checkPublic(u: URL) {
  if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('only http(s) links');
  const host = u.hostname.replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal'))
    throw new Error('this address is on this machine or a private network');
  const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true })).map((r) => r.address);
  if (!ips.length || ips.some(privateIp)) throw new Error('this address is on this machine or a private network');
}

async function readCapped(res: Response) {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > MAX_BYTES) {
      await reader.cancel();
      break;
    }
    chunks.push(value);
  }
  const buf = Buffer.concat(chunks);
  const charset = /charset=([\w-]+)/i.exec(res.headers.get('content-type') ?? '')?.[1];
  try {
    return new TextDecoder(charset || 'utf-8').decode(buf);
  } catch {
    return new TextDecoder('utf-8').decode(buf);
  }
}

const tidy = (s: string) =>
  s
    .replace(/\r/g, '')
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/** The page's title and main text */
export async function fetchPageText(raw: string): Promise<{ url: string; title: string; text: string; truncated: boolean }> {
  let u = new URL(raw.trim());
  let res: Response | null = null;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);
  try {
    for (let hop = 0; hop < 5; hop++) {
      await checkPublic(u);
      res = await fetch(u, {
        redirect: 'manual',
        signal: ac.signal,
        headers: { 'user-agent': 'Mozilla/5.0 (compatible; StudioReader/1.0)', accept: 'text/html,text/plain;q=0.9,*/*;q=0.5' },
      });
      const loc = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
      if (!loc) break;
      u = new URL(loc, u);
      res = null;
    }
    if (!res) throw new Error('too many redirects');
    if (!res.ok) throw new Error(`the page answered ${res.status}`);
    const type = (res.headers.get('content-type') ?? '').toLowerCase();
    const body = await readCapped(res);
    let title = u.hostname;
    let text = '';
    if (type.includes('html') || /^\s*</.test(body)) {
      const { document } = parseHTML(body);
      title = document.querySelector('title')?.textContent?.trim() || title;
      const art = new Readability(document as unknown as ConstructorParameters<typeof Readability>[0]).parse();
      text = art?.textContent ? tidy(art.textContent) : tidy(document.body?.textContent ?? '');
      if (art?.title) title = art.title.trim();
    } else if (type.startsWith('text/') || type.includes('json') || type.includes('markdown')) {
      text = tidy(body);
    } else throw new Error(`cannot read this kind of file (${type || 'unknown'})`);
    if (!text) throw new Error('no readable text on this page');
    return { url: u.toString(), title: title.slice(0, 200), text: text.slice(0, MAX_CHARS), truncated: text.length > MAX_CHARS };
  } finally {
    clearTimeout(timer);
  }
}
