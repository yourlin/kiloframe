// Export a finished work as a JianYing (剪映) draft through jianying-pro (https://github.com/yourlin/jianying-pro), so it
// can be edited further in JianYing with its own filters, transitions, stickers, text templates and music. Optional:
// available when jianying-pro and its Python are on this machine (KILOFRAME_JIANYING_ROOT / KILOFRAME_JIANYING_PYTHON,
// or the defaults below). The draft is written to JianYing's own drafts folder; Studio's files are copied into it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { all, get, json } from './db.ts';
import { envVar, ROOT_DIR } from './config.ts';
import { parseCues, type Cue } from './videotools.ts';
import type { TaskRow } from './tasks.ts';
import type { WorkflowGraph } from '@kiloframe/shared';

const SCRIPT = path.join(ROOT_DIR, 'server', 'jianying', 'export_draft.py');
const skillRoot = () => envVar('JIANYING_ROOT') ?? path.join(os.homedir(), '.claude', 'skills', 'jianying-pro');
const python = () => envVar('JIANYING_PYTHON') ?? path.join(os.homedir(), '.venvs', 'jianying', 'bin', 'python');

export function jianyingAvailable() {
  return fs.existsSync(path.join(skillRoot(), 'scripts', 'jy_wrapper.py')) && fs.existsSync(python());
}

interface AssetRow {
  id: string;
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

const fileOf = (projectId: string, id: unknown) => {
  if (typeof id !== 'string') return undefined;
  const a = get<{ file_path: string | null }>('SELECT file_path FROM assets WHERE id = ? AND project_id = ?', id, projectId);
  return a?.file_path && fs.existsSync(a.file_path) ? a.file_path : undefined;
};

/** The JianYing timeline for a work: the film's clips, music and subtitles; a single video when there is no film node */
export function draftSpec(t: TaskRow, opts: { look?: JyLook; narration?: boolean; muteVoice?: boolean } = {}): DraftSpec | null {
  const assets = all<AssetRow>('SELECT * FROM assets WHERE task_id = ? ORDER BY created_at', t.id);
  const videos = assets.filter((a) => a.kind === 'video' && a.file_path && fs.existsSync(a.file_path));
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
    all<{ id: string }>('SELECT id FROM tasks WHERE workflow_id IS ? ORDER BY created_at', t.workflow_id).findIndex((r) => r.id === t.id) +
    1;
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
    clips: [main.file_path!],
    transition: 'cut',
    transitionSeconds: 0.5,
    keepAudio: true,
    bgmVolume: 1,
    bgmOffset: 0,
    fadeOut: 0,
    subtitles: [],
  };
  if (film) {
    const clips = (m.compose.clips as unknown[]).map((id) => fileOf(t.project_id, id));
    if (clips.length && clips.every(Boolean)) {
      spec.clips = clips as string[];
      spec.transition = p.transition === 'fade' ? 'fade' : 'cut';
      spec.transitionSeconds = num(p.transition_seconds, 0.5);
      spec.keepAudio = m.compose.audio !== 'mute';
      spec.bgm = fileOf(t.project_id, m.compose.bgm);
      spec.bgmVolume = num(p.bgm_volume, 0.6);
      spec.bgmOffset = Math.max(0, num(p.bgm_offset, 0));
      spec.fadeOut = num(p.fade_out, 1);
      const srt = assets.find((a) => a.kind === 'text' && /\.srt$/i.test(a.name));
      if (srt?.text_content) spec.subtitles = parseCues(srt.text_content, num(m.seconds, 0));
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
  if (opts.look) spec.look = opts.look;
  if (opts.muteVoice) spec.muteVoice = true;
  return spec;
}

/** Write the draft; resolves with its name and folder */
export function exportDraft(spec: DraftSpec): Promise<{ name: string; dir: string; seconds: number }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(python(), [SCRIPT], {
      env: { ...process.env, JY_SKILL_ROOT: skillRoot(), PYTHONIOENCODING: 'utf-8' },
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
        const r = JSON.parse(line) as { ok: boolean; error?: string; name: string; dir: string; seconds: number };
        if (r.ok) resolve(r);
        else reject(new Error(r.error));
      } catch {
        reject(new Error(err.trim().split('\n').slice(-3).join(' ') || 'jianying-pro exited without a result'));
      }
    });
    proc.stdin.end(JSON.stringify(spec));
  });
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
