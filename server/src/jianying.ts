// Export a finished work as a JianYing (剪映) draft through jianying-pro (https://github.com/yourlin/jianying-pro), so it
// can be edited further in JianYing with its own filters, transitions, stickers, text templates and music. Optional:
// available when jianying-pro and its Python are on this machine (KILOFRAME_JIANYING_ROOT / KILOFRAME_JIANYING_PYTHON,
// or the defaults below). The draft is written to JianYing's own drafts folder when this machine has one; otherwise
// (a server, the cloud, or when the user asks) it is packed as a zip to download and unzip into that folder.
// Studio's files are copied into the draft either way.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { repo, json, inProject } from './repo/index.ts';
import { envVar, ROOT_DIR, TMP_DIR } from './config.ts';
import { MODE } from './mode.ts';
import { blobs, localBlobs, readablePath } from './blob.ts';
import { statStored } from './media.ts';
import { readableStored } from './task-outputs.ts';
import { parseCues, type Cue } from './videotools.ts';
import { assetText } from './asset-text.ts';
import type { TaskRow } from './tasks.ts';
import type { WorkflowGraph } from '@kiloframe/shared';

const SCRIPT = path.join(ROOT_DIR, 'server', 'jianying', 'export_draft.py');
const skillRoot = () => envVar('JIANYING_ROOT') ?? path.join(os.homedir(), '.claude', 'skills', 'jianying-pro');
const python = () => envVar('JIANYING_PYTHON') ?? path.join(os.homedir(), '.venvs', 'jianying', 'bin', 'python');

export function jianyingAvailable() {
  return fs.existsSync(path.join(skillRoot(), 'scripts', 'jy_wrapper.py')) && fs.existsSync(python());
}

/**
 * JianYing's drafts folder on this machine (the folders jianying-pro looks in), or null when JianYing is not installed
 * here. Never in cloud mode: the server's disk is not the user's. KILOFRAME_JIANYING_DRAFTS_DIR overrides.
 */
export function jianyingDraftsDir(): string | null {
  if (MODE === 'cloud') return null;
  const set = envVar('JIANYING_DRAFTS_DIR');
  const home = os.homedir();
  const tail = ['JianyingPro', 'User Data', 'Projects', 'com.lveditor.draft'];
  const candidates = set
    ? [set]
    : process.platform === 'darwin'
      ? [
          path.join(home, 'Movies', ...tail),
          path.join(home, 'Library', 'Containers', 'com.lemon.lvpro', 'Data', 'Library', 'Application Support', ...tail),
          path.join(home, 'Library', 'Application Support', ...tail),
        ]
      : process.platform === 'win32' && process.env.LOCALAPPDATA
        ? [path.join(process.env.LOCALAPPDATA, ...tail)]
        : [];
  return candidates.find((d) => fs.existsSync(d) && fs.statSync(d).isDirectory()) ?? null;
}

interface AssetRow {
  id: string;
  project_id: string;
  node_id: string | null;
  kind: string;
  name: string;
  file_path: string | null;
  text_content: string | null;
  meta_json: string;
  created_at: number;
}

export interface DraftSpec {
  name: string;
  width: number;
  height: number;
  clips: string[];
  transition: 'cut' | 'fade';
  transitionSeconds: number;
  keepAudio: boolean;
  bgm?: string;
  bgmVolume: number;
  bgmOffset: number;
  fadeOut: number;
  subtitles: Cue[];
  /** JianYing library items chosen in the export dialog (resource ids) */
  look?: JyLook;
  /** Each scene's narration, for JianYing's own text-to-speech (a text track starting with its clip) */
  narration?: { clip: number; text: string }[];
  /** Mute the clips' own sound (the Studio voice-over) when the narration is to be voiced in JianYing */
  muteVoice?: boolean;
}
export interface JyLook {
  subtitle?: string;
  flower?: string;
  transition?: string;
  filter?: string;
  effect?: string;
  sticker?: string;
}

const fileOf = async (projectId: string, id: unknown) => {
  if (typeof id !== 'string') return undefined;
  const a = inProject(await repo.assets.get(id), projectId);
  return (await readableStored(a?.file_path)) ?? undefined;
};

