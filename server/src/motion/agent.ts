// Agent (MCP) tools for code animation. routes.ts handles auth / project scope and persists what these return.
import fs from 'node:fs';
import path from 'node:path';
import { defaultParams, SAFE_ZONES, safeInsets, type WorkflowGraph } from '@kiloframe/shared';
import { renderStills, SceneScanError, splitFiles, type MotionEngine } from './render.ts';
import { RUNTIME_SRC } from './runtime.ts';
import { DATA_DIR } from '../config.ts';
import { blobs } from '../blob.ts';
import { extractFrame, probeVideo } from '../videotools.ts';
import { ffmpeg } from '../media.ts';
import { BGM_MOODS, checkProject, parseArrangement, projectSeconds } from './music.ts';
import { pluginSettings, projectProblems, runMuser, scannedPlugins } from './muser.ts';
import { parseSfx } from './sfx.ts';
import { fontList } from './fonts.ts';

const STILLS_ROOT = path.join(DATA_DIR, 'tmp', 'motion-stills');
fs.mkdirSync(STILLS_ROOT, { recursive: true });
const SCAN_MODULE = path.join(RUNTIME_SRC, 'scan.mjs');
import { demoCode, getStyle, listStyles, saveUserStyle, STYLES_DIR, styleDemos, styleDocs } from './styles.ts';
import { model3dTool, MODEL3D_TOOLS, sceneModels, type Model3dTool } from './model3d-agent.ts';

export const MOTION_TOOLS = [
  'get_motion_guide',
  'motion_preview',
  'create_motion_film',
  'update_motion_scene',
  'motion_review_film',
  'motion_reference_frames',
  'save_motion_style',
  'list_fonts',
  'get_music_guide',
  'check_music',
  'make_music',
  ...MODEL3D_TOOLS,
] as const;
export type MotionTool = (typeof MOTION_TOOLS)[number];

const SIZES: Record<string, [number, number]> = {
  '16:9': [1920, 1080],
  '9:16': [1080, 1920],
  '1:1': [1080, 1080],
  '4:3': [1440, 1080],
  '3:4': [1080, 1440],
  '4:5': [1080, 1350],
};
const MAX_SCENES = 8;
const read = (f: string) => fs.readFileSync(path.join(STYLES_DIR, '_director', f), 'utf8');

/** Host callbacks may answer directly or with a promise (the studio's read its repository) */
type MaybeAsync<T> = T | Promise<T>;
export interface MotionToolHost {
  lang: 'zh' | 'en';
  getGraph(workflowId: string): MaybeAsync<WorkflowGraph | null>;
  /** Latest outputs per node across this workflow's runs (partial re-runs included) */
  latestOutputs?(workflowId: string): MaybeAsync<Record<string, Record<string, unknown>>>;
  assetPath?(assetId: string): MaybeAsync<string | null>;
  /** Saves a file as an asset of this project (3D assets); returns the asset id */
  saveAsset?(a: { kind: string; name: string; filePath: string; mime: string; meta: unknown }): MaybeAsync<string>;
  /** Directory for files of a new asset of this project */
  assetDir?(): string;
  /** Replace an existing asset's file / name / meta (3D asset revisions) */
  updateAsset?(assetId: string, a: { name: string; filePath: string; meta: unknown }): MaybeAsync<void>;
  /** Who is making things (chat, else project): 3D check budgets count per scope */
  scopeKey?: string;
  /** Media URL of a preview still for the browser, the file copied into this project's blob space (p/<projectId>/) */
  stillUrl?(file: string): MaybeAsync<string | null>;
}
/** What routes.ts should do with the result: answer directly, or save (and optionally run) a workflow */
export type MotionToolResult =
  | { reply: unknown }
  | {
      save: { workflowId?: string; name?: string; description?: string; graph: WorkflowGraph };
      run: boolean;
      reply: Record<string, unknown>;
    };

/**
 * Media URL of a preview still (still-N.png from renderStills) for one project. The stills and the render cache are
 * shared by every user, so the frame is hard-linked (else copied) into the project's blob space
 * (p/<projectId>/motion-stills/<render>/still-N.png) and served from there; no URL reaches the shared folders.
 */
