#!/usr/bin/env node
// stdio MCP server handed to ACP agents. Every tool proxies to the local studio API
// (loopback) with a per-session capability token scoped to one user/project/chat.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const API = process.env.KILOFRAME_API ?? process.env.MUSE_API ?? 'http://127.0.0.1:8787';
const TOKEN = process.env.KILOFRAME_AGENT_TOKEN ?? process.env.MUSE_AGENT_TOKEN;
if (!TOKEN) {
  console.error('KILOFRAME_AGENT_TOKEN missing');
  process.exit(1);
}

async function call(tool, args) {
  let res;
  let pending;
  // 202 {pending}: the user has not answered the approval dialog yet and the studio's request limit came first (cloud).
  // Call again with the dialog's id to keep waiting on the same dialog; the studio ends the wait when the turn ends.
  for (;;) {
    res = await fetch(`${API}/api/agent-tools/${tool}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${TOKEN}`,
        ...(pending ? { 'x-kiloframe-approval': pending } : {}),
      },
      body: JSON.stringify(args ?? {}),
    });
    if (res.status !== 202) break;
    const body = await res.json().catch(() => ({}));
    if (typeof body?.pending !== 'string') break;
    pending = body.pending;
  }
  const text = await res.text().catch(() => '');
  if (!res.ok) return { isError: true, content: [{ type: 'text', text: `error ${res.status}: ${text}` }] };
  return { content: [{ type: 'text', text }] };
}

const server = new McpServer({ name: 'kiloframe', version: '0.3.0' });
const sampling = z
  .object({
    temperature: z.number().optional(),
    top_p: z.number().optional(),
    top_k: z.number().int().optional(),
    repetition_penalty: z.number().optional(),
    penalty_window: z.number().int().optional(),
    min_tokens: z.number().int().optional(),
    max_tokens: z.number().int().optional(),
  })
  .optional()
  .describe('Token sampling (some music models only; ignored by ACE-Step)');

