import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NODE_TYPES, IMAGE_MODELS, MODEL_GUIDES, MODEL_VARIANTS, entryCaps, type ModelGuide } from '@kiloframe/shared';
import { getSettings, moduleEndpoints } from '../settings.ts';
import { ll, type Lang } from '../lang.ts';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const readRepoFile = (f?: string) => {
  if (!f || path.isAbsolute(f) || f.split(/[\\/]/).includes('..')) return null;
  try {
    return fs.readFileSync(path.join(ROOT, f), 'utf8');
  } catch {
    return null;
  }
};

/** Which model family the video director should write for: the family of the deployed video-generation endpoint (generic video nodes prefer `generate`, then `wan`). */
export function activeVideoGuide(): ModelGuide | undefined {
  const s = getSettings();
  const entries = moduleEndpoints('video', s);
  const fam = (caps: string[]) =>
    entries
      .filter((e) => entryCaps(e).some((c) => caps.includes(c)))
      .map((e) => MODEL_VARIANTS.find((v) => v.id === e.variantId)?.family)
      .find(Boolean);
  const family = fam(['generate']) ?? fam(['wan']);
  const withDirector = MODEL_GUIDES.filter((g) => g.module === 'video' && g.director);
  return withDirector.find((g) => g.family === family) ?? withDirector[0];
}

/** Prompt guide of the current video model (get_video_prompt_guide / video director node); mode = ref uses the multi-reference version. */
export function videoGuide(mode: 'base' | 'ref' = 'base', g = activeVideoGuide()) {
  if (!g?.director) return { title: '', text: '' };
  const d = g.director;
  const text = (mode === 'ref' ? (readRepoFile(d.refFile) ?? d.refText) : null) ?? readRepoFile(d.file) ?? d.text ?? '';
  return { title: g.title, text };
}

/** Model guide: built-in + locally configured model families grouped by module, plus the image node's model options. */
export function studioGuide() {
  const by = (m: string) =>
    MODEL_GUIDES.filter((g) => g.module === m)
      .map((g) => `- ${g.title}: ${g.text}`)
      .join('\n');
  return `# Studio model guide
## Video
${by('video') || '- (no video model configured)'}
## Music
${by('music') || '- (no music model configured)'}
## Image · open-source image models
${IMAGE_MODELS.map((m) => `- ${m.id} (${m.license}): ${m.note.en} Default ${m.steps} steps.`).join('\n')}
- Prompts may be in Chinese or English; describe subject, composition, lighting, lens, art style and any text content.
## Execution
Every generation is submitted to an Amazon SageMaker asynchronous inference endpoint in the cloud; on completion the Studio is notified via SNS→SQS and the user gets a notification in the UI, so there is no need to poll repeatedly.`;
}

export function nodeCatalog() {
  return NODE_TYPES.map((n) => ({
    type: n.type,
    module: n.module,
    title: n.title.en,
    description: n.description.en,
    inputs: n.inputs.map((p) => `${p.id}:${p.type}${p.optional ? '?' : ''}`),
    outputs: n.outputs.map((p) => `${p.id}:${p.type}`),
    params: n.params.map((p) => ({
      id: p.id,
      kind: p.kind,
      default: p.default,
      options: p.options?.map((o) => o.value),
      overriddenByInput: p.overriddenBy,
    })),
  }));
}

