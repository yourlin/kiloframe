// Fonts for code-generated scenes. Scenes never depend on the fonts installed on the machine (an English-language
// Linux server has no Chinese font): every family a scene or its style kit names is shipped into the project and
// registered with @font-face, and Noto Sans SC is always shipped as the last fallback.
//  - Catalog: server/motion-fonts/catalog.json — free fonts that may be embedded in videos (SIL OFL), pinned
//    download URLs + sha256. Downloaded by the server (never by the sandboxed browser) on first use into
//    data/motion-fonts/, verified, then reused.
//  - User fonts: data/motion-fonts-user/*.ttf|otf|woff|woff2, family from the font's name table (or the file name).
//    The user is responsible for the licence.
//  - Linux: a fontconfig file (data/motion-fonts/fonts.conf) puts the shipped CJK fonts first for the generic families,
//    so text that names no font (or only "sans-serif") still finds Chinese glyphs.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { DATA_DIR, ROOT_DIR } from '../config.ts';
import { runProc, sha256 } from './runtime.ts';

export const CATALOG_FILE = path.join(ROOT_DIR, 'server', 'motion-fonts', 'catalog.json');
export const FONTS_DIR = path.join(DATA_DIR, 'motion-fonts');
export const USER_FONTS_DIR = path.join(DATA_DIR, 'motion-fonts-user');

export interface FontEntry {
  id: string;
  family: string;
  aliases: string[];
  name: string;
  tags: string[];
  use: string;
  lang: string[];
  /** CSS font-weight: "400" or a variable range "100 900" */
  weight: string;
  style: 'normal' | 'italic' | 'oblique';
  format: 'truetype' | 'opentype' | 'woff' | 'woff2';
  url?: string;
  sha256: string;
  bytes?: number;
  archive?: { type: 'zip'; member: string; sha256: string };
  license: { name: string; url?: string };
  source?: string;
  default?: 'sans' | 'serif';
  /** User font: absolute path of the file */
  file?: string;
  user?: boolean;
}

const EXT: Record<FontEntry['format'], string> = { truetype: 'ttf', opentype: 'otf', woff: 'woff', woff2: 'woff2' };
const FORMAT_OF: Record<string, FontEntry['format']> = { '.ttf': 'truetype', '.otf': 'opentype', '.woff': 'woff', '.woff2': 'woff2' };

let catalog: FontEntry[] | null = null;
export function catalogFonts(): FontEntry[] {
  catalog ??= (JSON.parse(fs.readFileSync(CATALOG_FILE, 'utf8')).fonts as FontEntry[]).map((f) => ({ ...f, aliases: f.aliases ?? [] }));
  return catalog;
}

// ---------------- User fonts ----------------
/** Family name from an sfnt (TTF / OTF) name table: typographic family (16) first, then family (1) */
export function sfntFamily(buf: Buffer): string | null {
  try {
    const tag = buf.toString('latin1', 0, 4);
    if (tag !== '\0\x01\0\0' && tag !== 'OTTO' && tag !== 'true') return null;
    const n = buf.readUInt16BE(4);
    for (let i = 0; i < n; i++) {
      const rec = 12 + i * 16;
      if (buf.toString('latin1', rec, rec + 4) !== 'name') continue;
      const off = buf.readUInt32BE(rec + 8);
      const count = buf.readUInt16BE(off + 2);
      const strings = off + buf.readUInt16BE(off + 4);
      const found: Record<number, string> = {};
      for (let j = 0; j < count; j++) {
        const r = off + 6 + j * 12;
        const [platform, , lang, id, len, so] = [0, 2, 4, 6, 8, 10].map((k) => buf.readUInt16BE(r + k));
        if (id !== 1 && id !== 16) continue;
        const s = buf.subarray(strings + so, strings + so + len);
        // Windows / Unicode platforms are UTF-16BE; prefer English (0x409) names
        const text = platform === 3 || platform === 0 ? Buffer.from(s).swap16().toString('utf16le') : s.toString('latin1');
        if (!found[id] || lang === 0x409) found[id] = text;
      }
      return (found[16] || found[1] || '').trim() || null;
    }
  } catch {
    /* not a readable sfnt */
  }
  return null;
}

