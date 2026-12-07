// Node executors for code-generated animation (loaded lazily by tasks.ts).
import fs from 'node:fs';
import path from 'node:path';
import { safeInsets, type MediaRef } from '@kiloframe/shared';
import { renderScene, SceneScanError, type MotionEngine } from './render.ts';
import { getStyle } from './styles.ts';
import { parseCues, probeVideo } from '../videotools.ts';
import { ffmpeg } from '../media.ts';
import { moodProject, parseArrangement, projectSeconds, renderProject } from './music.ts';
import { manifest } from './muser.ts';
import { mixSfx, parseSfx } from './sfx.ts';
import { sceneModels } from './model3d-agent.ts';

/** Seconds of silence after the voice-over before the scene ends (cuts land after the last word) */
export const VOICE_TAIL = 0.4;

export { listStyles, getStyle, styleDocs, styleDemos } from './styles.ts';
export { renderScene, splitFiles, SceneScanError } from './render.ts';

/** What the executor needs from tasks.ts (passed in to avoid an import cycle) */
export interface MotionHost {
  taskId: string;
  projectId: string;
  nodeId: string;
  title: string;
  /** Not a film's music bed (a track on its own) */
  standalone?: boolean;
  params: Record<string, unknown>;
  inputs: Record<string, unknown>;
  signal: AbortSignal;
  update(patch: { stage?: string; message?: string; progress?: number }): void;
  log(m: string, level?: 'info' | 'warn' | 'error'): void;
  tl(zh: string, en: string): string;
  outDir(): string;
  assetFile(ref: unknown, kind: 'image' | 'video' | 'audio'): Promise<{ path: string; id: string } | null>;
  createAsset(a: { kind: string; name: string; filePath: string; mime: string; meta: unknown }): Promise<string>;
  /** How a scene is rendered (default: this machine's renderer); the cloud renders through RenderRunner */
  render?(job: Parameters<typeof renderScene>[0], opts: Parameters<typeof renderScene>[1]): ReturnType<typeof renderScene>;
}

const SIZES: Record<string, Record<string, [number, number]>> = {
  '16:9': { '1080': [1920, 1080], '720': [1280, 720] },
  '9:16': { '1080': [1080, 1920], '720': [720, 1280] },
  '1:1': { '1080': [1080, 1080], '720': [720, 720] },
  '4:3': { '1080': [1440, 1080], '720': [960, 720] },
  '3:4': { '1080': [1080, 1440], '720': [720, 960] },
  '4:5': { '1080': [1080, 1350], '720': [720, 900] },
};
const RULE_ZH: Record<string, string> = {
  'network-api': '联网接口（fetch / XHR / WebSocket 等）',
  'external-url': '外部地址',
  'dynamic-import': '动态 import',
  navigation: '页面跳转 / 弹窗',
  iframe: 'iframe / object / embed',
  eval: 'eval / new Function',
  nondeterministic: '随机数 / 当前时间 / 定时器（画面必须只由时间决定）',
  'forbidden-file': '构建配置文件',
  symlink: '符号链接',
};