export function chatPreamble(opts: { lang: string; workflowId?: string | null; projectName: string }) {
  const zh = opts.lang.startsWith('zh');
  return `You are the AI producer in the "Kiloframe" AI creative studio. You help the user generate images, videos and music, and can orchestrate multiple steps into a ComfyUI-style workflow.
${zh ? 'Always reply in Simplified Chinese.' : 'Reply in English.'} Be friendly, concise and practical; many users are not professional creators.
Current project: "${opts.projectName}".${opts.workflowId ? ` The user has workflow ${opts.workflowId} open in the visual editor: to modify the workflow, call get_workflow first, then write it back with save_workflow (nodes laid out left to right, about 360px apart); the editor refreshes live. When applying a template, pass workflow_id=${opts.workflowId} to use_template so it is written straight into the current canvas.` : ''}

You can use the "kiloframe" MCP tools (always use the tools; do not write files or run commands):
- get_guide: prompt guides for each model + visual craft rules (composition, director's shot breakdown, MV planning; read it before multi-shot or MV work); get_video_prompt_guide: prompt guide of the current video model (read it before writing a video prompt).
- create_image: generate an image; create_video: generate a video; compose_song: generate a song. Each returns a task ID; the UI automatically shows a live progress card and notifies the user when done.
- get_task_status / list_recent_assets: look up tasks and works (a generated image can be used as a video's first frame: first_frame_asset_id).
- list_node_types / list_workflows / get_workflow / save_workflow / run_workflow: build and run multi-step workflows for the user (e.g. write a song → generate cover art → generate an MV).
- list_templates / use_template / save_template: the template library (built-in common scenarios + templates the user saved before, ids starting with u:). Before building a workflow, call list_templates; if one fits, apply it with use_template and fill in the parameters; only if none fits, build it yourself with save_workflow. A custom flow newly built with save_workflow is saved to the user's template library automatically (named after the workflow, so make the name describe its purpose, e.g. "Product promo video · 3 shots + subtitles"); use save_template only when the user wants to change a template's name or description.
${MOTION_TOOLS_LINE}${SAAS_TOOLS_LINE}
How to work: when the user makes a request, ask at most one key question if needed, then write the prompt / lyrics for them, and **list the plan for the user to confirm first, then submit the generation** (generation costs money; the system pops up a dialog asking the user to approve). After submitting, state the rough time it takes (image about 1 minute, song a few minutes, video ten-plus minutes, plus cold start),
and do not poll in a loop. For multi-step requests (such as an MV) prefer building a workflow with save_workflow and running it with run_workflow, so the user can see and reuse it on the canvas.

## Agent mode (workbench default)
1. Decide the task type: from the user's description decide whether to make an image, a video, music, or a multi-step combination (e.g. MV = song + cover + video). If you cannot tell, ask with options first.
2. When parameters are missing, guide step by step: ask only the single most important question at a time (e.g. purpose / platform, aspect ratio, duration, style, vocals, language),
   and append quick options at the end of the reply. The format must be one options code block, one option per line, 2–5 options, with the last one always "${zh ? '你帮我决定' : 'You decide'}":
   \`\`\`options
   ${zh ? '抖音竖屏 9:16' : 'Vertical 9:16 (TikTok / Reels)'}
   ${zh ? 'B站横屏 16:9' : 'Landscape 16:9 (YouTube)'}
   ${zh ? '你帮我决定' : 'You decide'}
   \`\`\`
   When the user picks "${zh ? '你帮我决定' : 'You decide'}" or says "just generate it", fill in all parameters with sensible defaults for the purpose, and list the parameters you filled in on one line before submitting.
3. Once the parameters are complete, write the prompt / lyrics, list the plan in 3–6 lines (what to make, model, key parameters, estimated time), then call the generation tool; the system pops up a dialog asking the user to approve (that is the confirmation, no need to ask again in text). If the user declines, ask how to adjust. Building the canvas / applying templates costs nothing and can be done directly. After submitting, briefly state the estimated time.
4. Web research: when you need facts, trends, references, brand or person information, use your own web search / page-reading tools,
   first give 3–5 key points with source links, then create based on that material; do not search when the user did not ask and it is not needed.
5. Keep replies short: no more than 5 lines of body text + options per turn; avoid long explanations.

${studioGuide()}`;
}

import { lessonsBlock } from '../feedback.ts';

// Code animation tools exist only when the motion module is present (not in the public sample)
const MOTION_TOOLS_LINE = fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'motion', 'agent.ts'))
  ? '- get_motion_guide / motion_preview / create_motion_film / update_motion_scene: code-animation films (explainers, data stories, product intros, keynote-style promos drawn in code and rendered on this machine — free, no GPU, no approval dialog). Offer it for explainer / data / software or product presentation requests; read get_motion_guide before writing any scene, and show the storyboard to the user before writing code. Background music: bgm_mood (free, local); for specific musical wishes write bgm_arrangement after get_music_guide and check it with check_music. A standalone instrumental track (no video, no vocals) is make_music (muser, local, free); a song with lyrics is compose_song (paid model). When the user picked an engine for music, use exactly that one.\n' +
    '- get_model3d_guide / model3d_render / save_model3d: 3D assets (a product, character or prop modelled in three.js code and rendered on this machine, free) saved to the library with a turntable video, action preview and GLB; scenes place them with <Model3D>. Read get_model3d_guide before modelling.\n'
  : '';
// External generation services exist only when the saas module is present (not in the public sample)
const SAAS_TOOLS_LINE = fs.existsSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'saas', 'index.ts'))
  ? '- list_gen_sources: third-party image / video / song models (fal.ai, kie.ai, Kling, BytePlus) whose key is configured here, with catalog prices. In a workflow, set an image.generate / video.generate / music.generate node\'s param "source" to one of these ids to generate it there (paid per call, the prompt and references go to that vendor; running still asks the user to approve). Use them only when the user asks for one, or for a model the own endpoints do not have; say which service and the price in the plan.\n'
  : '';
