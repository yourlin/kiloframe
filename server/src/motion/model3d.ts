// 3D assets (ported from Slate's "3D 图片": slate/model3d.py, slate/studio3d.py, Apache-2.0). The agent writes a procedural
// three.js model module; it is rendered on this machine's CPU through the same isolated browser as code animation
// (no GPU, no Blender): multi-angle stills, action contact sheets, a turntable video, an action preview video and a GLB.
// Scenes reference saved assets through <Model3D> (src/slate/model3d.tsx, generated per scene project).
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../config.ts';
import { ffmpeg } from '../media.ts';
import { ensureRuntime, runtimeVersion, sha256, webglBackend } from './runtime.ts';
import { runWorker, slot, WORK_DIR, type RenderOpts } from './render.ts';
import { STYLES_DIR } from './styles.ts';

export const LOOKS = ['product', 'animation'] as const;
export type Look = (typeof LOOKS)[number];
export const ANGLES = [0, 90, 180, 270, 35];
const SIZE = 1024;
const TURN = { frames: 144, fps: 24, size: 720 }; // 6 s for one full turn
const DPR = { render: 1, final: 2, turn: 1.5 };
const SHEET = { frames: 8, size: 512, actions: 6 };
export const MAX_CODE_BYTES = 120_000;
export const TRIANGLE_LIMIT: Record<Look, number> = { product: 250_000, animation: 450_000 };
/** Action / part / node names (the page-side inspectAsset uses the same pattern) */
export const NAME_RE = /^[a-zA-Z][a-zA-Z0-9]{0,31}$/;

const TPL_DIR = path.join(STYLES_DIR, '_model3d');
const tpl = (f: string) => fs.readFileSync(path.join(TPL_DIR, f), 'utf8');
const tplHash = () => sha256(['studio.tsx', 'pose.tsx', 'inspect.tsx', 'model3d.tsx', 'root.tsx'].map(tpl).join('\0')).slice(0, 16);

export class ModelCodeError extends Error {
  statusCode = 400;
}

// three's own pure modelling add-ons (no network, no page access)
const ADDON_RE =
  /^three\/(?:addons|examples\/jsm)\/(?:(?:geometries|modifiers|curves|math)\/\w+|utils\/BufferGeometryUtils|objects\/MarchingCubes)\.js$/;