server.registerTool(
  'get_guide',
  {
    description: 'Guide for the configured image, video and music models and how cloud async execution works.',
    inputSchema: {},
  },
  () => call('get_guide'),
);
server.registerTool('list_node_types', { description: 'Catalog of workflow node types with ports and params.', inputSchema: {} }, () =>
  call('list_node_types'),
);
server.registerTool(
  'request_budget',
  {
    description:
      'Ask the user ONCE to approve the cost of every paid step in your plan (images, videos, songs, workflow runs). The user sees one dialog listing each item and the total, and may approve, change counts / remove items, ask for changes in chat, or edit the plan on the canvas. ' +
      'After approval, the listed steps run without further dialogs while they fit in the approved budget. Songs: write the lyrics first and put them in the compose_song item (args.lyrics / style / title); the user sees them in the dialog, and compose_song then sings the approved lyrics. ' +
      'Returns {approved, totalUsd, limitUsd, plan?, lyrics_rewritten?, feedback?, changing_on_canvas?, message}.',
    inputSchema: {
      items: z
        .array(
          z.object({
            tool: z.enum(['create_image', 'create_video', 'compose_song', 'run_workflow']).describe('The paid tool this step will call'),
            label: z.string().describe('Short human-readable description in the user\'s language, e.g. "主题曲《透镜 Rap》约 2 分钟"'),
            count: z.number().int().min(1).max(50).optional().describe('How many times (e.g. 3 images); default 1'),
            args: z
              .record(z.string(), z.any())
              .optional()
              .describe(
                'Key arguments used for the estimate (num_images, variations, duration_seconds, workflow_id...). For compose_song also the song itself: title, style and the FULL lyrics (the user reads and may rewrite them in the dialog before anything is generated; "[Instrumental]" for no vocals)',
              ),
          }),
        )
        .min(1)
        .max(40),
      note: z.string().optional().describe('One or two sentences about the plan, shown above the list'),
    },
  },
  (a) => call('request_budget', a),
);
server.registerTool(
  'compose_song',
  {
    description: 'Queue a song generation in the current project. Returns task id. Progress is shown to the user automatically.',
    inputSchema: {
      title: z.string().optional().describe('Short song title'),
      style: z.string().describe('Comma-separated English style tags: genre, mood, vocal, instruments, tempo (see get_guide)'),
      lyrics: z.string().describe('Full lyrics with [Verse]/[Chorus]/... section headers'),
      duration_seconds: z
        .number()
        .int()
        .min(10)
        .max(600)
        .optional()
        .describe('Target song length in seconds (ACE-Step 10-600); omit to let the model estimate it from the lyrics'),
      seed: z.number().int().optional().describe('Omit for random'),
      output_format: z.enum(['flac', 'wav', 'mp3']).optional(),
      variations: z.number().int().min(1).max(4).optional().describe('Number of seeds to try (1-4)'),
      // Only some music models (runtimes with score planning) support the following; ACE-Step ignores them and returns a warning in the result
      cot: z.enum(['full', 'melody', 'off']).optional().describe('Score planning (some music models only; ignored by ACE-Step)'),
      cfg_scale: z.number().optional().describe('Some music models only'),
      abc: z.string().optional().describe('Optional ABC score (some music models only; requires cot full/melody)'),
      plan_only: z.boolean().optional().describe('Only produce the ABC score plan, no audio (needs a music endpoint with score planning)'),
      abc_sampling: sampling,
      semantic_sampling: sampling,
    },
  },
  (a) => call('compose_song', a),
);
server.registerTool(
  'get_video_prompt_guide',
  {
    description: 'Prompt guide of the deployed video model (format, duration, supported inputs). Read before writing any video prompt.',
    inputSchema: { mode: z.enum(['t2va', 'i2va', 'fl2va', 'ref2va']).optional() },
  },
  (a) => call('get_video_prompt_guide', a),
);
server.registerTool(
  'create_image',
  {
    description: 'Queue an image generation (cloud async). Returns task id; the user sees live progress and gets notified.',
    inputSchema: {
      prompt: z.string().describe('Detailed image prompt (Chinese or English; quote any on-image text)'),
      title: z.string().optional(),
      model_id: z.string().optional().describe('Image model id from get_guide; omit for the default'),
      aspect: z.enum(['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9']).optional(),
      long_edge: z.number().int().optional(),
      num_images: z.number().int().min(1).max(4).optional(),
      seed: z.number().int().optional(),
      negative_prompt: z.string().optional(),
      edit_asset_id: z.string().optional().describe('Existing image asset to edit (only models that support editing)'),
    },
  },
  (a) => call('create_image', a),
);
server.registerTool(
  'create_video',
  {
    description:
      'Queue a video generation. Duration, audio and supported inputs (first / last frame, references) depend on the deployed video model — read get_video_prompt_guide first and follow its prompt format.',
    inputSchema: {
      prompt: z.string(),
      title: z.string().optional(),
      task: z.enum(['auto', 't2va', 'fl2va', 'ref2va']).optional(),
      duration_seconds: z.number().int().min(1).max(15).optional(),
      aspect_ratio: z.enum(['auto', '16:9', '9:16', '1:1', '4:3', '3:4', '21:9']).optional(),
      seed: z.number().int().optional(),
      first_frame_asset_id: z.string().optional(),
      last_frame_asset_id: z.string().optional(),
      ref_image_asset_id: z.string().optional(),
      ref_video_asset_id: z.string().optional(),
      ref_audio_asset_id: z.string().optional(),
    },
  },
  (a) => call('create_video', a),
);
server.registerTool(
  'get_task_status',
  { description: 'Status, progress, outputs (audio assets, ABC) of a task.', inputSchema: { task_id: z.string() } },
  (a) => call('get_task_status', a),
);
// Materials the user added come as asset ids: this shows them (images as pictures, a video as a few frames)
server.registerTool(
  'view_asset',
  {
    description:
      "Look at an image or video asset (the user's materials arrive as asset ids, often without a note): returns the picture, or a few frames spread through a video, with its name, size and length. Use it before deciding how a material is used. Audio cannot be shown.",
    inputSchema: { asset_id: z.string(), frames: z.number().int().min(1).max(4).optional().describe('Video: how many frames (default 4)') },
  },
  async (a) => {
    const res = await fetch(`${API}/api/agent-tools/view_asset`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` },
      body: JSON.stringify(a ?? {}),
    });
    const text = await res.text();
    if (!res.ok) return { isError: true, content: [{ type: 'text', text: `error ${res.status}: ${text}` }] };
    const r = JSON.parse(text);
    const { images = [], ...info } = r;
    return {
      content: [
        { type: 'text', text: JSON.stringify(info) },
        ...images.map((im) => ({ type: 'image', data: im.base64, mimeType: im.mime })),
      ],
    };
  },
);
server.registerTool(
  'list_recent_assets',
  { description: 'Recently generated songs/scores in the project.', inputSchema: { limit: z.number().int().optional() } },
  (a) => call('list_recent_assets', a),
);
server.registerTool('list_workflows', { description: 'Workflows in the current project.', inputSchema: {} }, () => call('list_workflows'));
server.registerTool('get_workflow', { description: 'Full graph JSON of a workflow.', inputSchema: { workflow_id: z.string() } }, (a) =>
  call('get_workflow', a),
);
server.registerTool(
  'save_workflow',
  {
    description:
      "Create (omit workflow_id) or replace a workflow graph. Graph = {nodes:[{id,type,position:{x,y},data:{params:{}}}], edges:[{id,source,sourceHandle,target,targetHandle}]}. Validated server-side; the open editor refreshes live. Custom workflows (2+ nodes) are also auto-saved to the user's template library under the workflow name — give it a descriptive name.",
    inputSchema: {
      workflow_id: z.string().optional(),
      name: z.string().optional(),
      description: z.string().optional(),
      graph: z.object({ nodes: z.array(z.any()), edges: z.array(z.any()) }),
    },
  },
  (a) => call('save_workflow', a),
);
server.registerTool(
  'list_templates',
  {
    description:
      'Workflow template library: built-in scenarios plus templates this user saved earlier (id starts with "u:"). Check it first — reuse a matching template instead of building from scratch. `fill` lists the node params a user normally fills in.',
    inputSchema: {},
  },
  () => call('list_templates'),
);
server.registerTool(
  'use_template',
  {
    description:
      'Create a workflow in the current project from a template (or replace workflow_id with it). params = {nodeId: {paramId: value}} overrides, e.g. {"idea": {"text": "…"}}. Returns workflow_id; then run_workflow.',
    inputSchema: {
      template_id: z.string(),
      name: z.string().optional(),
      workflow_id: z.string().optional(),
      params: z.record(z.string(), z.record(z.string(), z.any())).optional(),
    },
  },
  (a) => call('use_template', a),
);
server.registerTool(
  'save_template',
  {
    description:
      "Save a workflow (workflow_id) or graph into the user's template library so it can be reused in later creations and other projects. Saving again with the same name updates it. Uploaded input assets are cleared (they become slots to fill).",
    inputSchema: {
      name: z.string(),
      description: z.string().optional(),
      icon: z.string().optional(),
      workflow_id: z.string().optional(),
      graph: z.object({ nodes: z.array(z.any()), edges: z.array(z.any()) }).optional(),
    },
  },
  (a) => call('save_template', a),
);
server.registerTool(
  'run_workflow',
  {
    description:
      'Run a saved workflow; returns task id. Paid cloud steps (voice-over, AI shots, songs, images) whose settings and inputs did not change since an earlier run of this workflow keep that result (free, reported as reused_steps); only changed steps are made again. To make an unchanged step again anyway (a re-roll), list its node id in regenerate; fresh: true makes everything new.',
    inputSchema: {
      workflow_id: z.string(),
      regenerate: z.array(z.string()).optional().describe('Node ids to make again even though nothing about them changed'),
      fresh: z.boolean().optional().describe('Make every step again (no reuse); costs the full run'),
    },
  },
  (a) => call('run_workflow', a),
);

server.registerTool(
  'list_gen_sources',
  {
    description:
      'External generation services usable as a node source (third-party image / video / song models whose vendor key is configured): ids, prices, notes. Set a generation node\'s param "source" to an id to use it; empty = the studio\'s own endpoint.',
    inputSchema: { kind: z.enum(['image', 'video', 'music']).optional() },
  },
  (a) => call('list_gen_sources', a),
);

// Code animation (registered when the studio has the motion module: KILOFRAME_MOTION=1)
if (process.env.KILOFRAME_MOTION === '1') {
  const models = z
    .array(
      z.object({
        id: z
          .string()
          .regex(/^m\d{2}$/)
          .describe('m01, m02 …: the id used in <Model3D id=…>'),
        asset_id: z.string(),
      }),
    )
    .max(3)
    .optional()
    .describe('Saved 3D assets (save_model3d) this scene places with <Model3D> (import from "../../slate/model3d"), Remotion only');
  const film = {
    aspect: z.enum(['16:9', '9:16', '1:1', '4:3', '3:4', '4:5']).optional(),
    style: z.string().optional().describe('Style id from get_motion_guide (Remotion style kits); omit for none'),
    engine: z.enum(['remotion', 'html']).optional().describe('Default remotion; html = HTML + GSAP (no style kits)'),
    safe_zone: z
      .enum(['none', 'douyin', 'kuaishou', 'xiaohongshu', 'channels', 'reels', 'shorts', 'strict'])
      .optional()
      .describe(
        'Vertical films for short-video apps: the app UI (top bar, bottom title / music / nav, right-side buttons) covers the edges. Kit captions keep clear automatically; scene code reads SAFE {top,bottom,left,right} px and safeCenterX(W) from "../../slate/captions" (HTML: window.__safe) and keeps text and key visuals inside. motion_preview returns with_safe_zone copies to check. On update_motion_scene it applies to every scene. Default none',
      ),
    caption_mode: z
      .enum(['burn', 'soft'])
      .optional()
      .describe(
        'How captions reach the film: burn (default) = the style kit draws them into the picture; soft = no captions in the picture, the Compose node adds them as a switchable subtitle track plus an .srt (and an exported JianYing draft gets them as editable text). Use soft when the user asks for external / soft subtitles (外挂字幕) or wants to edit captions later. On update_motion_scene it applies to every scene',
      ),
  };
  server.registerTool(
    'get_motion_guide',
    {
      description:
        "Code animation (explainer / promo films drawn in code, rendered locally): the director handbook, scene code contract and style list. Pass style to get that style kit's docs and a full demo scene; playbook for writing advice. Read before making a code animation.",
      inputSchema: {
        style: z.string().optional(),
        playbook: z.enum(['explainer', 'ad']).optional(),
      },
    },
    (a) => call('get_motion_guide', a),
  );
  server.registerTool(
    'get_music_guide',
    {
      description:
        'Background music for code-animation films (muser, local and free): the arrangement format (sections, form, chord-following parts, drummer), how to align sections and downbeats to scene starts, form templates, the instrument / drum-loop list and any third-party plugins the admin enabled. Read before writing bgm_arrangement.',
      inputSchema: {},
    },
    (a) => call('get_music_guide', a),
  );
  server.registerTool(
    'check_music',
    {
      description:
        'Validate and analyse a muser arrangement before using it as bgm_arrangement: returns muser validate, the analyze report (energy curve, clashes, suggestions), section start times in seconds and, with cues, how far each scene start is from the nearest section start. Free, no rendering.',
      inputSchema: {
        arrangement: z.union([z.string(), z.record(z.string(), z.any())]).describe('muser project JSON'),
        cues: z.array(z.number()).optional().describe('Scene starts in seconds to check alignment against'),
        film_seconds: z.number().optional().describe('Film length, to warn when the arrangement is shorter'),
      },
    },
    (a) => call('check_music', a),
  );
  server.registerTool(
    'make_music',
    {
      description:
        'Make a standalone instrumental track with muser on this machine (free, no vocals, no video): saved as an audio asset. Either pick a mood, or pass your own arrangement (a muser project JSON, see get_music_guide; check it with check_music first). For songs with lyrics / vocals use compose_song (paid model) instead.',
      inputSchema: {
        name: z.string().describe('Track name shown in the library'),
        mood: z
          .enum([
            'calm',
            'tense',
            'hopeful',
            'bright',
            'tech',
            'warm',
            'cinematic',
            'sad',
            'epic',
            'playful',
            'mystery',
            'romantic',
            'lofi',
            'chinese',
            'chiptune',
            'edm',
            'jazz',
            'rock',
            'hiphop',
          ])
          .optional(),
        arrangement: z
          .union([z.string(), z.record(z.string(), z.any())])
          .optional()
          .describe('Your muser project JSON; overrides mood'),
        seconds: z.number().min(6).max(900).optional().describe('Length in seconds (mood mode; an arrangement has its own length)'),
        seed: z.number().int().optional().describe('Another seed = another track for the same mood'),
        workflow_id: z.string().optional().describe('Update this workflow instead of creating one'),
        description: z.string().optional(),
      },
    },
    (a) => call('make_music', a),
  );
  server.registerTool(
    'motion_preview',
    {
      description:
        'Render a few frames of one scene as PNG files (default: start, middle, end) and return their local paths; open them to check the picture. Also reports safety-scan findings and runtime errors. Use after writing every scene.',
      inputSchema: {
        code: z.string().describe('Scene source (see get_motion_guide); separate several files with "// @file name" lines'),
        seconds: z.number().min(0.5).max(120),
        at: z.array(z.number()).max(6).optional().describe('Times in seconds to grab'),
        text: z.string().optional().describe('Value of props.text, if the scene uses it'),
        models,
        ...film,
      },
    },
    (a) => call('motion_preview', a),
  );
  server.registerTool(
    'create_motion_film',
    {
      description:
        'Create a workflow for a code-animation film: one Code Animation node per scene, joined in order by a Compose node (max 8 scenes). run (default true) starts rendering on this machine; the user sees progress. Pass workflow_id to replace an existing workflow.',
      inputSchema: {
        name: z.string(),
        description: z.string().optional(),
        workflow_id: z.string().optional(),
        scenes: z.array(
          z.object({
            title: z.string(),
            code: z.string(),
            seconds: z.number().min(0.5).max(120).describe('Ignored when the scene has narration: it lasts as long as the voice + 0.4 s'),
            style: z.string().optional(),
            narration: z.string().optional().describe('Voice-over text of this scene (text-to-speech on the video endpoint, paid)'),
            sfx: z
              .array(
                z.object({
                  at: z.number().min(0),
                  name: z.enum(['whoosh', 'swish', 'pop', 'click', 'tick', 'ding', 'chime', 'rise', 'impact', 'thud']),
                  volume: z.number().min(0).max(2).optional(),
                }),
              )
              .optional()
              .describe('Sound effects in this scene (seconds from its start), synthesised locally; place them on visible actions'),
            models,
          }),
        ),
        tts: z
          .enum(['endpoint', 'polly'])
          .optional()
          .describe(
            'Narration engine: endpoint (default; Qwen3-TTS / CosyVoice on the voice endpoint, needs it deployed) or polly (Amazon Polly, no endpoint, billed per character; voices Zhiyu = Mandarin, Hiujin = Cantonese, Ruth / Matthew = English…)',
          ),
        voice: z
          .string()
          .optional()
          .describe('Voice id for the narration (list_node_types: the voice options of audio.tts, or of audio.polly when tts is polly)'),
        captions: z
          .union([z.enum(['text', 'asr']), z.literal(false)])
          .optional()
          .describe(
            'Captions for narrated scenes, shown by the style kit: text (default, free: narration spread over the voice) / asr (speech recognition, exact timing, paid) / false',
          ),
        bgm_mood: z
          .enum([
            'calm',
            'tense',
            'hopeful',
            'bright',
            'tech',
            'warm',
            'cinematic',
            'sad',
            'epic',
            'playful',
            'mystery',
            'romantic',
            'lofi',
            'chinese',
            'chiptune',
            'edm',
            'jazz',
            'rock',
            'hiphop',
          ])
          .optional()
          .describe(
            'Free background music arranged and rendered on this machine by muser (no model): pick a mood; sections and downbeats follow the scene starts. Preferred over bgm_style unless the user wants model-made music',
          ),
        bgm_seed: z.number().int().optional().describe('Another seed = another track for the same mood'),
        bgm_arrangement: z
          .union([z.string(), z.record(z.string(), z.any())])
          .optional()
          .describe(
            'Your own background-music arrangement: a muser project JSON (see get_music_guide; check it with check_music first). Rendered locally for free, cut to the film length; overrides bgm_mood',
          ),
        bgm_style: z
          .string()
          .optional()
          .describe(
            'Generate instrumental background music with the deployed music model: English style tags, e.g. "corporate, uplifting, piano, light percussion, 100 bpm" (paid)',
          ),
        transition: z.enum(['cut', 'fade']).optional(),
        subtitles: z.string().optional().describe('Optional subtitles for the film (SRT, or one caption per line)'),
        bgm_asset_id: z.string().optional().describe('Background music: an audio asset of this project'),
        bgm_task_id: z
          .string()
          .optional()
          .describe(
            'Background music still being generated: the task id compose_song returned. The film renders its scenes now and waits for the song before composing, so it never comes out silent. Use this instead of rendering first and adding the song later',
          ),
        run: z.boolean().optional(),
        ...film,
      },
    },
    (a) => call('create_motion_film', a),
  );
  server.registerTool(
    'motion_review_film',
    {
      description:
        'Review a rendered code-animation film: grabs three frames of every scene from the latest renders and returns a contact sheet PNG (one row per scene) plus per-scene stills. Open the sheet, check it against the craft table, then fix only the scenes that need it.',
      inputSchema: { workflow_id: z.string() },
    },
    (a) => call('motion_review_film', a),
  );
  server.registerTool(
    'motion_reference_frames',
    {
      description:
        'Frames of a reference video (an asset of this project) as one contact sheet PNG, to study its look (palette, type, layout, motion) before creating a style with save_motion_style.',
      inputSchema: { asset_id: z.string(), count: z.number().int().min(1).max(12).optional() },
    },
    (a) => call('motion_reference_frames', a),
  );
  server.registerTool(
    'save_motion_style',
    {
      description:
        'Create or update a custom code-animation style (Remotion kit): a style guide in the format of the official SKILL.md files and kit source (index.ts exporting components / constants such as BACKDROP; several files with "// @file name" lines). The kit is safety-scanned like scene code. Returns the style id (u-…) to use as style.',
      inputSchema: {
        id: z.string().describe('Latin letters / digits / dashes, e.g. "neon-grid" (stored as u-neon-grid)'),
        name: z.string(),
        summary: z.string(),
        skill: z
          .string()
          .describe('The style guide (markdown): palette, type, layout grammar, camera, motion rhythm, captions, do / do not'),
        remotion: z.string().optional().describe('How to use the kit components (markdown)'),
        kit: z.string(),
      },
    },
    (a) => call('save_motion_style', a),
  );
  server.registerTool(
    'update_motion_scene',
    {
      description:
        'Change one scene of a code-animation workflow (code, duration, style, title). Then run_workflow (or run: true): unchanged scenes reuse their previous render, only the changed one re-renders.',
      inputSchema: {
        workflow_id: z.string(),
        node_id: z.string().describe('Code Animation node id (get_workflow), e.g. scene_02'),
        code: z.string().optional(),
        seconds: z.number().min(0.5).max(120).optional(),
        style: z.string().optional(),
        title: z.string().optional(),
        models,
        safe_zone: film.safe_zone,
        caption_mode: film.caption_mode,
        run: z.boolean().optional(),
      },
    },
    (a) => call('update_motion_scene', a),
  );
  server.registerTool(
    'list_fonts',
    {
      description:
        'Fonts available to code-animation scenes (Chinese and Latin, free for commercial use and video embedding, plus fonts the user added): family, style tags, what each suits, licence. Name a family in the scene and the renderer ships it — do not rely on fonts installed on the machine.',
      inputSchema: { lang: z.enum(['zh', 'en']).optional().describe('Only fonts with zh (Chinese) / en (Latin) glyphs') },
    },
    (a) => call('list_fonts', a),
  );
  // 3D assets: procedural three.js models rendered on this machine's CPU, saved to the library, placed in scenes
  const model3d = {
    code: z
      .string()
      .describe('The model module (see get_model3d_guide): export function createXxxModel(), optional actions / motion / info'),
    look: z
      .enum(['product', 'animation'])
      .optional()
      .describe('Studio: product (light grey seamless) or animation (dark blue, rim lights)'),
  };
  server.registerTool(
    'get_model3d_guide',
    {
      description:
        '3D assets: the handbook (how to model products and characters in three.js, movable assets with actions, checking, saving) plus a complete example model. Read before writing a 3D model.',
      inputSchema: {},
    },
    (a) => call('get_model3d_guide', a),
  );
  server.registerTool(
    'model3d_render',
    {
      description:
        'Render a 3D model module on this machine: multi-angle stills (0/90/180/270/35°) as one sheet PNG plus an inspect report (triangles, size, actions, problems). With action: 8-frame contact sheets of that action (or "all"). Open the PNGs to check.',
      inputSchema: {
        ...model3d,
        plain: z.boolean().optional().describe('White background, no floor or shadow (to compare outlines with a reference photo)'),
        action: z.string().optional().describe('Render this action (or "all") as contact sheets instead of the views'),
        deg: z.number().optional().describe('Camera angle for action sheets: 0 front, 90 right side (default 60)'),
        hide: z.array(z.string()).optional().describe('Optional parts to hide in action sheets (info.optional names)'),
        review: z
          .boolean()
          .optional()
          .describe(
            'The user turned on "auto review and revise": 6 checks per round instead of 2 (views and action sheets count separately)',
          ),
      },
    },
    (a) => call('model3d_render', a),
  );
  server.registerTool(
    'save_model3d',
    {
      description:
        'Save the final 3D model as an asset of this project: final stills, a turntable video, an action preview video (when it has actions) and a GLB file, shown in the library (3D assets). Returns asset_id for scenes (models: [{id: "m01", asset_id}]).',
      inputSchema: {
        ...model3d,
        name: z.string(),
        description: z.string().optional(),
        hide: z.array(z.string()).optional().describe('Optional parts hidden in the action preview video'),
        replace_asset_id: z
          .string()
          .optional()
          .describe('Revising a saved asset: replace that asset (same id) instead of saving a new one'),
      },
    },
    (a) => call('save_model3d', a),
  );
}

await server.connect(new StdioServerTransport());