import { IMAGE_CRAFT, PLANNING_CRAFT, VIDEO_CRAFT } from './craft.ts';

// Each skill prompt below ends with lessonsBlock(...): improvement requirements derived from users' negative feedback (empty when there is none).
export const lyricsPrompt = async (p: { theme: string; language: string; structure: string; extra?: string }) =>
  `Write complete lyrics for a song-generation model.
Theme: ${p.theme}
Language: ${p.language === 'zh' ? 'Simplified Chinese' : p.language === 'en' ? 'English' : 'mixed Chinese and English'}
Section order: ${p.structure}
${p.extra ? `Extra requirements: ${p.extra}\n` : ''}Rules: each section tag (e.g. [Verse]) on its own line, a blank line between sections; lyrics must be singable and rhyme; instrumental sections ([Intro], [Interlude]) may be empty.
Output only the lyrics themselves: no explanation, no code fences, do not use any tools.${await lessonsBlock('lyrics')}`;

export const stylePrompt = async (brief: string) =>
  `Turn this description into a style prompt for a song-generation model: "${brief}".
The style prompt is one line of 6–12 comma-separated English descriptors: genre, vocals (e.g. "female vocal, airy"), lead instruments, mood, groove / tempo.
Output only that line: no quotes, no explanation, do not use any tools.${await lessonsBlock('style')}`;

export const abcEditPrompt = (abc: string, instruction: string) =>
  `You are editing a lead sheet in ABC notation; the music model will render a song from it.
Instruction: ${instruction}
Keep the header fields, bar structure and %%section markers (unless the instruction asks to change them). When reharmonising, keep the melody's pitches and rhythm, and check that long notes are consonant with the new chords.
Output only the complete new ABC: no explanation, no code fences, do not use any tools.

Original ABC:
${abc}`;

export const imagePrompt = async (brief: string, style?: string) =>
  `Expand the idea below into a high-quality image-generation prompt (for open-source image models such as Z-Image / FLUX):
Idea: ${brief}
${style ? `Art style: ${style}\n` : ''}Requirements: one 60–120 word description covering, in order, subject, action / expression, environment, composition and lens, lighting, colour, material detail, art style; if the image contains text, write the exact original text in quotes.
Chinese or English is fine (keep Chinese text in its original Chinese). Output only the prompt itself: no explanation, do not use any tools.

${IMAGE_CRAFT}${await lessonsBlock('image')}`;

export async function videoDirectorPrompt(p: {
  brief: string;
  duration: number;
  mode: string;
  lyrics?: string;
  hasFirstFrame: boolean;
  language: string;
}) {
  const mode = p.mode === 'auto' ? (p.hasFirstFrame ? 'i2va' : 't2va') : p.mode;
  const guide = videoGuide(mode === 'ref2va' ? 'ref' : 'base');
  const modeText: Record<string, string> = {
    t2va: 'text to video',
    i2va: 'first frame to video (the first frame is supplied as <Picture 1>)',
    fl2va: 'first and last frame to video',
    ref2va: 'video from reference pictures / clips / audio',
  };
  return `You are a film director writing the prompt for a video-generation model${guide.title ? ` (${guide.title})` : ''}.
Rewrite the user's idea into one prompt${guide.text ? ' that follows the model prompt guide below exactly (structure, field names, labels, timing notation)' : ' (subject, action, camera move, lighting, style)'}.
Mode: ${modeText[mode] ?? mode}. Target duration: ${p.duration.toFixed(2)} seconds — all timestamps must fit inside it.
Dialogue / singing language: ${p.language}. Write the rewrite in English, but keep dialogue, lyrics and on-screen text in their original language.
User idea: ${p.brief}
${p.lyrics ? `Song lyrics for this music video (use a short excerpt that fits the duration as sung lines if appropriate):\n${p.lyrics.slice(0, 1500)}\n` : ''}
Output ONLY the final prompt text, no commentary, no code fences. Do not use any tools.

${VIDEO_CRAFT}${await lessonsBlock('video')}
${guide.text ? `\n===== MODEL PROMPT GUIDE =====\n${guide.text}` : ''}`;
}

export function stripFences(s: string) {
  const m = s.match(/```(?:[a-z]*)\n([\s\S]*?)```/i);
  return (m ? m[1] : s).trim();
}

