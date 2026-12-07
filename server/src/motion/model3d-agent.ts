// Agent (MCP) tools for 3D assets: handbook, render + inspect, save as an asset. Dispatched through motionTool (agent.ts).
import fs from 'node:fs';
import path from 'node:path';
import { STYLES_DIR } from './styles.ts';
import {
  exportModel,
  LOOKS,
  ModelCodeError,
  MODEL_ID_RE,
  NAME_RE,
  renderActionSheet,
  renderModelViews,
  SHEET_ACTIONS,
  TURNTABLE,
  type Look,
  type ModelReport,
  type SceneModel,
} from './model3d.ts';
import type { MotionToolHost, MotionToolResult } from './agent.ts';

export const MODEL3D_TOOLS = ['get_model3d_guide', 'model3d_render', 'save_model3d'] as const;
export type Model3dTool = (typeof MODEL3D_TOOLS)[number];

/** What a saved 3D asset keeps next to its turntable video (the asset's file) */
export interface Model3dMeta {
  name: string;
  look: Look;
  description?: string;
  triangles?: number;
  size: Record<string, number>;
  actions: ModelReport['actions'];
  order: string[];
  optional: string[];
  nodes: string[];
  notes?: string;
  views: string[];
  glb: boolean;
  actionsVideo: boolean;
}
export const MODEL3D_FILES = { code: 'model.js', meta: 'model3d.json', glb: 'model.glb', actions: 'actions.mp4', views: 'views' };

class ToolError extends Error {
  statusCode = 400;
}

/** Saved asset (its turntable file path) -> its folder, if it is a 3D asset */
export function modelDirOf(file: string | null | undefined): string | null {
  if (!file) return null;
  const dir = path.dirname(file);
  return fs.existsSync(path.join(dir, MODEL3D_FILES.meta)) && fs.existsSync(path.join(dir, MODEL3D_FILES.code)) ? dir : null;
}
export function readModelMeta(dir: string): Model3dMeta {
  return JSON.parse(fs.readFileSync(path.join(dir, MODEL3D_FILES.meta), 'utf8'));
}

/** "m01 <asset id>" lines -> the scene's models (code + look of each saved asset) */
export async function sceneModels(
  text: string,
  host: { assetPath?(id: string): string | null | Promise<string | null> },
): Promise<SceneModel[]> {
  const out: SceneModel[] = [];
  for (const line of text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)) {
    const [id, assetId] = line.split(/\s+/);
    // nosemgrep: html-in-template-string -- plain-text tool error for the agent; "<asset id>" is a placeholder, nothing renders it as HTML
    if (!MODEL_ID_RE.test(id ?? '') || !assetId) throw new ToolError(`3D assets: "${line}" should be "m01 <asset id>"`);
    if (out.some((m) => m.id === id)) throw new ToolError(`3D assets: ${id} is listed twice`);
    const dir = modelDirOf(await host.assetPath?.(assetId));
    if (!dir) throw new ToolError(`3D assets: ${assetId} is not a saved 3D asset of this project`);
    const meta = readModelMeta(dir);
    out.push({ id, name: meta.name, style: meta.look, code: fs.readFileSync(path.join(dir, MODEL3D_FILES.code), 'utf8') });
  }
  if (out.length > 3) throw new ToolError('at most 3 different 3D assets per scene');
  return out;
}

const lookOf = (v: unknown): Look => {
  if (v === undefined || v === null || v === '') return 'product';
  if (!LOOKS.includes(v as Look)) throw new ToolError(`look must be ${LOOKS.join(' or ')}`);
  return v as Look;
};
const hideOf = (v: unknown): string[] => {
  const list = Array.isArray(v) ? v.map(String) : [];
  for (const h of list) if (!NAME_RE.test(h)) throw new ToolError(`hide: "${h}" is not a part name (latin letters and digits)`);
  return list;
};
/** What the agent sees of the inspect report */
const note = (r: ModelReport) => ({
  triangles: r.triangles,
  meshes: r.meshes,
  size: r.size,
  actions: Object.fromEntries(Object.entries(r.actions).map(([k, v]) => [k, { ...v, note: undefined }])),
  optional: r.optional,
  ...(r.problems.length ? { problems: r.problems } : {}),
  ...(r.warnings.length ? { warnings: r.warnings } : {}),
});