export async function motionSceneNode(h: MotionHost) {
  const p = h.params;
  const engine: MotionEngine = p.engine === 'html' ? 'html' : 'remotion';
  const code = String(p.code ?? '');
  if (!code.trim()) throw new Error(h.tl('没有场景代码', 'The scene has no code'));
  const [width, height] = SIZES[String(p.aspect)]?.[String(p.resolution)] ?? SIZES['16:9']['1080'];
  const fps = [24, 25, 30, 60].includes(Number(p.fps)) ? Number(p.fps) : 30;
  // Voice-over: the scene lasts as long as the voice (+ a short tail) unless "fit to voice" is off
  const voice = await h.assetFile(h.inputs.voice, 'audio');
  const voiceSec = voice ? probeVideo(voice.path).seconds : 0;
  const fit = voice && voiceSec > 0 && p.fit_voice !== false;
  const seconds = Math.min(120, Math.max(0.5, fit ? Math.ceil((voiceSec + VOICE_TAIL) * 10) / 10 : Number(p.seconds) || 5));
  if (fit) h.log(h.tl(`时长跟随配音：${seconds}s`, `Duration follows the voice-over: ${seconds}s`));
  // Captions for the style kit's captionsOf("01"): SRT (e.g. from speech recognition of the voice-over) or one line per caption
  const captionText = typeof h.inputs.captions === 'string' ? h.inputs.captions : '';
  const captions = captionText.trim()
    ? parseCues(captionText, voiceSec || seconds).map((c) => ({ text: c.text, from: c.start, to: c.end }))
    : [];
  const soft = p.caption_mode === 'soft';
  if (soft && captions.length)
    h.log(
      h.tl(
        `外挂字幕：${captions.length} 条不画进画面，交给成片的字幕轨`,
        `Soft captions: ${captions.length} kept out of the picture, for the film's subtitle track`,
      ),
    );
  const style = engine === 'remotion' && p.style ? String(p.style) : undefined;
  if (style && !getStyle(style)) throw new Error(h.tl(`找不到画风 ${style}`, `Unknown style ${style}`));

  const props: Record<string, unknown> = {};
  const files: { name: string; path: string }[] = [];
  if (typeof h.inputs.text === 'string' && h.inputs.text.trim()) props.text = h.inputs.text;
  const img = await h.assetFile(h.inputs.image, 'image');
  if (img) {
    const name = `images/input${path.extname(img.path).toLowerCase() || '.png'}`;
    files.push({ name, path: img.path });
    props.image = name;
  }

  // Saved 3D assets placed with <Model3D id="m01" …> ("m01 <asset id>" per line)
  const models =
    engine === 'remotion' && String(p.models ?? '').trim()
      ? await sceneModels(String(p.models), {
          assetPath: async (id) => {
            try {
              return (await h.assetFile(id, 'video'))?.path ?? null;
            } catch {
              return null;
            }
          },
        })
      : [];
  if (models.length)
    h.log(
      h.tl(
        `3D 素材：${models.map((m) => `${m.id} ${m.name}`).join('、')}`,
        `3D assets: ${models.map((m) => `${m.id} ${m.name}`).join(', ')}`,
      ),
    );

  // Short-video safe zone: kit captions keep clear of it, scene code reads SAFE
  const safe = engine === 'remotion' || engine === 'html' ? safeInsets(p.safe_zone, width, height) : null;
  if (safe)
    h.log(
      h.tl(
        `安全区 ${p.safe_zone}：上 ${safe.top} / 下 ${safe.bottom} / 左 ${safe.left} / 右 ${safe.right} px`,
        `Safe zone ${p.safe_zone}: top ${safe.top} / bottom ${safe.bottom} / left ${safe.left} / right ${safe.right} px`,
      ),
    );
  parseSfx(String(p.sfx ?? ''), 1e9); // fail fast on a typo before rendering
  h.update({ stage: 'running', message: h.tl('准备渲染', 'Preparing render'), progress: 0.02 });
  let r: Awaited<ReturnType<typeof renderScene>>;
  try {
    r = await (h.render ?? renderScene)(
      { engine, code, width, height, fps, seconds, style, props, files, captions: soft ? [] : captions, models, safe },
      {
        signal: h.signal,
        log: (m) => h.log(m),
        onProgress: (x) => h.update({ stage: 'running', message: h.tl('渲染中', 'Rendering'), progress: Math.min(0.98, x) }),
      },
    );
  } catch (e) {
    if (e instanceof SceneScanError)
      throw new Error(
        h.tl(
          `场景代码没通过安全检查：${e.findings.map((f) => `${f.file}:${f.line} ${RULE_ZH[f.rule] ?? f.rule}`).join('；')}`,
          `The scene code failed the safety scan: ${e.findings.map((f) => `${f.file}:${f.line} ${f.rule}`).join('; ')}`,
        ),
        { cause: e },
      );
    throw e;
  }
  const out = path.join(h.outDir(), 'scene.mp4');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const cues = parseSfx(String(p.sfx ?? ''), seconds);
  if (cues.length) {
    // Effects on top of the voice-over (or of silence); the picture stays as rendered
    await mixSfx(r.file, voice?.path ?? null, cues, seconds, out);
  } else if (voice) {
    // The picture is silent; the voice-over goes in as the clip's audio (Compose keeps it and ducks the music under it)
    await ffmpeg(
      [
        '-i',
        r.file,
        '-i',
        voice.path,
        '-map',
        '0:v',
        '-map',
        '1:a',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-af',
        'apad',
        '-t',
        String(seconds),
        out,
      ],
      120_000,
    );
  } else fs.copyFileSync(r.file, out);
  const name = `${h.title} · ${seconds}s`;
  const assetId = await h.createAsset({
    kind: 'video',
    name,
    filePath: out,
    mime: 'video/mp4',
    meta: {
      module: 'video',
      motion: {
        engine,
        style,
        voice: voice?.id,
        captions: captions.length,
        // Soft captions: not in the picture; the Compose node lays them out as the film's subtitle track
        ...(soft && captions.length ? { soft: true, cues: captions.map((c) => ({ start: c.from, end: c.to, text: c.text })) } : {}),
      },
      width,
      height,
      seconds,
      fps,
      format: 'mp4',
    },
  });
  h.log(
    r.cached
      ? h.tl(`代码和参数没变，复用上次的渲染结果`, `Code and settings unchanged: reused the previous render`)
      : h.tl(
          `渲染完成：${width}×${height} · ${seconds}s · 用时 ${r.seconds.toFixed(1)}s`,
          `Rendered ${width}×${height} · ${seconds}s in ${r.seconds.toFixed(1)}s`,
        ),
  );
  return { video: { assetId, kind: 'video', name, width, height, seconds, format: 'mp4' } satisfies MediaRef };
}