let userCache: { key: string; list: FontEntry[] } | null = null;
export function userFonts(): FontEntry[] {
  if (!fs.existsSync(USER_FONTS_DIR)) return [];
  const files = fs
    .readdirSync(USER_FONTS_DIR)
    .filter((f) => FORMAT_OF[path.extname(f).toLowerCase()] && !f.startsWith('.'))
    .sort();
  const key = files.map((f) => `${f}:${fs.statSync(path.join(USER_FONTS_DIR, f)).mtimeMs}`).join('|');
  if (userCache?.key === key) return userCache.list;
  const list = files.map((f): FontEntry => {
    const file = path.join(USER_FONTS_DIR, f);
    const buf = fs.readFileSync(file);
    const family = sfntFamily(buf) ?? path.basename(f, path.extname(f)).replace(/[-_]+/g, ' ');
    const id = `u-${path
      .basename(f, path.extname(f))
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40)}`;
    return {
      id,
      family,
      aliases: [],
      name: family,
      tags: ['用户字体'],
      use: '用户自己放进 data/motion-fonts-user 的字体',
      lang: [],
      weight: '400',
      style: 'normal',
      format: FORMAT_OF[path.extname(f).toLowerCase()],
      sha256: sha256(buf),
      bytes: buf.length,
      license: { name: '用户提供，请自行确认授权（商用、嵌入视频）' },
      file,
      user: true,
    };
  });
  userCache = { key, list };
  return list;
}

export const allFonts = () => [...catalogFonts(), ...userFonts()];
const fileName = (f: FontEntry) => `${f.id}.${EXT[f.format]}`;
const localPath = (f: FontEntry) => f.file ?? path.join(FONTS_DIR, fileName(f));
export const isDownloaded = (f: FontEntry) => fs.existsSync(localPath(f));

/** Agent-facing list (list_fonts) */
export function fontList() {
  return allFonts().map((f) => ({
    family: f.family,
    name: f.name,
    aliases: f.aliases,
    tags: f.tags,
    use: f.use,
    lang: f.lang,
    weight: f.weight,
    style: f.style,
    license: f.license.name,
    ...(f.default ? { default: f.default } : {}),
    ...(f.user ? { user: true } : {}),
  }));
}

// ---------------- Which fonts a scene uses ----------------
const WORD_CHAR = /[A-Za-z0-9_-]/;
/** `n` occurs in `text` with no word character (A-Z a-z 0-9 _ -) right before or after it */
function hasWord(text: string, n: string) {
  for (let i = text.indexOf(n); i >= 0; i = i < text.length ? text.indexOf(n, i + 1) : -1) {
    const before = i > 0 ? text[i - 1] : '';
    const after = text[i + n.length] ?? '';
    if (!WORD_CHAR.test(before) && !WORD_CHAR.test(after)) return true;
  }
  return false;
}
/** Families named anywhere in the scene / kit text (exact case, not part of a longer word), plus the default sans */
export function fontsUsed(texts: string[]): FontEntry[] {
  const all = allFonts();
  const text = texts.join('\n');
  const used = all.filter((f) =>
    [f.family, ...f.aliases].some((n) => ([...n].some((c) => c.charCodeAt(0) > 127) ? text.includes(n) : hasWord(text, n))),
  );
  const sans = all.find((f) => f.default === 'sans');
  if (sans && !used.includes(sans)) used.push(sans);
  return used;
}

/** Cache-key part: which font files a render ships */
export const fontsHash = (list: FontEntry[]) => list.map((f) => `${f.id}:${f.sha256}`).join('|');

// ---------------- Download ----------------
/** One entry of a zip archive (stored or deflated) */
export function zipMember(zip: Buffer, name: string): Buffer {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65_557); i--)
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  if (eocd < 0) throw new Error('not a zip file');
  const count = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error('bad zip directory');
    const method = zip.readUInt16LE(p + 10);
    const size = zip.readUInt32LE(p + 20);
    const nameLen = zip.readUInt16LE(p + 28);
    const extra = zip.readUInt16LE(p + 30);
    const comment = zip.readUInt16LE(p + 32);
    const local = zip.readUInt32LE(p + 42);
    const entry = zip.toString('utf8', p + 46, p + 46 + nameLen);
    if (entry === name) {
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const data = zip.subarray(start, start + size);
      if (method === 0) return Buffer.from(data);
      if (method === 8) return zlib.inflateRawSync(data);
      throw new Error(`unsupported zip method ${method}`);
    }
    p += 46 + nameLen + extra + comment;
  }
  throw new Error(`${name} not in the archive`);
}