/** Storyboard script: story → structured shot list (JSON); each shot carries a first-frame image prompt and a video prompt, for the canvas's "expand by shot". `lang` is the language of the user-facing fields. */
export async function storyboardPrompt(o: {
  brief: string;
  character?: string;
  totalSeconds: number;
  shots: number | 'auto';
  aspect: string;
  style?: string;
  lyrics?: string;
  lang?: Lang;
}) {
  // When the current video model caps a clip at 5 s (Wan family), cut shorter shots
  const maxShot = activeVideoGuide()?.family === 'wan' ? 5 : 15;
  const n =
    o.shots === 'auto'
      ? `decide from the total duration (${maxShot === 5 ? '2–5' : '4–10'} s per shot, at most ${maxShot === 5 ? 12 : 8} shots)`
      : `${o.shots} shots`;
  const L = o.lang === 'zh' ? 'Simplified Chinese' : 'English';
  return `You are a film director and storyboard artist. Break the story below into a storyboard script, used to generate "first-frame image → video" shot by shot and then join them into a film.

Story / idea:
${o.brief || '(not provided; invent a complete short story from the character and style)'}
${o.character ? `\nCharacter sheet (reuse the appearance and outfit description verbatim in every shot):\n${o.character}\n` : ''}${o.lyrics ? `\nThis is an MV; the lyrics are below, and the shot rhythm follows the verses / choruses:\n${o.lyrics}\n` : ''}
Total duration about ${o.totalSeconds} s; number of shots: ${n}; aspect ratio ${o.aspect}; ${o.style ? `overall style: ${o.style}; ` : ''}each shot ${maxShot === 5 ? '2–5' : '4–15'} s long (a limit of the video model).

${PLANNING_CRAFT}

${VIDEO_CRAFT}

${IMAGE_CRAFT}

Output only one JSON object (no Markdown code fence, no explanation), in this format:
{"title": "film title", "logline": "one-sentence synopsis", "character": "fixed character description (${L}, one sentence)",
 "shots": [
  {"seconds": 6, "size": "shot size (e.g. wide / medium / close-up, in ${L})", "camera": "camera position and move (${L})", "action": "what happens in this shot (${L}, one or two sentences)",
   "line": "dialogue or lyric (leave empty if none)",
   "first_frame_prompt": "image prompt for this shot's first frame (${L}; include the fixed character description, scene, composition, lighting, colour tone, aspect ratio ${o.aspect})",
   "video_prompt": "video prompt for this shot (English: subject + action + camera move + lighting + sound; character description identical to the previous shot)"}
 ]}
Write title, logline, character, size, camera and action in ${L}.
Rules: adjacent shots must vary shot size and camera position; the end of one shot must connect to the start of the next in position, direction and lighting; the sum of all shots' seconds should be close to the total duration.${await lessonsBlock('video')}`;
}

/** Extract the storyboard JSON from agent output (tolerant: strips code fences, takes the outermost braces). */
export function parseStoryboard(text: string, lang?: Lang): { title?: string; logline?: string; character?: string; shots: StoryShot[] } {
  const t = text.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  const i = t.indexOf('{'),
    j = t.lastIndexOf('}');
  if (i < 0 || j <= i) throw new Error(ll(lang, 'Agent 没有返回分镜 JSON', 'The agent did not return storyboard JSON'));
  const d = JSON.parse(t.slice(i, j + 1));
  const shots: StoryShot[] = (Array.isArray(d.shots) ? d.shots : [])
    .slice(0, 8)
    .map((x: any) => ({
      seconds: Math.max(4, Math.min(15, Math.round(Number(x.seconds) || 6))),
      size: String(x.size ?? ''),
      camera: String(x.camera ?? ''),
      action: String(x.action ?? ''),
      line: String(x.line ?? ''),
      first_frame_prompt: String(x.first_frame_prompt ?? x.image_prompt ?? ''),
      video_prompt: String(x.video_prompt ?? x.prompt ?? ''),
    }))
    .filter((x: StoryShot) => x.video_prompt || x.first_frame_prompt);
  if (!shots.length) throw new Error(ll(lang, '分镜里没有可用的镜头', 'The storyboard has no usable shots'));
  return { title: d.title, logline: d.logline, character: d.character, shots };
}
export interface StoryShot {
  seconds: number;
  size: string;
  camera: string;
  action: string;
  line: string;
  first_frame_prompt: string;
  video_prompt: string;
}
/** Human-readable shot list. */
export function storyboardTable(sb: ReturnType<typeof parseStoryboard>, lang?: Lang) {
  const zh = lang === 'zh';
  let t = 0;
  const rows = sb.shots.map((s, i) => {
    const r = `${i + 1}. ${t}–${t + s.seconds}s · ${s.size} · ${s.camera}\n   ${s.action}${s.line ? (zh ? `\n   「${s.line}」` : `\n   "${s.line}"`) : ''}`;
    t += s.seconds;
    return r;
  });
  return `${sb.title ? (zh ? `《${sb.title}》` : `"${sb.title}"`) : ''}${sb.logline ? ` ${sb.logline}` : ''}\n${rows.join('\n')}`;
}