/** The JianYing timeline for a work: the film's clips, music and subtitles; a single video when there is no film node */
export async function draftSpec(
  t: TaskRow,
  opts: { look?: JyLook; narration?: boolean; muteVoice?: boolean } = {},
): Promise<DraftSpec | null> {
  const assets: AssetRow[] = await repo.assets.listByTask(t.id);
  // The videos still stored (cloud: objects in S3); the draft is written from local files, downloaded when needed
  const videos: AssetRow[] = [];
  for (const a of assets) if (a.kind === 'video' && a.file_path && (await statStored(a.file_path))) videos.push(a);
  if (!videos.length) return null;
  const meta = (a: AssetRow) => json<Record<string, any>>(a.meta_json, {});
  const film = videos.find((a) => meta(a).compose);
  const main = film ?? videos.reduce((x, y) => (Number(meta(y).seconds ?? 0) > Number(meta(x).seconds ?? 0) ? y : x));
  const m = meta(main);
  const graph = json<WorkflowGraph>(t.graph_json, { nodes: [], edges: [] });
  const node = graph.nodes.find((n) => n.id === film?.node_id) ?? graph.nodes.find((n) => n.type === 'edit.compose');
  const p = (node?.data?.params ?? {}) as Record<string, unknown>;
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
  // Version n of the work, and a time so a re-export never overwrites a draft JianYing has already indexed
  const n =
    (t.workflow_id ? await repo.tasks.listByWorkflow(t.workflow_id) : await repo.tasks.listWithoutWorkflow(t.project_id)).findIndex(
      (r) => r.id === t.id,
    ) + 1;
  const d = new Date();
  const stamp = `${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}-${String(d.getHours()).padStart(2, '0')}${String(d.getMinutes()).padStart(2, '0')}`;
  const title =
    (t.label || t.title)
      .replace(/[\\/:*?"<>|\n\r]+/g, ' ')
      .trim()
      .slice(0, 40) || 'Kiloframe';
  const spec: DraftSpec = {
    name: `${title} v${Math.max(1, n)} ${stamp}`,
    width: num(m.width, 1920),
    height: num(m.height, 1080),
    clips: [], // the film's clips, else (below) the main video
    transition: 'cut',
    transitionSeconds: 0.5,
    keepAudio: true,
    bgmVolume: 1,
    bgmOffset: 0,
    fadeOut: 0,
    subtitles: [],
  };
  if (film) {
    const clips = await Promise.all((m.compose.clips as unknown[]).map((id) => fileOf(t.project_id, id)));
    if (clips.length && clips.every(Boolean)) {
      spec.clips = clips as string[];
      spec.transition = p.transition === 'fade' ? 'fade' : 'cut';
      spec.transitionSeconds = num(p.transition_seconds, 0.5);
      spec.keepAudio = m.compose.audio !== 'mute';
      spec.bgm = await fileOf(t.project_id, m.compose.bgm);
      spec.bgmVolume = num(p.bgm_volume, 0.6);
      spec.bgmOffset = Math.max(0, num(p.bgm_offset, 0));
      spec.fadeOut = num(p.fade_out, 1);
      const srt = assets.find((a) => a.kind === 'text' && /\.srt$/i.test(a.name));
      const srtText = srt ? await assetText(srt) : null;
      if (srtText) spec.subtitles = parseCues(srtText, num(m.seconds, 0));
    }
    // A clip that is gone (cleaned up): fall back to the finished film as one clip
    if (opts.narration && spec.clips.length > 1 && node) {
      // Scene i = the node feeding clip_i of the film; its narration = the text of the voice node feeding that scene
      const scenes = graph.edges
        .filter((e) => e.target === node.id && /^clip_\d+$/.test(e.targetHandle ?? ''))
        .sort((a, b) => Number(a.targetHandle!.slice(5)) - Number(b.targetHandle!.slice(5)))
        .map((e) => e.source);
      spec.narration = scenes
        .map((sid, clip) => {
          const v = graph.edges.find((e) => e.target === sid && e.targetHandle === 'voice');
          const vn = v && graph.nodes.find((n) => n.id === v.source);
          const text = String(vn?.data?.params?.text ?? '').trim();
          return text ? { clip, text } : null;
        })
        .filter((x): x is { clip: number; text: string } => !!x);
    }
  }
  if (!spec.clips.length) spec.clips = [await readablePath(main.file_path!)];
  if (opts.look) spec.look = opts.look;
  if (opts.muteVoice) spec.muteVoice = true;
  return spec;
}

export interface DraftResult {
  name: string;
  dir: string;
  seconds: number;
  vip?: unknown[] | null;
}
/** Writes a draft: into JianYing's drafts folder, or into `draftsRoot` when given (a package) */
export type DraftWriter = (spec: DraftSpec, opts?: { draftsRoot?: string }) => Promise<DraftResult>;

/** Write the draft with jianying-pro; resolves with its name and folder */
export const exportDraft: DraftWriter = (spec, opts = {}) => {
  return new Promise((resolve, reject) => {
    const proc = spawn(python(), [SCRIPT], {
      env: {
        ...process.env,
        JY_SKILL_ROOT: skillRoot(),
        PYTHONIOENCODING: 'utf-8',
        ...(opts.draftsRoot ? { JY_DRAFTS_ROOT: opts.draftsRoot } : {}),
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let out = '';
    let err = '';
    proc.stdout.on('data', (b) => (out += b));
    proc.stderr.on('data', (b) => (err = (err + b).slice(-4000)));
    const timer = setTimeout(() => proc.kill('SIGKILL'), 10 * 60_000);
    proc.on('error', (e) => (clearTimeout(timer), reject(e)));
    proc.on('close', () => {
      clearTimeout(timer);
      const line = out.trim().split('\n').pop() ?? '';
      try {
        const r = JSON.parse(line) as DraftResult & { ok: boolean; error?: string };
        if (r.ok) resolve(r);
        else reject(new Error(r.error));
      } catch {
        reject(new Error(err.trim().split('\n').slice(-3).join(' ') || 'jianying-pro exited without a result'));
      }
    });
    proc.stdin.end(JSON.stringify(spec));
  });
};

// ---------------- Draft packages (download, unzip into JianYing's drafts folder) ----------------

const walkFiles = (dir: string, rel = ''): string[] =>
  fs
    .readdirSync(path.join(dir, rel), { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((e) => {
      const r = rel ? `${rel}/${e.name}` : e.name;
      return e.isDirectory() ? walkFiles(dir, r) : e.isFile() ? [r] : [];
    });

/**
 * Make a draft folder movable: every path inside its JSON files that points into the folder becomes relative to it
 * ("materials/<md5>.mp4"), the folder's own path ("draft_fold_path", "draft_root_path") is cleared, and a source file
 * jianying-pro left outside the folder (its copy failed) is copied into materials/ first.
 * Relative, because that is how JianYing 11.7 itself writes the media of a draft (its plaintext template.json, see
 * jianying-pro references/jy11_samples); JianYing may turn them into ##_draftpath_placeholder_<UUID>_## when it saves.
 * shortcut: not yet opened in a real JianYing from a package; if it reports missing media, write the user's own
 * drafts folder as an absolute prefix instead (VectCutAPI's way) — see the PR notes.
 */
export function rewriteDraftPaths(draftDir: string, sources: string[] = []): { files: number; paths: number; copied: number } {
  const dir = path.resolve(draftDir);
  const root = path.dirname(dir);
  const allowed = new Set(sources.map((f) => path.resolve(f)));
  const copies = new Map<string, string>();
  let paths = 0;
  const rel = (abs: string) => path.relative(dir, abs).split(path.sep).join('/');
  const fix = (s: string): string => {
    if (!path.isAbsolute(s)) return s;
    const abs = path.resolve(s);
    if (abs === dir || abs === root) return (paths++, '');
    if (abs.startsWith(dir + path.sep)) return (paths++, rel(abs));
    if (allowed.has(abs) && fs.existsSync(abs)) {
      let to = copies.get(abs);
      if (!to) {
        to = path.join(dir, 'materials', crypto.createHash('md5').update(abs).digest('hex') + path.extname(abs).toLowerCase());
        fs.mkdirSync(path.dirname(to), { recursive: true });
        if (!fs.existsSync(to)) fs.copyFileSync(abs, to);
        copies.set(abs, to);
      }
      return (paths++, rel(to));
    }
    return s;
  };
  const map = (v: unknown): unknown =>
    typeof v === 'string'
      ? fix(v)
      : Array.isArray(v)
        ? v.map(map)
        : v && typeof v === 'object'
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, map(x)]))
          : v;
  let files = 0;
  for (const f of walkFiles(dir).filter((f) => f.endsWith('.json') && !f.startsWith('materials/'))) {
    const file = path.join(dir, f);
    let data: unknown;
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      continue; // not plain JSON: left as written
    }
    const before = paths;
    const out = map(data);
    if (paths !== before) {
      fs.writeFileSync(file, JSON.stringify(out));
      files++;
    }
  }
  return { files, paths, copied: copies.size };
}

/**
 * Zip a folder (stored, no compression: the media is already compressed), names under `prefix`, UTF-8 names.
 * shortcut: no zip64, so a package over 4 GB is refused; add zip64 records if films get that large.
 */
export async function zipDir(dir: string, out: string, prefix = '') {
  const fh = await fs.promises.open(out, 'w');
  const buf = Buffer.allocUnsafe(1 << 20);
  const central: Buffer[] = [];
  let offset = 0;
  let count = 0;
  try {
    for (const rel of walkFiles(dir)) {
      const file = path.join(dir, ...rel.split('/'));
      if (path.resolve(file) === path.resolve(out)) continue;
      const st = fs.statSync(file);
      if (st.size >= 0xffffffff || offset + st.size >= 0xffffffff) throw new Error('the draft is larger than 4 GB');
      const src = await fs.promises.open(file, 'r');
      let crc = 0;
      try {
        for (let pos = 0; ;) {
          const { bytesRead } = await src.read(buf, 0, buf.length, pos);
          if (!bytesRead) break;
          crc = zlib.crc32(buf.subarray(0, bytesRead), crc);
          pos += bytesRead;
        }
        const name = Buffer.from(prefix + rel, 'utf8');
        const d = st.mtime;
        const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
        const date = ((Math.max(1980, d.getFullYear()) - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
        const head = Buffer.alloc(30);
        head.writeUInt32LE(0x04034b50, 0);
        head.writeUInt16LE(20, 4);
        head.writeUInt16LE(0x0800, 6); // UTF-8 names
        head.writeUInt16LE(0, 8); // stored
        head.writeUInt16LE(time, 10);
        head.writeUInt16LE(date, 12);
        head.writeUInt32LE(crc >>> 0, 14);
        head.writeUInt32LE(st.size, 18);
        head.writeUInt32LE(st.size, 22);
        head.writeUInt16LE(name.length, 26);
        await fh.write(Buffer.concat([head, name]));
        for (let pos = 0; ;) {
          const { bytesRead } = await src.read(buf, 0, buf.length, pos);
          if (!bytesRead) break;
          await fh.write(buf.subarray(0, bytesRead));
          pos += bytesRead;
        }
        const c = Buffer.alloc(46);
        c.writeUInt32LE(0x02014b50, 0);
        c.writeUInt16LE(20, 4);
        c.writeUInt16LE(20, 6);
        head.copy(c, 8, 6, 26); // flags, method, time, date, crc, sizes
        c.writeUInt16LE(name.length, 28);
        c.writeUInt32LE(offset, 42);
        central.push(c, name);
        offset += 30 + name.length + st.size;
        count++;
      } finally {
        await src.close();
      }
    }
    const cd = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(count, 8);
    end.writeUInt16LE(count, 10);
    end.writeUInt32LE(cd.length, 12);
    end.writeUInt32LE(offset, 16);
    await fh.write(Buffer.concat([cd, end]));
  } finally {
    await fh.close();
  }
}

const EXPORT_TTL_MS = 24 * 3600_000;
/** Drop a project's draft packages older than a day (local store; in the cloud an S3 lifecycle rule does this) */
function pruneExports(projectId: string) {
  const dir = path.dirname(localBlobs.pathOf(`p/${projectId}/exports/x.zip`));
  for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
    const file = path.join(dir, f);
    try {
      if (f.endsWith('.zip') && Date.now() - fs.statSync(file).mtimeMs > EXPORT_TTL_MS) fs.rmSync(file, { force: true });
    } catch {
      /* gone already */
    }
  }
}

/**
 * Write the draft into a scratch folder, make its paths relative, zip it (one top folder = the draft) and store the zip
 * as p/<projectId>/exports/<taskId>-<time>.zip. Resolves with the download URL.
 */
export async function packageDraft(
  spec: DraftSpec,
  ctx: { projectId: string; taskId: string },
  write: DraftWriter = exportDraft,
): Promise<DraftResult & { key: string; url: string; size: number; files: number }> {
  fs.mkdirSync(TMP_DIR, { recursive: true });
  const work = fs.mkdtempSync(path.join(TMP_DIR, 'jy-pack-'));
  try {
    const drafts = path.join(work, 'drafts');
    fs.mkdirSync(drafts);
    const r = await write(spec, { draftsRoot: drafts });
    const dir = path.resolve(r.dir);
    if (path.dirname(dir) !== path.resolve(drafts) || !fs.statSync(dir).isDirectory()) throw new Error('the draft was not written');
    rewriteDraftPaths(dir, [...spec.clips, ...(spec.bgm ? [spec.bgm] : [])]);
    const zip = path.join(work, 'draft.zip');
    await zipDir(dir, zip, `${path.basename(dir)}/`);
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..*$/, '');
    const key = `p/${ctx.projectId}/exports/${ctx.taskId}-${stamp}.zip`;
    const size = fs.statSync(zip).size;
    const files = walkFiles(dir).length;
    pruneExports(ctx.projectId);
    await blobs.putFile(key, zip, { link: true });
    return { ...r, dir: path.basename(dir), key, url: blobs.url(key, { download: `${r.name}.zip` }), size, files };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

// ---------------- JianYing's own library (synced by jianying-pro from JianYing's panel cache) ----------------

/** Kinds offered when exporting: JianYing renders them itself (membership items follow JianYing's own rules) */
export const JY_KINDS = {
  subtitle: 'panel_subtitle_templates.csv',
  flower: 'panel_flower_texts.csv',
  sticker: 'panel_stickers.csv',
  filter: 'panel_filters.csv',
  transition: 'panel_transitions.csv',
  effect: 'panel_video_effects.csv',
} as const;
export type JyKind = keyof typeof JY_KINDS;
export interface JyAsset {
  id: string;
  name: string;
  vip: boolean;
  cover: string;
  cats: string[];
  seconds?: number;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else if (c !== '\r') cell += c;
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

const cache = new Map<string, { mtime: number; list: JyAsset[] }>();
export function jyAssets(kind: JyKind): JyAsset[] {
  const file = path.join(skillRoot(), 'data', JY_KINDS[kind]);
  if (!fs.existsSync(file)) return [];
  const mtime = fs.statSync(file).mtimeMs;
  const hit = cache.get(kind);
  if (hit && hit.mtime === mtime) return hit.list;
  const rows = parseCsv(
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter((l) => !l.startsWith('#'))
      .join('\n'),
  );
  const head = rows.shift() ?? [];
  const col = (r: string[], k: string) => r[head.indexOf(k)] ?? '';
  // Subtitle templates only apply when jianying-pro has the template's preset (otherwise JianYing has to warm it up first)
  const presets =
    kind === 'subtitle'
      ? new Set(fs.readdirSync(path.join(skillRoot(), 'data', 'template_presets')).map((f) => f.replace(/\.json$/, '')))
      : null;
  const list = rows
    .filter((r) => col(r, 'resource_id') && (!presets || presets.has(col(r, 'resource_id'))))
    .map((r) => ({
      id: col(r, 'resource_id'),
      name: col(r, 'name'),
      vip: col(r, 'is_vip') === '1',
      cover: col(r, 'cover_url'),
      cats: col(r, 'categories').split('|').filter(Boolean),
      ...(Number(col(r, 'duration_s')) > 0 ? { seconds: Number(col(r, 'duration_s')) } : {}),
    }));
  cache.set(kind, { mtime, list });
  return list;
}