// ---------------- Progress (shown in the UI) ----------------
export interface FontProgress {
  id: string;
  name: string;
  total: number;
  received: number;
  status: 'queued' | 'downloading' | 'done' | 'failed';
  error?: string;
}
const progress = new Map<string, FontProgress>();
function progressOf(f: FontEntry): FontProgress {
  let p = progress.get(f.id);
  if (!p) {
    p = { id: f.id, name: f.name, total: f.bytes ?? 0, received: 0, status: 'queued' };
    progress.set(f.id, p);
  }
  return p;
}
/** Download state of the catalog fonts for the resource indicator */
export function fontDownloads() {
  const list = catalogFonts().map((f) =>
    isDownloaded(f)
      ? { id: f.id, name: f.name, total: f.bytes ?? 0, received: f.bytes ?? 0, status: 'done' as const }
      : (progress.get(f.id) ?? { id: f.id, name: f.name, total: f.bytes ?? 0, received: 0, status: 'queued' as const }),
  );
  const total = list.reduce((a, x) => a + x.total, 0);
  const received = list.reduce((a, x) => a + Math.min(x.received, x.total || x.received), 0);
  return {
    total,
    received,
    done: list.filter((x) => x.status === 'done').length,
    count: list.length,
    active: list.some((x) => x.status === 'downloading') || (prefetching && list.some((x) => x.status === 'queued')),
    failed: list.filter((x) => x.status === 'failed').map((x) => ({ name: x.name, error: x.error })),
    current: list.find((x) => x.status === 'downloading')?.name ?? null,
  };
}

let prefetching = false;
/**
 * Background download of the whole catalog at startup (two at a time, missing ones only), so renders never wait for a
 * font and nothing is stored in the source tree. Failures are logged and retried on first use.
 */
export function prefetchFonts(log: (m: string) => void = (m) => console.log(`[fonts] ${m}`)) {
  if (prefetching) return;
  const missing = catalogFonts().filter((f) => !isDownloaded(f));
  if (!missing.length) return;
  prefetching = true;
  for (const f of missing) progressOf(f);
  let next = 0;
  const worker = async () => {
    while (next < missing.length) {
      const f = missing[next++];
      await ensureFonts([f], () => {}).catch((e) => log(`${f.name}: ${(e as Error).message}`));
    }
  };
  log(`downloading ${missing.length} font(s) in the background`);
  void Promise.all([worker(), worker()]).finally(() => {
    prefetching = false;
    log('fonts ready');
  });
}