// ---- Check budget (Slate check_budget): how many render checks one making round may spend ----
// A round = renders since the last save_model3d in this chat (or project). Views and action sheets count separately.
// Default 2 each (one look, one fix); with review (the user turned on "auto review and revise") 6 each.
export const CHECK_BUDGET = { normal: 2, review: 6 };
const ROUND_TTL = 6 * 3600_000;
const rounds = new Map<string, { views: number; actions: number; at: number }>();
function spend(key: string, what: 'views' | 'actions', review: boolean) {
  const now = Date.now();
  for (const [k, v] of rounds) if (now - v.at > ROUND_TTL) rounds.delete(k);
  const r = rounds.get(key) ?? { views: 0, actions: 0, at: now };
  const cap = review ? CHECK_BUDGET.review : CHECK_BUDGET.normal;
  if (r[what] >= cap) return { ok: false as const, cap, used: r[what] };
  r[what]++;
  r.at = now;
  rounds.set(key, r);
  return { ok: true as const, cap, used: r[what] };
}
export const resetBudget = (key: string) => rounds.delete(key);

export async function model3dTool(tool: Model3dTool, a: Record<string, any>, host: MotionToolHost): Promise<MotionToolResult> {
  try {
    return await run(tool, a, host);
  } catch (e) {
    // Problems in the model code go back to the agent as a result it can act on
    if (e instanceof ModelCodeError) return { reply: { ok: false, error: e.message } };
    throw e;
  }
}