export async function stillMediaUrl(projectId: string, file: string): Promise<string | null> {
  const base = path.basename(file);
  const dir = path.basename(path.dirname(file));
  if (!/^still-\d+\.png$/.test(base) || !/^[\w.-]+$/.test(dir) || !fs.existsSync(file)) return null;
  const key = `p/${projectId}/motion-stills/${dir}/${base}`;
  if (!(await blobs.exists(key))) await blobs.putFile(key, file, { link: true });
  return blobs.url(key);
}

/** Narration -> one caption per line: split at sentence punctuation, long sentences at commas (≤16 characters a line) */
export function captionLines(text: string, max = 16): string {
  const out: string[] = [];
  for (const sentence of text.split(/(?<=[。！？!?；;\n])/)) {
    let cur = '';
    for (const part of sentence.split(/(?<=[，,、：:])/)) {
      const clean = part.trim();
      if (!clean) continue;
      if (cur && [...(cur + clean)].length > max) {
        out.push(cur);
        cur = '';
      }
      cur += clean;
    }
    if (cur) out.push(cur);
  }
  return out.map((l) => l.replace(/[。，、；;,]$/u, '')).join('\n');
}

/** sfx: [{at, name, volume?}] or the node's text form */
function sfxText(v: unknown): string {
  const text = Array.isArray(v)
    ? v
        .map((x: Record<string, unknown>) => `${Number(x.at)} ${String(x.name)}${x.volume !== undefined ? ` ${Number(x.volume)}` : ''}`)
        .join('\n')
    : String(v);
  try {
    parseSfx(text, 1e9);
  } catch (e) {
    throw new ToolError((e as Error).message);
  }
  return text;
}

class ToolError extends Error {
  statusCode = 400;
}

function sceneParams(lang: 'zh' | 'en', s: Record<string, unknown>, film: Record<string, unknown>) {
  const engine: MotionEngine = (s.engine ?? film.engine) === 'html' ? 'html' : 'remotion';
  const style = engine === 'remotion' ? String(s.style ?? film.style ?? '') : '';
  if (style && !getStyle(style)) throw new ToolError(`unknown style "${style}" (see get_motion_guide)`);
  const code = String(s.code ?? '');
  if (!code.trim()) throw new ToolError('every scene needs code');
  const seconds = Number(s.seconds ?? 5);
  if (!(seconds >= 0.5 && seconds <= 120)) throw new ToolError('seconds must be 0.5-120');
  return {
    ...defaultParams('motion.scene', lang),
    engine,
    style,
    code,
    seconds,
    aspect: String(film.aspect ?? '16:9'),
    resolution: String(film.resolution ?? '1080'),
    fps: String(film.fps ?? '30'),
    safe_zone: safeZoneOf(film.safe_zone),
    caption_mode: captionModeOf(film.caption_mode),
    ...(s.sfx ? { sfx: sfxText(s.sfx) } : {}),
    ...(s.models !== undefined ? { models: modelsText(s.models) } : {}),
  };
}

/** A copy of a still with the short-video app's UI area shaded red (for the agent's own check) */
async function shadeSafeZone(file: string, z: { top: number; bottom: number; left: number; right: number }) {
  const out = file.replace(/\.png$/i, '-safe.png');
  const box = (x: string, y: string, w: string, h: string) => `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=red@0.32:t=fill`;
  const vf = [
    box('0', '0', 'iw', String(z.top)),
    box('0', `ih-${z.bottom}`, 'iw', String(z.bottom)),
    box('0', String(z.top), String(z.left), `ih-${z.top + z.bottom}`),
    box(`iw-${z.right}`, String(z.top), String(z.right), `ih-${z.top + z.bottom}`),
  ].join(',');
  await ffmpeg(['-i', file, '-vf', vf, out]);
  return out;
}

const captionModeOf = (v: unknown) => {
  if (v === undefined || v === null || v === '' || v === 'burn') return 'burn';
  if (v !== 'soft') throw new ToolError('caption_mode must be burn or soft');
  return 'soft';
};

const safeZoneOf = (v: unknown) => {
  if (v === undefined || v === null || v === '' || v === 'none') return 'none';
  if (!SAFE_ZONES.some((z) => z.id === v))
    throw new ToolError(`safe_zone must be none or one of ${SAFE_ZONES.map((z) => z.id).join(', ')}`);
  return String(v);
};