const downloads = new Map<string, Promise<void>>();
async function download(f: FontEntry, log: (m: string) => void) {
  if (!f.url) throw new Error(`Font ${f.family} has no download URL`);
  log(`Downloading font ${f.name} (${Math.round((f.bytes ?? 0) / 1e6)} MB, first time only)…`);
  const prog = progressOf(f);
  prog.status = 'downloading';
  let r: Response;
  try {
    r = await fetch(f.url, { redirect: 'follow', signal: AbortSignal.timeout(600_000) });
  } catch (e) {
    prog.status = 'failed';
    prog.error = (e as Error).message;
    throw new Error(`Cannot download font ${f.family} from ${f.url}: ${(e as Error).message}`, { cause: e });
  }
  if (!r.ok || !r.body) {
    prog.status = 'failed';
    prog.error = `HTTP ${r.status}`;
    throw new Error(`Downloading font ${f.family} failed: HTTP ${r.status} (${f.url})`);
  }
  prog.total = Number(r.headers.get('content-length')) || prog.total;
  const chunks: Buffer[] = [];
  const reader = r.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(Buffer.from(value));
    prog.received += value.byteLength;
  }
  const buf = Buffer.concat(chunks);
  if (sha256(buf) !== f.sha256) {
    prog.status = 'failed';
    prog.error = 'checksum mismatch';
  }
  if (sha256(buf) !== f.sha256)
    throw new Error(
      `Font ${f.family}: checksum mismatch for ${f.url} (expected ${f.sha256.slice(0, 12)}…, got ${sha256(buf).slice(0, 12)}…)`,
    );
  const data = f.archive ? zipMember(buf, f.archive.member) : buf;
  if (f.archive && sha256(data) !== f.archive.sha256) throw new Error(`Font ${f.family}: checksum mismatch for ${f.archive.member}`);
  fs.mkdirSync(FONTS_DIR, { recursive: true });
  const dst = localPath(f);
  const tmp = `${dst}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, dst);
  prog.status = 'done';
  prog.received = prog.total;
}

/** Make sure the font files exist locally (downloads the missing catalog ones, verified) */
export async function ensureFonts(list: FontEntry[], log: (m: string) => void = () => {}) {
  await Promise.all(
    list
      .filter((f) => !isDownloaded(f))
      .map((f) => {
        if (f.user) throw new Error(`User font file missing: ${f.file}`);
        let p = downloads.get(f.id);
        if (!p) {
          p = download(f, log).finally(() => downloads.delete(f.id));
          downloads.set(f.id, p);
        }
        return p;
      }),
  );
  writeFontconfig();
}

// ---------------- Subsetting (HTML scenes) ----------------
// HyperFrames inlines local fonts into a single HTML file and drops files over 5 MB, which is every CJK font. HTML
// scenes therefore get subsets with just the characters the scene can show (its code, data and captions, plus ASCII
// and CJK punctuation), made with fontTools in its own venv and cached by font + text.
const SUBSET_DIR = path.join(FONTS_DIR, 'subset');
const VENV = path.join(DATA_DIR, 'fonts-venv');
const PY = path.join(VENV, 'bin', 'python');
const REQUIREMENTS = path.join(ROOT_DIR, 'server', 'motion-fonts', 'requirements.txt');
export const INLINE_LIMIT = 4_500_000;
const ALWAYS =
  ' !"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~，。、；：？！“”‘’（）《》〈〉【】「」『』—…·～￥％';
let venv: Promise<string> | null = null;
function ensureFontTools(log: (m: string) => void) {
  venv ??= (async () => {
    const req = fs.readFileSync(REQUIREMENTS, 'utf8');
    const stamp = path.join(VENV, '.requirements');
    if (fs.existsSync(PY) && fs.existsSync(stamp) && fs.readFileSync(stamp, 'utf8') === req) return PY;
    log('Setting up the font subsetter (fontTools, first time only)…');
    if (!fs.existsSync(PY)) await runProc('python3', ['-m', 'venv', VENV], { cwd: DATA_DIR, log });
    await runProc(PY, ['-m', 'pip', 'install', '--quiet', '-r', REQUIREMENTS], { cwd: DATA_DIR, log });
    fs.writeFileSync(stamp, req);
    return PY;
  })().catch((e) => {
    venv = null;
    throw e;
  });
  return venv;
}

/** Characters a scene can show */
export const sceneChars = (texts: string[]) => [...new Set([...ALWAYS, ...texts.join('')])].filter((c) => c >= ' ').join('');

/** A subset of the font with just these characters (TTF; variations and OpenType features kept) */
export async function subsetFont(f: FontEntry, chars: string, log: (m: string) => void = () => {}): Promise<string> {
  const key = sha256(f.sha256 + '\0' + [...chars].sort().join('')).slice(0, 24);
  const out = path.join(SUBSET_DIR, `${f.id}-${key}.ttf`);
  if (fs.existsSync(out)) return out;
  const py = await ensureFontTools(log);
  fs.mkdirSync(SUBSET_DIR, { recursive: true });
  const textFile = `${out}.${process.pid}.txt`;
  const tmp = `${out}.${process.pid}.tmp`;
  fs.writeFileSync(textFile, chars);
  try {
    await runProc(
      py,
      [
        '-I',
        '-m',
        'fontTools.subset',
        localPath(f),
        `--text-file=${textFile}`,
        `--output-file=${tmp}`,
        '--layout-features=*',
        '--no-hinting',
        '--name-IDs=*',
      ],
      { cwd: SUBSET_DIR },
    );
    fs.renameSync(tmp, out);
  } finally {
    fs.rmSync(textFile, { force: true });
    fs.rmSync(tmp, { force: true });
  }
  return out;
}

// ---------------- Install into a project ----------------
export interface ShippedFont {
  family: string;
  file: string;
  format: string;
  weight: string;
  style: string;
}
/** Copy (hard link when possible) the font files into <pub>/fonts and return the @font-face list (aliases included) */
export function installFonts(pub: string, list: FontEntry[], sources: Map<string, string> = new Map()): ShippedFont[] {
  const dir = path.join(pub, 'fonts');
  fs.mkdirSync(dir, { recursive: true });
  const out: ShippedFont[] = [];
  for (const f of list) {
    const src = sources.get(f.id) ?? localPath(f);
    const subset = src !== localPath(f);
    const name = subset ? `${f.id}.ttf` : fileName(f);
    const dst = path.join(dir, name);
    if (!fs.existsSync(dst))
      try {
        fs.linkSync(src, dst);
      } catch {
        fs.copyFileSync(src, dst);
      }
    const format = subset ? 'truetype' : f.format;
    for (const family of [f.family, ...f.aliases]) out.push({ family, file: `fonts/${name}`, format, weight: f.weight, style: f.style });
  }
  return out;
}

// ---------------- Linux fallback (fontconfig) ----------------
export const FONTCONFIG_FILE = path.join(FONTS_DIR, 'fonts.conf');
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/** fonts.conf: the system config, plus our fonts with the shipped CJK families preferred for sans-serif / serif / monospace */
export function writeFontconfig() {
  const cat = catalogFonts();
  const sans = cat.find((f) => f.default === 'sans');
  const serif = cat.find((f) => f.default === 'serif');
  const pref = (generic: string, first: FontEntry | undefined) =>
    // nosemgrep: html-in-template-string -- fontconfig XML file, every interpolated value goes through xml()
    `  <alias binding="strong"><family>${xml(generic)}</family><prefer>${[first, sans]
      .filter((f): f is FontEntry => !!f && isDownloaded(f))
      .map((f) => `<family>${xml(f.family)}</family>`) // nosemgrep: html-in-template-string -- escaped with xml()
      .join('')}</prefer></alias>\n`;
  const conf =
    '<?xml version="1.0"?>\n<!DOCTYPE fontconfig SYSTEM "fonts.dtd">\n<!-- Generated by Kiloframe (code animation fonts) -->\n<fontconfig>\n' +
    '  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>\n' +
    `  <dir>${xml(FONTS_DIR)}</dir>\n` + // nosemgrep: html-in-template-string -- fontconfig XML, path escaped with xml()
    (fs.existsSync(USER_FONTS_DIR) ? `  <dir>${xml(USER_FONTS_DIR)}</dir>\n` : '') + // nosemgrep: html-in-template-string -- fontconfig XML, path escaped with xml()
    `  <cachedir>${xml(path.join(FONTS_DIR, '.fccache'))}</cachedir>\n` + // nosemgrep: html-in-template-string -- fontconfig XML, path escaped with xml()
    pref('sans-serif', sans) +
    pref('serif', serif) +
    pref(
      'monospace',
      cat.find((f) => f.id === 'jetbrains-mono'),
    ) +
    '</fontconfig>\n';
  fs.mkdirSync(FONTS_DIR, { recursive: true });
  if (!fs.existsSync(FONTCONFIG_FILE) || fs.readFileSync(FONTCONFIG_FILE, 'utf8') !== conf) fs.writeFileSync(FONTCONFIG_FILE, conf);
}

/** Environment for the render worker: on Linux, Chrome reads our fontconfig (other platforms ignore it) */
export const fontEnv = (): Record<string, string> =>
  process.platform === 'linux' && fs.existsSync(FONTCONFIG_FILE) ? { FONTCONFIG_FILE } : {};