async function run(tool: Model3dTool, a: Record<string, any>, host: MotionToolHost): Promise<MotionToolResult> {
  switch (tool) {
    case 'get_model3d_guide': {
      const dir = path.join(STYLES_DIR, '_model3d');
      return {
        reply: {
          guide: fs.readFileSync(path.join(dir, 'MODEL3D.md'), 'utf8'),
          example: fs.readFileSync(path.join(dir, 'examples', 'robot.js'), 'utf8'),
        },
      };
    }
    case 'model3d_render': {
      const code = String(a.code ?? '');
      if (!code.trim()) throw new ToolError('code is empty');
      const look = lookOf(a.look);
      const budget = spend(host.scopeKey ?? 'default', a.action ? 'actions' : 'views', a.review === true);
      if (!budget.ok)
        return {
          reply: {
            ok: false,
            budget_exhausted: true,
            error: `Check budget used up (${budget.cap} ${a.action ? 'action-sheet' : 'view'} renders this round${a.review === true ? '' : '; review is off'}). Deliver now with save_model3d, and tell the user what is still imperfect.`,
          },
        };
      if (a.action) {
        // Action contact sheets: 8 frames per action (inspect first, so names and timing come from the model itself)
        const v = await renderModelViews(code, look);
        const acts = v.report.actions;
        if (!Object.keys(acts).length)
          return {
            reply: {
              ok: false,
              error: v.report.problems.length
                ? `No actions recognised; fix these first: ${v.report.problems.slice(0, 3).join('; ')}`
                : 'This model exports no actions (see the handbook section on movable assets)',
              model: note(v.report),
            },
          };
        const want = a.action === 'all' ? Object.keys(acts) : [String(a.action)];
        const missing = want.filter((x) => !acts[x]);
        if (missing.length) throw new ToolError(`no action ${missing.join(', ')}; this model has ${Object.keys(acts).join(', ')}`);
        const hide = hideOf(a.hide);
        const bad = hide.filter((h) => !v.report.optional.includes(h) && !v.report.nodes.includes(h));
        if (bad.length) throw new ToolError(`no part ${bad.join(', ')}; optional parts: ${v.report.optional.join(', ') || 'none'}`);
        const sheets: Record<string, { sheet: string; times: number[] }> = {};
        for (const name of want.slice(0, SHEET_ACTIONS))
          sheets[name] = await renderActionSheet(code, look, name, acts[name], { deg: Number(a.deg ?? 60), hide });
        return {
          reply: {
            ok: true,
            look,
            actions: sheets,
            ...(want.length > SHEET_ACTIONS ? { skipped: want.slice(SHEET_ACTIONS) } : {}),
            model: note(v.report),
            note: 'Each sheet is 8 frames (4×2, left to right, top to bottom; times in `times`): loops show one period, one-shots start to end. Check poses, joints, foot contact, loop seams.',
          },
        };
      }
      const v = await renderModelViews(code, a.plain ? 'plain' : look);
      if (!v.angles.length)
        return {
          reply: {
            ok: false,
            error: `Nothing rendered: ${[...v.report.problems.slice(0, 3), ...v.errors.slice(0, 1)].join('; ') || 'unknown error'}`,
            model: note(v.report),
          },
        };
      return {
        reply: {
          ok: true,
          look: a.plain ? 'plain' : look,
          sheet: v.sheet,
          angles: v.angles,
          views: v.views,
          model: note(v.report),
          ...(v.errors.length ? { warning: `some angles did not render: ${v.errors[0]}` } : {}),
          note: 'Open the sheet (angles left to right as listed). Fix `problems` first; `warnings` are worth a look.',
        },
      };
    }
    case 'save_model3d': {
      if (!host.saveAsset || !host.assetDir) throw new ToolError('saving assets is not available here');
      // Revising an asset: replace that asset's files in place (rendered films keep their own frames)
      let replaceDir: string | null = null;
      if (a.replace_asset_id) {
        replaceDir = modelDirOf(await host.assetPath?.(String(a.replace_asset_id)));
        if (!replaceDir || !host.updateAsset)
          throw new ToolError(`replace_asset_id: ${a.replace_asset_id} is not a saved 3D asset of this project`);
      }
      const code = String(a.code ?? '');
      const name = String(a.name ?? '')
        .trim()
        .slice(0, 60);
      if (!name) throw new ToolError('give the asset a name');
      const look = lookOf(a.look);
      const x = await exportModel(code, look, { hide: hideOf(a.hide) });
      if (!x.turntable) return { reply: { ok: false, error: `The turntable video did not render: ${x.errors.turntable}` } };
      const dir = replaceDir ?? host.assetDir();
      if (replaceDir)
        for (const f of [MODEL3D_FILES.glb, MODEL3D_FILES.actions, MODEL3D_FILES.views])
          fs.rmSync(path.join(dir, f), { recursive: true, force: true });
      fs.mkdirSync(path.join(dir, MODEL3D_FILES.views), { recursive: true });
      const file = path.join(dir, 'turntable.mp4');
      fs.copyFileSync(x.turntable, file);
      fs.writeFileSync(path.join(dir, MODEL3D_FILES.code), code);
      for (const [angle, f] of Object.entries(x.views)) fs.copyFileSync(f, path.join(dir, MODEL3D_FILES.views, `${angle}.png`));
      if (x.glb) fs.copyFileSync(x.glb, path.join(dir, MODEL3D_FILES.glb));
      if (x.actionsVideo) fs.copyFileSync(x.actionsVideo, path.join(dir, MODEL3D_FILES.actions));
      const r = x.report;
      const meta: Model3dMeta = {
        name,
        look,
        ...(a.description ? { description: String(a.description).slice(0, 400) } : {}),
        triangles: r.triangles,
        size: r.size,
        actions: r.actions,
        order: Object.keys(r.actions),
        optional: r.optional,
        nodes: r.nodes,
        ...(r.notes ? { notes: r.notes } : {}),
        views: Object.keys(x.views),
        glb: !!x.glb,
        actionsVideo: !!x.actionsVideo,
      };
      fs.writeFileSync(path.join(dir, MODEL3D_FILES.meta), JSON.stringify(meta, null, 1));
      const assetMeta = {
        module: 'video',
        model3d: meta,
        width: TURNTABLE.size,
        height: TURNTABLE.size,
        seconds: TURNTABLE.seconds,
        fps: TURNTABLE.fps,
        format: 'mp4',
      };
      let assetId: string;
      if (replaceDir) {
        assetId = String(a.replace_asset_id);
        // posterV: the library's thumbnail URL changes, so browsers drop the old picture
        await host.updateAsset!(assetId, { name, filePath: file, meta: { ...assetMeta, posterV: Date.now() } });
      } else assetId = await host.saveAsset({ kind: 'video', name, filePath: file, mime: 'video/mp4', meta: assetMeta });
      resetBudget(host.scopeKey ?? 'default');
      return {
        reply: {
          ok: true,
          asset_id: assetId,
          actions: meta.order,
          optional: meta.optional,
          ...(r.problems.length ? { problems: r.problems } : {}),
          ...(Object.keys(x.errors).length ? { partial: x.errors } : {}),
          ...(replaceDir ? { replaced: true } : {}),
          note: replaceDir
            ? 'Replaced in place: the library shows the new version; scenes that use this asset get it the next time they render (films already rendered keep their frames).'
            : 'Saved in the library (3D assets tab). Use it in a code-animation scene with models: [{id: "m01", asset_id}] and <Model3D id="m01" …> (see get_motion_guide, section 3D assets).',
        },
      };
    }
  }
}