/** Scene starts in seconds from a param: array, or text "0, 4.2, 9.6" */
export function parseCueTimes(v: unknown): number[] {
  const xs = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,，;]+/) : [];
  return xs
    .map(Number)
    .filter((x) => Number.isFinite(x) && x >= 0)
    .slice(0, 200);
}

/** music.procedural: instrumental arranged and rendered by muser on this machine (free). The mood generator, or the agent's own arrangement */
export async function bgmNode(h: MotionHost) {
  const p = h.params;
  const asked = Math.min(900, Math.max(6, Number(p.seconds) || 30));
  const arrangementEarly = parseArrangement(p.arrangement);
  // A track on its own (not a film's bed, which must match the film): an arrangement shorter than the length set plays
  // to its end instead of being padded with silence
  const natural = arrangementEarly ? projectSeconds(arrangementEarly) : null;
  const standalone = h.standalone !== false;
  const seconds = natural && standalone && natural < asked - 4 ? Math.max(6, Math.ceil(natural)) : asked;
  const mood = String(p.mood ?? 'calm');
  const lift = p.lift_at === null || p.lift_at === undefined || p.lift_at === '' ? undefined : Number(p.lift_at);
  const arrangement = arrangementEarly;
  h.update({ stage: 'running', message: h.tl('编曲并渲染配乐', 'Arranging and rendering music'), progress: 0.2 });
  const gen = arrangement
    ? null
    : moodProject({
        seconds,
        mood,
        seed: Number(p.seed) || 0,
        bpm: Number(p.bpm) || undefined,
        key: String(p.key ?? '').trim() || undefined,
        liftAt: lift,
        cues: parseCueTimes(p.cues),
      });
  const project = arrangement ?? gen!.project;
  const out = path.join(h.outDir(), 'music.mp3');
  fs.writeFileSync(path.join(h.outDir(), 'music.muser.json'), JSON.stringify(project, null, 1));
  const r = await renderProject(project, out, { seconds, signal: h.signal, analyze: !!arrangement });
  const label = gen ? `${mood} · ${gen.bpm} BPM · ${gen.key}` : h.tl('Agent 编曲', 'agent arrangement');
  const name = `${h.title} · ${gen ? mood : 'arrangement'} ${seconds}s`;
  const assetId = await h.createAsset({
    kind: 'audio',
    name,
    filePath: out,
    mime: 'audio/mpeg',
    meta: {
      module: 'music',
      procedural: gen
        ? { engine: `muser ${manifest().version}`, mood, bpm: gen.bpm, key: gen.key, seed: Number(p.seed) || 0, chords: gen.chords }
        : { engine: `muser ${manifest().version}`, arrangement: true },
      sections: gen?.sections,
      seconds,
      lufs: r.lufs,
      format: 'mp3',
    },
  });
  h.log(
    h.tl(
      `配乐：${label} · ${seconds}s · 渲染 ${r.renderSeconds.toFixed(1)}s · ${r.lufs} LUFS`,
      `Music: ${label} · ${seconds}s · rendered in ${r.renderSeconds.toFixed(1)}s · ${r.lufs} LUFS`,
    ),
  );
  if (r.analyze) h.log(`muser analyze: ${JSON.stringify(r.analyze).slice(0, 3000)}`);
  return { audio: { assetId, kind: 'audio', name, seconds, format: 'mp3' } satisfies MediaRef };
}