// Checked on the raw source (comments and strings included): stripping comments is ambiguous (division vs regex) and
// could be abused to hide code. document is allowed only as document.createElement('canvas').
const UNSAFE_RE = new RegExp(
  String.raw`(?<![\w$.'"` +
    '`' +
    String.raw`-])(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|cookie|eval|Function|importScripts|postMessage|Worker|navigator|location|globalThis|window|self|innerHTML|outerHTML|insertAdjacentHTML|setTimeout|setInterval|ownerDocument|defaultView|Image|Audio|document|require|process)\b(?![-'"` +
    '`' +
    String.raw`])|\.(?:constructor|ownerDocument|defaultView)\b|\[\s*['"` +
    '`' +
    String.raw`]constructor|\bimport\s*\(`,
);
const CANVAS_RE = /\bdocument\.createElement\(\s*(['"])canvas\1\s*\)|\btypeof\s+document\b/g;
const IMPORT_RE = /(?:\b(?:import|export)\b[^'"`;]*?\bfrom\s*|\bimport\s*\(\s*|\bimport\s+)['"]([^'"]+)['"]/g;

/** First disallowed construct as [line, text], or null */
export function unsafeConstruct(code: string): [number, string] | null {
  const bare = code.replace(CANVAS_RE, '__canvas__()');
  const m = UNSAFE_RE.exec(bare);
  return m ? [bare.slice(0, m.index).split('\n').length, m[0]] : null;
}

/** Validates a model module and returns its factory name (createXxxModel). Messages are for the agent */
export function checkModelCode(code: string): string {
  const bad = [...new Set([...code.matchAll(IMPORT_RE)].map((m) => m[1]))].filter((m) => m !== 'three' && !ADDON_RE.test(m)).sort();
  if (bad.length)
    throw new ModelCodeError(
      `The model may import only 'three' and three's modelling add-ons (three/addons/ geometries, modifiers, curves, math, utils/BufferGeometryUtils.js, objects/MarchingCubes.js), not ${bad.join(', ')}`,
    );
  const hit = unsafeConstruct(code);
  if (hit)
    throw new ModelCodeError(
      `Line ${hit[0]} of the model uses "${hit[1]}", which is not allowed: a model only builds geometry, it cannot touch the network, storage, the page or globals (document only as document.createElement('canvas')). These words are not allowed in comments or strings either: rephrase`,
    );
  const names = [
    ...[...code.matchAll(/export\s+(?:async\s+)?function\s+(create\w*Model)\s*\(/g)].map((m) => m[1]),
    ...[...code.matchAll(/export\s*\{[^}]*?\b(create\w*Model)\b/g)].map((m) => m[1]),
  ];
  if (!names.length)
    throw new ModelCodeError(
      'The model does not export a createXxxModel factory (export function createXxxModel(options) { … return group; })',
    );
  if (Buffer.byteLength(code) > MAX_CODE_BYTES)
    throw new ModelCodeError(
      `The model is over ${MAX_CODE_BYTES / 1000} KB: trim it (InstancedMesh for repeated parts, functions for repeated work)`,
    );
  return names[0];
}

const INDEX_TS = 'import { registerRoot } from "remotion";\nimport { RemotionRoot } from "./slate/Root";\nregisterRoot(RemotionRoot);\n';

/** The fixed render project of one model: src/model.js (agent code, scanned) + src/slate/Root.tsx (renderer code, trusted) */
export function buildModelProject(dir: string, code: string, look: Look | 'plain', final: boolean) {
  const factory = checkModelCode(code);
  const vars: Record<string, string> = {
    __ANGLES__: JSON.stringify(ANGLES),
    __FACTORY__: factory,
    __SIZE__: String(SIZE),
    __TURN_FRAMES__: String(TURN.frames),
    __TURN_FPS__: String(TURN.fps),
    __TURN_SIZE__: String(TURN.size),
    __LOOK__: look,
    __DPR_STILL__: String(final ? DPR.final : DPR.render),
    __DPR_TURN__: String(DPR.turn),
    __SHEET_FRAMES__: String(SHEET.frames),
    __SHEET_SIZE__: String(SHEET.size),
    __SHEET_ACTIONS__: String(SHEET.actions),
    __STUDIO__: tpl('studio.tsx'),
    __POSE__: tpl('pose.tsx'),
    __INSPECT__: tpl('inspect.tsx'),
  };
  // nosemgrep: no-stringify-keys -- the lookup key is the __NAME__ placeholder from the template; JSON.stringify only makes a value
  const root = tpl('root.tsx').replace(/__[A-Z_]+__/g, (k) => vars[k] ?? k);
  fs.mkdirSync(path.join(dir, 'src', 'slate'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'model.js'), code);
  fs.writeFileSync(path.join(dir, 'src', 'slate', 'Root.tsx'), root);
  fs.writeFileSync(path.join(dir, 'src', 'index.ts'), INDEX_TS);
  fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
  return factory;
}

/** A saved asset as a scene project uses it */
export interface SceneModel {
  /** m01, m02 … */
  id: string;
  name: string;
  style: Look;
  code: string;
}
export const MODEL_ID_RE = /^m\d{2}$/;

/** Writes src/models/<id>.js and src/slate/model3d.tsx (the <Model3D> component) into a scene project */
export function installSceneModels(dir: string, models: SceneModel[]) {
  if (!models.length) return;
  fs.mkdirSync(path.join(dir, 'src', 'models'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'src', 'slate'), { recursive: true });
  const items = models.map((m) => {
    if (!MODEL_ID_RE.test(m.id)) throw new ModelCodeError(`3D asset ids are m01, m02 …, not ${m.id}`);
    const factory = checkModelCode(m.code);
    fs.writeFileSync(path.join(dir, 'src', 'models', `${m.id}.js`), m.code);
    return { ...m, factory };
  });
  const imports = items.map((it) => `import * as ${it.id.toUpperCase()} from "../models/${it.id}";\n`).join('');
  const registry = items
    .map(
      (it) =>
        `  ${it.id}: { id: ${JSON.stringify(it.id)}, name: ${JSON.stringify(it.name || it.id)}, style: ${JSON.stringify(LOOKS.includes(it.style) ? it.style : 'product')}, asset: assetOf(${it.id.toUpperCase()}, ${JSON.stringify(it.factory)}) },\n`,
    )
    .join('');
  const tsx = tpl('model3d.tsx')
    .replace('__IMPORTS__', () => imports)
    .replace('__REGISTRY__', () => registry)
    .replace('__STUDIO__', () => tpl('studio.tsx'))
    .replace('__POSE__', () => tpl('pose.tsx'));
  fs.writeFileSync(path.join(dir, 'src', 'slate', 'model3d.tsx'), tsx);
}
export const sceneModelsHash = (models: SceneModel[]) =>
  models.length ? sha256(tplHash() + JSON.stringify(models.map((m) => [m.id, m.name, m.style, sha256(m.code)]))) : null;

// ---------- inspect report (from the page; it comes out of agent code, so keep known fields only and cap lengths) ----------
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) < 1e9 ? v : undefined);
export interface ActionMeta {
  loop?: boolean;
  hold?: boolean;
  period?: number;
  duration?: number;
  speed?: number;
  distance?: number;
  note?: string;
}
export interface ModelReport {
  meshes?: number;
  triangles?: number;
  size: Record<string, number>;
  actions: Record<string, ActionMeta>;
  optional: string[];
  nodes: string[];
  notes?: string;
  problems: string[];
  warnings: string[];
}
export function cleanReport(x: unknown): ModelReport {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, any>;
  const actions: Record<string, ActionMeta> = {};
  for (const [name, m] of Object.entries(o.actions && typeof o.actions === 'object' ? o.actions : {})) {
    if (!NAME_RE.test(name) || !m || typeof m !== 'object' || Object.keys(actions).length >= 12) continue;
    const src = m as Record<string, unknown>;
    const one: ActionMeta = {};
    for (const k of ['period', 'duration', 'speed', 'distance'] as const) if (num(src[k]) !== undefined) one[k] = src[k] as number;
    for (const k of ['loop', 'hold'] as const) if (src[k] === true) one[k] = true;
    if (typeof src.note === 'string' && src.note.trim()) one.note = src.note.trim().slice(0, 160);
    actions[name] = one;
  }
  const names = (v: unknown, n: number) =>
    Array.isArray(v)
      ? v
          .map(String)
          .filter((s) => NAME_RE.test(s))
          .slice(0, n)
      : [];
  const texts = (v: unknown, n: number) => (Array.isArray(v) ? v.map((s) => String(s).slice(0, 300)).slice(0, n) : []);
  const size: Record<string, number> = {};
  for (const k of ['width', 'height', 'depth', 'radius']) if (num(o.size?.[k]) !== undefined) size[k] = o.size[k];
  return {
    meshes: num(o.meshes),
    triangles: num(o.triangles),
    size,
    actions,
    optional: names(o.optional, 12),
    nodes: names(o.nodes, 80),
    ...(typeof o.notes === 'string' && o.notes.trim() ? { notes: o.notes.trim().slice(0, 400) } : {}),
    problems: texts(o.problems, 12),
    warnings: texts(o.warnings, 8),
  };
}
/** Triangle budget per look, added to the report's problems */
export function withBudget(r: ModelReport, look: Look | 'plain'): ModelReport {
  const lim = TRIANGLE_LIMIT[look === 'animation' ? 'animation' : 'product'];
  if ((r.triangles ?? 0) > lim)
    return {
      ...r,
      problems: [...r.problems, `${r.triangles} triangles, over the ${lim} limit for this look: use InstancedMesh, fewer segments`],
    };
  return r;
}
/** One cycle of an action (s) and whether it is one-shot (same rule as spanOf in pose.tsx) */
export function actionSpan(m: ActionMeta): { once: boolean; span: number } {
  const once = !m.loop && (m.duration ?? 0) > 0;
  return { once, span: once ? m.duration! : m.period || 1 };
}

// ---------- jobs ----------
const CACHE = path.join(DATA_DIR, 'motion-cache', 'model3d');
interface JobSpec {
  composition: 'Main' | 'S01' | 'S02' | 'S03' | 'SGLB';
  look: Look | 'plain';
  final?: boolean;
  stills?: number[];
  inputProps?: Record<string, unknown>;
  report?: boolean;
  video?: boolean;
  glb?: boolean;
}
interface JobResult {
  dir: string;
  report?: ModelReport;
  errors?: { frame: number; message: string }[];
  glb?: { bytes?: number; meshes?: number; triangles?: number };
}
const inflight = new Map<string, Promise<JobResult>>();

/** Runs one render job of a model project; results are cached by content (code, look, job, renderer version) */
function runModelJob(code: string, spec: JobSpec, opts: RenderOpts = {}): Promise<JobResult> {
  const key = sha256(JSON.stringify({ v: runtimeVersion(), t: tplHash(), gl: webglBackend(), code, spec }));
  const hit = inflight.get(key);
  if (hit) return hit;
  const p = runOnce(key, code, spec, opts).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

async function runOnce(key: string, code: string, spec: JobSpec, opts: RenderOpts): Promise<JobResult> {
  const cached = path.join(CACHE, key);
  const meta = path.join(cached, 'result.json');
  if (fs.existsSync(meta)) return { ...JSON.parse(fs.readFileSync(meta, 'utf8')), dir: cached };
  const { browser } = await ensureRuntime(opts.log ?? (() => {}));
  const release = await slot(opts.signal);
  const dir = path.join(WORK_DIR, `m3d-${key.slice(0, 16)}-${Date.now().toString(36)}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    buildModelProject(dir, code, spec.look, !!spec.final);
    const out = path.join(dir, spec.video ? 'out.mp4' : 'stills');
    if (!spec.video) fs.mkdirSync(out, { recursive: true });
    const jobFile = path.join(dir, 'job.json');
    fs.writeFileSync(
      jobFile,
      JSON.stringify({
        engine: 'remotion',
        project: dir,
        out,
        width: SIZE,
        height: SIZE,
        fps: 1,
        frames: 1,
        composition: spec.composition,
        inputProps: spec.inputProps ?? {},
        report: !!spec.report,
        ...(spec.stills ? { stills: spec.stills, scale: 1, keepGoing: true } : {}),
        ...(spec.glb ? { glbOut: path.join(dir, 'model.glb') } : {}),
        concurrency: spec.video ? 2 : 1,
        frameTimeoutMs: 240_000,
        gl: webglBackend(),
        // The generated Root.tsx / studio is renderer code; src/model.js (agent code) is scanned
        trustedPaths: ['src/slate'],
      }),
    );
    const r = await runWorker(jobFile, browser, opts, opts.timeoutMs ?? (spec.video ? 1_800_000 : 600_000));
    const tmp = `${cached}.${process.pid}.tmp`;
    fs.rmSync(tmp, { recursive: true, force: true });
    fs.mkdirSync(tmp, { recursive: true });
    if (spec.video) fs.renameSync(out, path.join(tmp, 'out.mp4'));
    else for (const f of fs.readdirSync(out)) fs.renameSync(path.join(out, f), path.join(tmp, f));
    if (spec.glb) fs.renameSync(path.join(dir, 'model.glb'), path.join(tmp, 'model.glb'));
    const result = {
      ...(spec.report ? { report: withBudget(cleanReport(r.report), spec.look) } : {}),
      ...(Array.isArray(r.errors) && r.errors.length ? { errors: r.errors as JobResult['errors'] } : {}),
      ...(r.glb ? { glb: r.glb as JobResult['glb'] } : {}),
    };
    fs.writeFileSync(path.join(tmp, 'result.json'), JSON.stringify(result));
    // Failed stills are not cached: the next try renders again
    if (result.errors) return { ...result, dir: tmp };
    fs.rmSync(cached, { recursive: true, force: true });
    fs.renameSync(tmp, cached);
    return { ...result, dir: cached };
  } finally {
    release();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** PNGs side by side in a grid (cols columns, each cell `cell` px square) */
async function grid(files: string[], cols: number, cell: number, out: string) {
  const rows = Math.ceil(files.length / cols);
  const layout = files.map((_, i) => `${(i % cols) * cell}_${Math.floor(i / cols) * cell}`).join('|');
  const scaled = files.map((_, i) => `[${i}]scale=${cell}:${cell}[c${i}]`).join(';');
  const fill = rows * cols > files.length ? ':fill=0x101418' : '';
  await ffmpeg([
    '-y',
    ...files.flatMap((f) => ['-i', f]),
    '-filter_complex',
    files.length === 1
      ? `[0]scale=${cell}:${cell}`
      : `${scaled};${files.map((_, i) => `[c${i}]`).join('')}xstack=inputs=${files.length}:layout=${layout}${fill}`,
    '-frames:v',
    '1',
    out,
  ]);
  return out;
}

export interface ViewsResult {
  /** angle (degrees) -> PNG */
  views: Record<string, string>;
  /** All angles in one PNG, in the order of `angles` */
  sheet: string | null;
  angles: number[];
  report: ModelReport;
  errors: string[];
}
/** Multi-angle stills (0 / 90 / 180 / 270 / 35°) plus the inspect report */
export async function renderModelViews(code: string, look: Look | 'plain', o: { final?: boolean } & RenderOpts = {}): Promise<ViewsResult> {
  const r = await runModelJob(code, { composition: 'Main', look, final: o.final, stills: ANGLES.map((_, i) => i), report: true }, o);
  const views: Record<string, string> = {};
  ANGLES.forEach((a, i) => {
    const f = path.join(r.dir, `still-${i}.png`);
    if (fs.existsSync(f)) views[String(a)] = f;
  });
  const order = ANGLES.filter((a) => views[String(a)]);
  const sheet = order.length
    ? await grid(
        order.map((a) => views[String(a)]),
        order.length,
        384,
        path.join(r.dir, 'sheet.png'),
      )
    : null;
  return {
    views,
    sheet,
    angles: order,
    report: r.report ?? cleanReport(null),
    errors: (r.errors ?? []).map((e) => `angle ${ANGLES[e.frame]}: ${e.message}`),
  };
}

/** One action as 8 consecutive frames in a 4×2 sheet (loops: one period; one-shots: start to end) */
export async function renderActionSheet(
  code: string,
  look: Look,
  action: string,
  meta: ActionMeta,
  o: { deg?: number; hide?: string[] } & RenderOpts = {},
) {
  const r = await runModelJob(
    code,
    {
      composition: 'S02',
      look,
      stills: Array.from({ length: SHEET.frames }, (_, i) => i),
      inputProps: { action, deg: o.deg ?? 60, hide: o.hide ?? [] },
    },
    o,
  );
  const files = Array.from({ length: SHEET.frames }, (_, i) => path.join(r.dir, `still-${i}.png`));
  if (r.errors?.length || files.some((f) => !fs.existsSync(f)))
    throw new ModelCodeError(`Action ${action} did not render: ${r.errors?.[0]?.message ?? 'no frames'}`);
  const { once, span } = actionSpan(meta);
  const times = files.map((_, i) => Math.round((i / (once ? SHEET.frames - 1 : SHEET.frames)) * span * 1000) / 1000);
  const sheet = await grid(files, 4, 256, path.join(r.dir, `action-${action}-${Math.round(o.deg ?? 60) % 360}.png`));
  return { sheet, times };
}

export interface ModelExport {
  views: Record<string, string>;
  report: ModelReport;
  turntable: string | null;
  actionsVideo: string | null;
  glb: string | null;
  errors: Record<string, string>;
}
/** Everything a saved asset needs: final stills (2× supersampled), turntable video, action preview video, GLB */
export async function exportModel(code: string, look: Look, o: { hide?: string[] } & RenderOpts = {}): Promise<ModelExport> {
  const v = await renderModelViews(code, look, { ...o, final: true });
  if (!Object.keys(v.views).length)
    throw new ModelCodeError(
      `No angle rendered: ${[...v.report.problems.slice(0, 3), ...v.errors.slice(0, 1)].join('; ') || 'unknown error'}`,
    );
  const errors: Record<string, string> = {};
  const attempt = async (what: string, f: () => Promise<string | null>) => {
    try {
      return await f();
    } catch (e) {
      errors[what] = String((e as Error).message).slice(0, 600);
      return null;
    }
  };
  const turntable = await attempt('turntable', async () => {
    const r = await runModelJob(code, { composition: 'S01', look, video: true }, o);
    return path.join(r.dir, 'out.mp4');
  });
  const hide = (o.hide ?? []).filter((h) => v.report.optional.includes(h));
  const actionsVideo = Object.keys(v.report.actions).length
    ? await attempt('actionsVideo', async () => {
        const r = await runModelJob(code, { composition: 'S03', look, video: true, inputProps: { action: '', deg: 35, hide } }, o);
        return path.join(r.dir, 'out.mp4');
      })
    : null;
  const glb = await attempt('glb', async () => {
    const r = await runModelJob(code, { composition: 'SGLB', look, glb: true }, o);
    return path.join(r.dir, 'model.glb');
  });
  return { views: v.views, report: v.report, turntable, actionsVideo, glb, errors };
}
export const TURNTABLE = { seconds: TURN.frames / TURN.fps, size: TURN.size, fps: TURN.fps };
export const SHEET_ACTIONS = SHEET.actions;