/** models: [{id: "m01", asset_id}] or the node's text form ("m01 <asset id>" per line) */
function modelsText(v: unknown): string {
  const list = Array.isArray(v)
    ? v.map((x: Record<string, unknown>) => `${String(x.id)} ${String(x.asset_id ?? x.assetId ?? '')}`)
    : String(v ?? '').split('\n');
  const lines = list.map((l) => l.trim()).filter(Boolean);
  for (const l of lines)
    if (!/^m\d{2}\s+\S+$/.test(l)) throw new ToolError(`models: write {id: "m01", asset_id} per 3D asset (got "${l}")`);
  return lines.join('\n');
}

export async function motionTool(tool: MotionTool, a: Record<string, any>, host: MotionToolHost): Promise<MotionToolResult> {
  if ((MODEL3D_TOOLS as readonly string[]).includes(tool)) return model3dTool(tool as Model3dTool, a, host);
  switch (tool) {
    case 'list_fonts': {
      const fonts = fontList().filter((f) => !a.lang || f.lang.includes(String(a.lang)) || (f as { user?: boolean }).user);
      return {
        reply: {
          fonts,
          how: 'Write the family in font-family / fontFamily exactly as listed (e.g. fontFamily: \'"LXGW WenKai", "Noto Sans SC", sans-serif\'). The renderer ships the named fonts with the scene (first use downloads them once); Noto Sans SC is always shipped as the fallback. Use at most 2–3 families per film: one for titles, one for body / captions.',
        },
      };
    }
    case 'get_motion_guide': {
      const styles = listStyles().map((s) => ({ id: s.id, name: s.name, cat: s.cat, fit: s.fit ?? s.summary, kit: s.kit }));
      const out: Record<string, unknown> = { guide: read('DIRECTOR.md'), styles };
      if (a.playbook === 'explainer') out.playbook = read('explainer-playbook.md');
      if (a.playbook === 'ad') out.playbook = read('ad-playbook.md');
      if (a.style) {
        const s = getStyle(String(a.style));
        if (!s) throw new ToolError(`unknown style "${a.style}"`);
        const docs = styleDocs(s);
        const demo = styleDemos(s)[0];
        out.style = {
          id: s.id,
          kit: s.kit,
          skill: docs.skill,
          remotion: docs.remotion,
          demo: demo && { id: demo.id, title: demo.title, seconds: demo.seconds, code: demoCode(s, demo.id) },
        };
      }
      return { reply: out };
    }
    case 'get_music_guide': {
      const ps = pluginSettings();
      return {
        reply: {
          guide: read('MUSIC.md'),
          moods: BGM_MOODS,
          plugins_enabled: ps.enabled,
          plugins: ps.enabled
            ? scannedPlugins()
                .plugins.filter((x) => x.ok)
                .map((x) => ({ name: x.name, vendor: x.vendor, format: x.format, kind: x.kind, path: x.path }))
            : [],
        },
      };
    }
    case 'check_music': {
      let project: Record<string, unknown> | null;
      try {
        project = parseArrangement(a.arrangement);
      } catch (e) {
        return { reply: { ok: false, error: `arrangement is not valid JSON: ${(e as Error).message}` } };
      }
      if (!project) throw new ToolError('arrangement is empty');
      try {
        const chk = await checkProject(project);
        const ex = await runMuser(['export-data', 'song.muser.json'], { work: chk.work, timeoutMs: 60_000 });
        fs.rmSync(chk.work, { recursive: true, force: true });
        let sections: { name: string; start: number; end?: number }[] = [];
        let length: number | undefined;
        try {
          const d = JSON.parse(ex.stdout);
          sections = (d.sections ?? []).map((x: Record<string, unknown>) => ({ name: x.name, start: x.start, end: x.end }));
          length = Number(d.duration ?? d.length ?? sections.at(-1)?.end) || undefined;
        } catch {
          /* no data */
        }
        const cues: number[] = Array.isArray(a.cues) ? a.cues.map(Number).filter(Number.isFinite) : [];
        const film = Number(a.film_seconds) || undefined;
        return {
          reply: {
            ok: true,
            validate: chk.validate,
            analyze: chk.analyze,
            sections,
            length_seconds: length,
            ...(cues.length
              ? {
                  cues: cues.map((c) => {
                    const near = sections.reduce((m, x) => (Math.abs(x.start - c) < Math.abs(m - c) ? x.start : m), Infinity);
                    return { at: c, nearest_section_start: near, off_seconds: Math.round((near - c) * 1000) / 1000 };
                  }),
                }
              : {}),
            ...(film && length && length < film
              ? { warning: `the arrangement is ${length.toFixed(2)} s, shorter than the film (${film} s): add bars or the end is silent` }
              : {}),
          },
        };
      } catch (e) {
        return { reply: { ok: false, error: String((e as Error).message).slice(0, 4000) } };
      }
    }
    case 'motion_preview': {
      const engine: MotionEngine = a.engine === 'html' ? 'html' : 'remotion';
      const [width, height] = SIZES[String(a.aspect ?? '16:9')] ?? SIZES['16:9'];
      const seconds = Number(a.seconds ?? 5);
      const style = engine === 'remotion' && a.style ? String(a.style) : undefined;
      if (style && !getStyle(style)) throw new ToolError(`unknown style "${style}"`);
      const times: number[] = Array.isArray(a.at) && a.at.length ? a.at.slice(0, 6).map(Number) : [0.5, seconds / 2, seconds - 0.1];
      const safe = safeInsets(safeZoneOf(a.safe_zone), width, height);
      try {
        const files = await renderStills(
          {
            engine,
            code: String(a.code ?? ''),
            width,
            height,
            fps: 30,
            seconds,
            style,
            props: a.text ? { text: String(a.text) } : {},
            models: a.models ? await sceneModels(modelsText(a.models), host) : undefined,
            safe,
          },
          times,
        );
        // With a safe zone: each still also comes with the app UI shaded in, to check nothing important sits under it
        const shaded = safe ? await Promise.all(files.map((f) => shadeSafeZone(f, safe).catch(() => null))) : [];
        // `file` is for the agent (it opens the PNG); `url` for the studio's guided view, under the project's media
        const urls = await Promise.all(files.map(async (f) => (host.stillUrl ? await host.stillUrl(f) : null)));
        return {
          reply: {
            ok: true,
            stills: files.map((f, i) => ({
              at: times[i],
              file: f,
              ...(urls[i] ? { url: urls[i] } : {}),
              ...(shaded[i] ? { with_safe_zone: shaded[i] } : {}),
            })),
            ...(safe
              ? {
                  safe_zone: {
                    id: a.safe_zone,
                    ...safe,
                    inside: { x: safe.left, y: safe.top, w: width - safe.left - safe.right, h: height - safe.top - safe.bottom },
                  },
                }
              : {}),
            note: safe
              ? 'Open each PNG and check it against the craft table. The with_safe_zone copies shade where the app UI covers the frame (red): no text, captions, faces or key visuals there.'
              : 'Open each PNG and check it against the craft table.',
          },
        };
      } catch (e) {
        if (e instanceof SceneScanError) return { reply: { ok: false, scan: e.findings } };
        return { reply: { ok: false, error: String((e as Error).message).slice(0, 3000) } };
      }
    }
    // Standalone instrumental from muser (no film): saved as an audio asset, rendered on this machine, free
    case 'make_music': {
      if (a.mood && !BGM_MOODS.includes(a.mood)) throw new ToolError(`mood must be one of ${BGM_MOODS.join(', ')}`);
      let arrangement: Record<string, unknown> | null;
      try {
        arrangement = parseArrangement(a.arrangement);
      } catch (e) {
        throw new ToolError(`arrangement is not valid JSON: ${(e as Error).message}`);
      }
      if (arrangement) {
        const problems = projectProblems(arrangement);
        if (problems.length) throw new ToolError(`arrangement cannot be used: ${problems.slice(0, 10).join('; ')}`);
      }
      if (!arrangement && !a.mood)
        throw new ToolError('give a mood, or your own arrangement (muser project JSON, checked with check_music)');
      const name = String(a.name ?? (host.lang === 'zh' ? '纯音乐' : 'Instrumental')).slice(0, 80);
      const graph: WorkflowGraph = {
        nodes: [
          {
            id: 'music',
            type: 'music.procedural',
            position: { x: 0, y: 0 },
            data: {
              label: host.lang === 'zh' ? '程序编曲（muser）' : 'Procedural music (muser)',
              params: {
                ...defaultParams('music.procedural', host.lang),
                ...(a.mood ? { mood: String(a.mood) } : {}),
                // Your own arrangement without a length: as long as it plays (not 60 s with silence after it)
                seconds: Math.min(
                  900,
                  Math.max(6, Math.round(Number(a.seconds) || (arrangement ? (projectSeconds(arrangement) ?? 60) : 60))),
                ),
                seed: Number(a.seed) || 0,
                ...(arrangement ? { arrangement: JSON.stringify(arrangement) } : {}),
              },
            },
          },
          { id: 'save', type: 'output.save', position: { x: 340, y: 0 }, data: { params: { name } } },
        ],
        edges: [{ id: 'e1', source: 'music', sourceHandle: 'audio', target: 'save', targetHandle: 'media' }],
      };
      return {
        save: { workflowId: a.workflow_id, name, description: a.description, graph },
        run: true,
        reply: {
          note: 'Rendering on this machine (free, usually under a minute); the user sees the progress card and gets an audio asset, no video.',
        },
      };
    }
    case 'create_motion_film': {
      const scenes = Array.isArray(a.scenes) ? a.scenes : [];
      if (!scenes.length) throw new ToolError('scenes is empty');
      if (scenes.length > MAX_SCENES)
        throw new ToolError(`at most ${MAX_SCENES} scenes per film (the compose node has ${MAX_SCENES} clip inputs)`);
      const graph: WorkflowGraph = { nodes: [], edges: [] };
      scenes.forEach((s: Record<string, unknown>, i: number) => {
        const id = `scene_${String(i + 1).padStart(2, '0')}`;
        graph.nodes.push({
          id,
          type: 'motion.scene',
          position: { x: 0, y: i * 220 },
          data: {
            label: String(s.title ?? `${host.lang === 'zh' ? '镜头' : 'Scene'} ${i + 1}`).slice(0, 40),
            params: sceneParams(host.lang, s, a),
          },
        });
        graph.edges.push({ id: `e_${id}`, source: id, sourceHandle: 'video', target: 'film', targetHandle: `clip_${i + 1}` });
        // Voice-over: TTS -> the scene's voice input (the scene then lasts as long as the voice). Captions: the narration
        // split into sentences, spread over the voice (free), or speech recognition of the voice (captions: "asr", exact timing)
        const narration = String(s.narration ?? '').trim();
        if (!narration) return;
        const nn = String(i + 1).padStart(2, '0');
        // Amazon Polly (no endpoint) or the voice endpoint (Qwen3-TTS / CosyVoice)
        const ttsType = a.tts === 'polly' ? 'audio.polly' : 'audio.tts';
        graph.nodes.push({
          id: `voice_${nn}`,
          type: ttsType,
          position: { x: -420, y: i * 220 },
          data: { params: { ...defaultParams(ttsType, host.lang), text: narration, ...(a.voice ? { voice: String(a.voice) } : {}) } },
        });
        graph.edges.push({ id: `e_voice_${nn}`, source: `voice_${nn}`, sourceHandle: 'audio', target: id, targetHandle: 'voice' });
        if (a.captions === false) return;
        if (a.captions === 'asr') {
          graph.nodes.push({
            id: `asr_${nn}`,
            type: 'audio.transcribe',
            position: { x: -210, y: i * 220 + 110 },
            data: { params: defaultParams('audio.transcribe', host.lang) },
          });
          graph.edges.push({
            id: `e_asr_in_${nn}`,
            source: `voice_${nn}`,
            sourceHandle: 'audio',
            target: `asr_${nn}`,
            targetHandle: 'audio',
          });
          graph.edges.push({ id: `e_asr_${nn}`, source: `asr_${nn}`, sourceHandle: 'srt', target: id, targetHandle: 'captions' });
        } else {
          graph.nodes.push({
            id: `cap_${nn}`,
            type: 'input.text',
            position: { x: -210, y: i * 220 + 110 },
            data: { label: host.lang === 'zh' ? '字幕' : 'Captions', params: { text: captionLines(narration) } },
          });
          graph.edges.push({ id: `e_cap_${nn}`, source: `cap_${nn}`, sourceHandle: 'text', target: id, targetHandle: 'captions' });
        }
      });
      // Background music from the deployed music model (ACE-Step / YuE2), instrumental, as long as the film
      // Film length estimate for the music: narrated scenes last as long as their voice (~4.5 Chinese characters a second)
      const total = scenes.reduce((t: number, s: Record<string, unknown>) => t + (s.narration ? 0 : Number(s.seconds ?? 5)), 0);
      const narrated = scenes.filter((s: Record<string, unknown>) => s.narration).length;
      // Narrated scenes take their length from the voice: estimate ~4.5 Chinese characters per second
      const est = scenes.reduce(
        (t: number, s: Record<string, unknown>) => t + (s.narration ? [...String(s.narration)].length / 4.5 + 0.4 : 0),
        total,
      );
      if (a.bgm_mood && !BGM_MOODS.includes(a.bgm_mood)) throw new ToolError(`bgm_mood must be one of ${BGM_MOODS.join(', ')}`);
      // Estimated scene starts: the music puts its sections / downbeats on them
      const cues: number[] = [];
      scenes.reduce((t: number, s: Record<string, unknown>) => {
        cues.push(Math.round(t * 100) / 100);
        return t + (s.narration ? [...String(s.narration)].length / 4.5 + 0.4 : Number(s.seconds ?? 5));
      }, 0);
      let arrangement: Record<string, unknown> | null;
      try {
        arrangement = parseArrangement(a.bgm_arrangement);
      } catch (e) {
        throw new ToolError(`bgm_arrangement is not valid JSON: ${(e as Error).message}`);
      }
      if (arrangement) {
        const problems = projectProblems(arrangement);
        if (problems.length) throw new ToolError(`bgm_arrangement cannot be used: ${problems.slice(0, 10).join('; ')}`);
      }
      if ((a.bgm_mood || arrangement) && !a.bgm_asset_id && !a.bgm_task_id) {
        graph.nodes.push({
          id: 'bgm_music',
          type: 'music.procedural',
          position: { x: -150, y: scenes.length * 220 },
          data: {
            label: host.lang === 'zh' ? '配乐' : 'Music',
            params: {
              ...defaultParams('music.procedural', host.lang),
              mood: String(a.bgm_mood ?? 'calm'),
              seconds: Math.max(6, Math.ceil(est + 1)),
              seed: Number(a.bgm_seed) || 0,
              cues: cues.join(', '),
              ...(arrangement ? { arrangement: JSON.stringify(arrangement) } : {}),
            },
          },
        });
        graph.edges.push({ id: 'e_bgm', source: 'bgm_music', sourceHandle: 'audio', target: 'film', targetHandle: 'bgm' });
      } else if (a.bgm_style && !a.bgm_asset_id && !a.bgm_task_id) {
        const y = scenes.length * 220;
        graph.nodes.push(
          { id: 'bgm_style', type: 'input.style', position: { x: -420, y }, data: { params: { style: String(a.bgm_style) } } },
          { id: 'bgm_lyrics', type: 'input.lyrics', position: { x: -420, y: y + 160 }, data: { params: { lyrics: '[Instrumental]' } } },
          {
            id: 'bgm_music',
            type: 'music.generate',
            position: { x: -150, y },
            data: {
              label: host.lang === 'zh' ? '配乐' : 'Music',
              params: {
                ...defaultParams('music.generate', host.lang),
                duration_seconds: Math.max(10, Math.ceil(est + (narrated ? 2 : 1))),
              },
            },
          },
        );
        graph.edges.push(
          { id: 'e_bgm_style', source: 'bgm_style', sourceHandle: 'style', target: 'bgm_music', targetHandle: 'style' },
          { id: 'e_bgm_lyrics', source: 'bgm_lyrics', sourceHandle: 'lyrics', target: 'bgm_music', targetHandle: 'lyrics' },
          { id: 'e_bgm', source: 'bgm_music', sourceHandle: 'audio', target: 'film', targetHandle: 'bgm' },
        );
      }
      graph.nodes.push({
        id: 'film',
        type: 'edit.compose',
        position: { x: 420, y: 0 },
        data: {
          label: host.lang === 'zh' ? '成片' : 'Film',
          params: {
            ...defaultParams('edit.compose', host.lang),
            transition: a.transition === 'fade' ? 'fade' : 'cut',
            ...(a.subtitles ? { subtitles: String(a.subtitles) } : {}),
          },
        },
      });
      // A song still being generated (compose_song task id): the film waits for it instead of rendering without music
      if (a.bgm_asset_id || a.bgm_task_id) {
        graph.nodes.push({
          id: 'bgm',
          type: 'input.audio',
          position: { x: 0, y: scenes.length * 220 },
          data: { params: a.bgm_asset_id ? { assetId: String(a.bgm_asset_id) } : { fromTaskId: String(a.bgm_task_id) } },
        });
        graph.edges.push({ id: 'e_bgm', source: 'bgm', sourceHandle: 'audio', target: 'film', targetHandle: 'bgm' });
      }
      return {
        save: {
          workflowId: a.workflow_id,
          name: String(a.name ?? (host.lang === 'zh' ? '代码动画片' : 'Code animation')),
          description: a.description,
          graph,
        },
        run: a.run !== false,
        reply: { scenes: graph.nodes.filter((n) => n.type === 'motion.scene').map((n) => ({ node_id: n.id, title: n.data.label })) },
      };
    }
    case 'motion_review_film': {
      const g = await host.getGraph(String(a.workflow_id));
      if (!g) throw Object.assign(new ToolError('workflow not found'), { statusCode: 404 });
      const outs = (await host.latestOutputs?.(String(a.workflow_id))) ?? {};
      const film = g.nodes.find((n) => n.type === 'edit.compose');
      if (!film) throw new ToolError('the workflow has no Compose node');
      const slots = g.edges
        .filter((e) => e.target === film.id && /^clip_\d+$/.test(e.targetHandle))
        .sort((x, y) => Number(x.targetHandle.slice(5)) - Number(y.targetHandle.slice(5)));
      const dir = path.join(STILLS_ROOT, `review-${String(a.workflow_id).slice(0, 12)}-${Date.now().toString(36)}`);
      fs.mkdirSync(dir, { recursive: true });
      const scenes = [];
      const rows: string[] = [];
      for (const [i, e] of slots.entries()) {
        const n = g.nodes.find((x) => x.id === e.source);
        const ref = outs[e.source]?.[e.sourceHandle] as { assetId?: string } | undefined;
        const file = ref?.assetId ? await host.assetPath?.(ref.assetId) : null;
        if (!n || !file) {
          scenes.push({ slot: i + 1, node_id: e.source, rendered: false });
          continue;
        }
        const sec = probeVideo(file).seconds;
        const stills: string[] = [];
        for (const f of [0.2, 0.55, 0.92]) {
          const png = path.join(dir, `${String(i + 1).padStart(2, '0')}-${Math.round(f * 100)}.png`);
          await extractFrame(file, Math.max(0, sec * f), png);
          stills.push(png);
        }
        const row = path.join(dir, `row-${i + 1}.png`);
        await ffmpeg([
          '-i',
          stills[0],
          '-i',
          stills[1],
          '-i',
          stills[2],
          '-filter_complex',
          '[0]scale=640:-2[a];[1]scale=640:-2[b];[2]scale=640:-2[c];[a][b][c]hstack=3',
          row,
        ]);
        rows.push(row);
        scenes.push({ slot: i + 1, node_id: n.id, type: n.type, title: n.data.label, seconds: Math.round(sec * 10) / 10, stills });
      }
      let sheet: string | null = null;
      if (rows.length) {
        sheet = path.join(dir, 'sheet.png');
        if (rows.length === 1) fs.copyFileSync(rows[0], sheet);
        else
          await ffmpeg([
            ...rows.flatMap((r) => ['-i', r]),
            '-filter_complex',
            `${rows.map((_, k) => `[${k}]`).join('')}vstack=${rows.length}`,
            sheet,
          ]);
      }
      return {
        reply: {
          sheet,
          scenes,
          note: 'Each row of the sheet is one scene (20% / 55% / 92% of its length). Check it against the craft table (K1-K9, C1-C3) of get_motion_guide, list only what must change, then fix scenes with update_motion_scene and run_workflow.',
        },
      };
    }
    case 'motion_reference_frames': {
      // Frames of a reference video (or the image itself) as one contact sheet, to study a look before writing a style
      const file = a.asset_id ? await host.assetPath?.(String(a.asset_id)) : null;
      if (!file || !fs.existsSync(file)) throw Object.assign(new ToolError('asset not found in this project'), { statusCode: 404 });
      const count = Math.min(12, Math.max(1, Number(a.count) || 8));
      const dir = path.join(STILLS_ROOT, `ref-${String(a.asset_id).slice(0, 12)}-${Date.now().toString(36)}`);
      fs.mkdirSync(dir, { recursive: true });
      const info = probeVideo(file);
      if (!(info.seconds > 0)) return { reply: { sheet: file, frames: [file], note: 'This is an image: open it directly.' } };
      const frames: string[] = [];
      for (let i = 0; i < count; i++) {
        const png = path.join(dir, `f${String(i).padStart(2, '0')}.png`);
        await extractFrame(file, ((i + 0.5) / count) * info.seconds, png);
        frames.push(png);
      }
      const cols = Math.min(4, count);
      const sheet = path.join(dir, 'sheet.png');
      const layout = frames.map((_, i) => `${(i % cols) * 480}_${Math.floor(i / cols) * 270}`).join('|');
      await ffmpeg([
        ...frames.flatMap((f) => ['-i', f]),
        '-filter_complex',
        `${frames.map((_, i) => `[${i}]scale=480:270:force_original_aspect_ratio=decrease,pad=480:270:(ow-iw)/2:(oh-ih)/2[f${i}]`).join(';')};${frames.map((_, i) => `[f${i}]`).join('')}xstack=inputs=${frames.length}:layout=${layout}:fill=black`,
        sheet,
      ]);
      return {
        reply: {
          sheet,
          frames,
          seconds: info.seconds,
          note: 'Study palette, typography, layout grammar, motion and texture; then write a style with save_motion_style. Learn the grammar, do not copy logos, characters or brand assets.',
        },
      };
    }
    case 'save_motion_style': {
      const id = `u-${String(a.id ?? a.name ?? '')
        .toLowerCase()
        .replace(/^u-/, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40)}`;
      if (id === 'u-') throw new ToolError('give the style an id in latin letters, e.g. "neon-grid"');
      const kit = splitFiles(String(a.kit ?? ''), 'remotion').map((f) => ({ name: f.name, code: f.text }));
      if (!kit.some((f) => f.name === 'index.ts' || f.name === 'index.tsx'))
        throw new ToolError('kit must contain index.ts (or index.tsx) exporting the components; scenes import it as ../../kit/<id>');
      // The kit is agent-written code: same safety scan as scene code
      const tmp = fs.mkdtempSync(path.join(STILLS_ROOT, 'kitscan-'));
      try {
        for (const f of kit) {
          fs.mkdirSync(path.dirname(path.join(tmp, f.name)), { recursive: true });
          fs.writeFileSync(path.join(tmp, f.name), f.code);
        }
        const { scan } = await import(SCAN_MODULE);
        const findings = scan(tmp);
        if (findings.length) return { reply: { ok: false, scan: findings } };
      } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
      }
      const s = saveUserStyle({
        id,
        name: String(a.name ?? id).slice(0, 40),
        summary: String(a.summary ?? '').slice(0, 400),
        skill: String(a.skill ?? ''),
        remotion: a.remotion ? String(a.remotion) : undefined,
        kit,
      });
      return {
        reply: { ok: true, style: s.id, kit_import: `../../kit/${s.kit}`, note: 'Use it as style in motion_preview / create_motion_film.' },
      };
    }
    case 'update_motion_scene': {
      const g = await host.getGraph(String(a.workflow_id));
      if (!g) throw Object.assign(new ToolError('workflow not found'), { statusCode: 404 });
      const n = g.nodes.find((x) => x.id === String(a.node_id) && x.type === 'motion.scene');
      if (!n) throw Object.assign(new ToolError('no code animation node with that id (see get_workflow)'), { statusCode: 404 });
      const p = n.data.params;
      if (a.code !== undefined) p.code = String(a.code);
      if (a.seconds !== undefined) p.seconds = Number(a.seconds);
      if (a.style !== undefined) {
        if (a.style && !getStyle(String(a.style))) throw new ToolError(`unknown style "${a.style}"`);
        p.style = String(a.style);
      }
      if (a.title) n.data.label = String(a.title).slice(0, 40);
      if (a.models !== undefined) p.models = modelsText(a.models);
      // The safe zone is a property of the whole film: set it on every scene
      if (a.safe_zone !== undefined) {
        const z = safeZoneOf(a.safe_zone);
        for (const x of g.nodes) if (x.type === 'motion.scene') x.data.params.safe_zone = z;
      }
      // So is the caption mode (in the picture, or a subtitle track of the film)
      if (a.caption_mode !== undefined) {
        const m = captionModeOf(a.caption_mode);
        for (const x of g.nodes) if (x.type === 'motion.scene') x.data.params.caption_mode = m;
      }
      sceneParams(host.lang, p, p); // validate
      return { save: { workflowId: String(a.workflow_id), graph: g }, run: !!a.run, reply: { node_id: n.id } };
    }
    default:
      throw new ToolError(`unknown tool ${tool}`);
  }
}
