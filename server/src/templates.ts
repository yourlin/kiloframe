import type { WorkflowGraph, ModuleKind } from '@kiloframe/shared';
import { defaultParams } from '@kiloframe/shared';

const n = (id: string, type: string, x: number, y: number, params: Record<string, unknown> = {}) => ({
  id,
  type,
  position: { x, y },
  // Base templates are the Chinese version (see templatesFor); English defaults are swapped in by localizeGraph.
  data: { params: { ...defaultParams(type, 'zh'), ...params } },
});
const e = (source: string, sourceHandle: string, target: string, targetHandle: string) => ({
  id: `${source}.${sourceHandle}-${target}.${targetHandle}`,
  source,
  sourceHandle,
  target,
  targetHandle,
});

/** Guided UI: the wizard asks only these fields; everything else uses the template defaults. */
export interface WizardField {
  nodeId: string;
  paramId: string;
  label: { zh: string; en: string };
  kind?: 'text' | 'textarea' | 'select' | 'number' | 'asset';
}

/** Template category (home-page "Featured" and template-library filters); mine = templates the user saved. */
export type TemplateCategory = 'mv' | 'drama' | 'ad' | 'talk' | 'image' | 'video' | 'audio' | 'mine';

export interface Template {
  coverUrl?: string | null;
  id: string;
  category?: TemplateCategory;
  modules: ModuleKind[];
  icon: string;
  name: { zh: string; en: string };
  description: { zh: string; en: string };
  wizard: WizardField[];
  graph: WorkflowGraph;
}

const L = (zh: string, en: string) => ({ zh, en });

export const TEMPLATES: Template[] = [
  {
    id: 'music-video',
    category: 'mv',
    modules: ['music', 'image', 'video'],
    icon: '🎬',
    name: L('一句话做 MV：歌曲 + 封面 + 视频', 'One-line MV: song + cover + video'),
    description: L(
      'Agent 写词定曲风 → 生成歌曲；Agent 写画面 → 生成封面；封面作首帧 + 歌词 → Agent 导演 → 生成 MV 片段。',
      'Lyrics & style → song; cover image; cover as first frame + lyrics → music-video clip.',
    ),
    wizard: [{ nodeId: 'theme', paramId: 'text', label: L('歌曲主题 / 故事', 'Theme / story'), kind: 'textarea' }],
    graph: {
      nodes: [
        n('theme', 'input.text', 0, 260, { text: '毕业季，和好友在天台看最后一次日落' }),
        n('lyr', 'agent.lyrics', 380, 0),
        n('sty', 'agent.style', 380, 330, { brief: '' }),
        n('song', 'music.generate', 760, 60),
        n('saveSong', 'output.save', 1140, 40, { name: 'MV 歌曲' }),
        n('imgp', 'agent.image_prompt', 380, 620, { brief: '', style: '电影感写实摄影，暖色黄昏' }),
        n('cover', 'image.generate', 760, 600, { aspect: '16:9' }),
        n('dir', 'agent.video_director', 1140, 380, { brief: '', duration: 5, mode: 'i2va' }),
        n('mv', 'video.generate', 1520, 400, { duration_seconds: 5, aspect_ratio: '16:9' }),
        n('saveMv', 'output.save', 1900, 420, { name: 'MV 片段' }),
      ],
      edges: [
        e('theme', 'text', 'lyr', 'theme'),
        e('theme', 'text', 'sty', 'brief'),
        e('lyr', 'lyrics', 'song', 'lyrics'),
        e('sty', 'style', 'song', 'style'),
        e('song', 'audio', 'saveSong', 'media'),
        e('theme', 'text', 'imgp', 'brief'),
        e('imgp', 'text', 'cover', 'prompt'),
        e('theme', 'text', 'dir', 'brief'),
        e('lyr', 'lyrics', 'dir', 'lyrics'),
        e('cover', 'image', 'dir', 'image'),
        e('dir', 'text', 'mv', 'prompt'),
        e('cover', 'image', 'mv', 'first_frame'),
        e('mv', 'video', 'saveMv', 'media'),
      ],
    },
  },
  {
    id: 'image-to-video',
    category: 'video',
    modules: ['image', 'video'],
    icon: '🖼️',
    name: L('先出图，再让图动起来', 'Image first, then animate it'),
    description: L('生成一张关键帧，再由 Agent 导演写分镜，以它为首帧生成视频。', 'Generate a keyframe, then animate it into a video.'),
    wizard: [{ nodeId: 'idea', paramId: 'text', label: L('画面与动作创意', 'Scene & motion idea'), kind: 'textarea' }],
    graph: {
      nodes: [
        n('idea', 'input.text', 0, 160, { text: '清晨薄雾中的江南古镇，一只白猫跳上石桥，远处传来摇橹声' }),
        n('imgp', 'agent.image_prompt', 380, 0),
        n('img', 'image.generate', 760, 0, { aspect: '16:9' }),
        n('dir', 'agent.video_director', 1140, 200, { brief: '', duration: 5, mode: 'i2va' }),
        n('vid', 'video.generate', 1520, 160, { duration_seconds: 5 }),
        n('save', 'output.save', 1900, 180, { name: '动态画面' }),
      ],
      edges: [
        e('idea', 'text', 'imgp', 'brief'),
        e('imgp', 'text', 'img', 'prompt'),
        e('idea', 'text', 'dir', 'brief'),
        e('img', 'image', 'dir', 'image'),
        e('dir', 'text', 'vid', 'prompt'),
        e('img', 'image', 'vid', 'first_frame'),
        e('vid', 'video', 'save', 'media'),
      ],
    },
  },
  {
    id: 'video-director',
    category: 'video',
    modules: ['video'],
    icon: '🎥',
    name: L('文生视频（Agent 导演）', 'Text to video (agent director)'),
    description: L('一句创意 → 按当前视频模型的规范写分镜提示词 → 生成视频。', 'Idea → shot prompt in the video model’s format → video.'),
    wizard: [
      { nodeId: 'dir', paramId: 'brief', label: L('视频创意', 'Video idea'), kind: 'textarea' },
      { nodeId: 'dir', paramId: 'duration', label: L('时长（秒）', 'Duration'), kind: 'number' },
    ],
    graph: {
      nodes: [
        n('dir', 'agent.video_director', 0, 80, { mode: 't2va' }),
        n('vid', 'video.generate', 380, 80),
        n('show', 'output.text', 380, 460, { save: true }),
        n('save', 'output.save', 760, 100, { name: '我的视频' }),
      ],
      edges: [e('dir', 'text', 'vid', 'prompt'), e('dir', 'text', 'show', 'value'), e('vid', 'video', 'save', 'media')],
    },
  },
  {
    id: 'agent-songwriter',
    category: 'audio',
    modules: ['music'],
    icon: '🎵',
    name: L('Agent 作词作曲', 'Agent songwriter'),
    description: L('一句主题 → Agent 写词 + 设计曲风 → 生成完整歌曲。', 'Theme → lyrics & style → song.'),
    wizard: [{ nodeId: 'theme', paramId: 'text', label: L('歌曲主题', 'Song theme'), kind: 'textarea' }],
    graph: {
      nodes: [
        n('theme', 'input.text', 0, 120, { text: '雨夜的咖啡馆，久别重逢' }),
        n('lyr', 'agent.lyrics', 380, 0),
        n('sty', 'agent.style', 380, 330, { brief: '' }),
        n('gen', 'music.generate', 760, 100),
        n('save', 'output.save', 1140, 120, { name: '新歌' }),
      ],
      edges: [
        e('theme', 'text', 'lyr', 'theme'),
        e('theme', 'text', 'sty', 'brief'),
        e('lyr', 'lyrics', 'gen', 'lyrics'),
        e('sty', 'style', 'gen', 'style'),
        e('gen', 'audio', 'save', 'media'),
      ],
    },
  },
  {
    id: 'poster',
    category: 'image',
    modules: ['image'],
    icon: '🎨',
    name: L('海报 / 封面设计', 'Poster / cover design'),
    description: L('Agent 扩写画面描述，一次出 4 张可选。', 'Agent expands the brief; renders 4 options.'),
    wizard: [{ nodeId: 'imgp', paramId: 'brief', label: L('海报内容（含要出现的文字）', 'Poster brief (incl. text)'), kind: 'textarea' }],
    graph: {
      nodes: [
        n('imgp', 'agent.image_prompt', 0, 80, { brief: '音乐节海报，标题「夏夜不眠」，霓虹手写字体，城市天台乐队演出' }),
        n('img', 'image.generate', 380, 60, { aspect: '3:4', num_images: 4 }),
        n('save', 'output.save', 760, 80, { name: '海报' }),
      ],
      edges: [e('imgp', 'text', 'img', 'prompt'), e('img', 'image', 'save', 'media')],
    },
  },
  {
    id: 'plan-edit-render',
    category: 'audio',
    modules: ['music'],
    icon: '🎼',
    name: L('规划乐谱 → Agent 改谱 → 渲染', 'Plan → agent edits score → render'),
    description: L('先拿到 ABC 乐谱，交给 Agent 重配和声，再生成。', 'Get the ABC plan, reharmonize, render.'),
    wizard: [{ nodeId: 'edit', paramId: 'instruction', label: L('改谱指令', 'Edit instruction'), kind: 'textarea' }],
    graph: {
      nodes: [
        n('style', 'input.style', 0, 0),
        n('lyrics', 'input.lyrics', 0, 220, {
          lyrics: '[Verse]\n路灯眨着眼睛 偷看谁的身影\n街道哼着小调 节奏多轻盈\n\n[Chorus]\n今晚不眠 快乐无限\n城市在狂欢 我们在中间\n',
        }),
        n('seed', 'input.seed', 0, 470),
        n('plan', 'music.plan', 380, 120),
        n('edit', 'agent.abc_edit', 760, 120),
        n('gen', 'music.generate', 1140, 60),
        n('show', 'output.text', 1140, 420, { save: true }),
        n('save', 'output.save', 1520, 80),
      ],
      edges: [
        e('style', 'style', 'plan', 'style'),
        e('lyrics', 'lyrics', 'plan', 'lyrics'),
        e('seed', 'seed', 'plan', 'seed'),
        e('plan', 'abc', 'edit', 'abc'),
        e('edit', 'abc', 'gen', 'abc'),
        e('edit', 'abc', 'show', 'value'),
        e('style', 'style', 'gen', 'style'),
        e('lyrics', 'lyrics', 'gen', 'lyrics'),
        e('seed', 'seed', 'gen', 'seed'),
        e('gen', 'audio', 'save', 'media'),
      ],
    },
  },
  // ---- U23 home-page "Featured": short drama / ad / talking head (MV uses music-video above) ----
  {
    id: 'short-drama',
    category: 'drama',
    modules: ['image', 'video'],
    icon: '🎞️',
    name: L('竖屏短剧：三镜头开场', 'Vertical short drama: 3-shot opener'),
    description: L(
      '每个镜头一句描述 → Agent 写首帧画面 → 生成首帧 → Agent 导演写分镜 → 以首帧生成 5 秒镜头 → 三镜拼成片并配字幕。可在故事板视图里调整镜头顺序、单镜重抽。',
      'One line per shot → first-frame prompt → first frame → director prompt → 5 s shot from the frame → three shots composed with subtitles. Reorder or re-roll shots in the storyboard view.',
    ),
    wizard: [
      { nodeId: 's1', paramId: 'text', label: L('镜头 1', 'Shot 1'), kind: 'textarea' },
      { nodeId: 's2', paramId: 'text', label: L('镜头 2', 'Shot 2'), kind: 'textarea' },
      { nodeId: 's3', paramId: 'text', label: L('镜头 3', 'Shot 3'), kind: 'textarea' },
    ],
    graph: (() => {
      const shots = [
        { text: '雨夜的豪门宴会厅外，被赶出门的女主浑身湿透，回头望向灯火通明的大厅', line: '他们以为，我再也回不来了。' },
        { text: '三年后，同一扇大门被推开，女主一身白色西装走进宴会厅，全场安静', line: '三年了，该算账了。' },
        { text: '男主手中的酒杯一顿，抬头与女主对视，特写他震惊的眼神', line: '是她……她怎么会回来？' },
      ];
      const nodes: WorkflowGraph['nodes'] = [];
      const edges: WorkflowGraph['edges'] = [];
      shots.forEach((sh, i) => {
        const k = i + 1;
        const y = i * 320;
        nodes.push(
          n(`s${k}`, 'input.text', 0, y, { text: sh.text }),
          n(`f${k}`, 'agent.image_prompt', 360, y, { brief: '', style: '电影感写实，竖屏短剧，高对比戏剧光' }),
          withLabel(n(`i${k}`, 'image.generate', 720, y, { aspect: '9:16', num_images: 1 }), `镜头 ${k} · 首帧`),
          n(`d${k}`, 'agent.video_director', 1080, y, { brief: '', duration: 5, mode: 'i2va' }),
          withLabel(n(`v${k}`, 'video.generate', 1440, y, { task: 'fl2va', duration_seconds: 5, aspect_ratio: '9:16' }), `镜头 ${k}`),
        );
        edges.push(
          e(`s${k}`, 'text', `f${k}`, 'brief'),
          e(`f${k}`, 'text', `i${k}`, 'prompt'),
          e(`s${k}`, 'text', `d${k}`, 'brief'),
          e(`i${k}`, 'image', `d${k}`, 'image'),
          e(`d${k}`, 'text', `v${k}`, 'prompt'),
          e(`i${k}`, 'image', `v${k}`, 'first_frame'),
          e(`v${k}`, 'video', 'film', `clip_${k}`),
        );
      });
      nodes.push(
        n('film', 'edit.compose', 1800, 320, { subtitles: shots.map((s) => s.line).join('\n'), transition: 'cut' }),
        n('save', 'output.save', 2160, 340, { name: '短剧开场' }),
      );
      edges.push(e('film', 'video', 'save', 'media'));
      return { nodes, edges };
    })(),
  },
  {
    id: 'product-ad',
    category: 'ad',
    modules: ['image', 'video'],
    icon: '🛍️',
    name: L('商业广告：产品两镜头 + 口号', 'Product ad: two shots + slogan'),
    description: L(
      '产品描述 → 主视觉（产品英雄镜头）与细节特写两张首帧 → Agent 导演分别写运镜 → 生成两段 5 秒视频 → 拼成片，字幕打出口号。',
      'Product brief → hero and detail first frames → director prompts → two 5 s clips → composed film with the slogan as subtitles.',
    ),
    wizard: [
      { nodeId: 'brief', paramId: 'text', label: L('产品与卖点', 'Product & selling points'), kind: 'textarea' },
      { nodeId: 'film', paramId: 'subtitles', label: L('口号 / 字幕（每行一句）', 'Slogan / captions (one per line)'), kind: 'textarea' },
    ],
    graph: {
      nodes: [
        n('brief', 'input.text', 0, 300, { text: '一款磨砂黑保温杯，24 小时保温，杯身有极简白色 logo，适合通勤和户外' }),
        n('p1', 'agent.image_prompt', 380, 0, { brief: '', style: '高端商业广告摄影，产品英雄镜头，干净背景，柔和轮廓光' }),
        withLabel(n('i1', 'image.generate', 760, 0, { aspect: '16:9' }), '镜头 1 · 首帧'),
        n('p2', 'agent.image_prompt', 380, 600, { brief: '', style: '微距产品细节特写，质感材质，浅景深，商业广告摄影' }),
        withLabel(n('i2', 'image.generate', 760, 600, { aspect: '16:9' }), '镜头 2 · 首帧'),
        n('d1', 'agent.video_director', 1140, 0, { brief: '', duration: 5, mode: 'i2va' }),
        n('d2', 'agent.video_director', 1140, 600, { brief: '', duration: 5, mode: 'i2va' }),
        withLabel(n('v1', 'video.generate', 1520, 0, { task: 'fl2va', duration_seconds: 5 }), '镜头 1'),
        withLabel(n('v2', 'video.generate', 1520, 600, { task: 'fl2va', duration_seconds: 5 }), '镜头 2'),
        n('film', 'edit.compose', 1900, 300, { subtitles: '一杯温度，陪你一整天\n保温 24 小时', transition: 'fade' }),
        n('save', 'output.save', 2280, 320, { name: '产品广告' }),
      ],
      edges: [
        e('brief', 'text', 'p1', 'brief'),
        e('brief', 'text', 'p2', 'brief'),
        e('p1', 'text', 'i1', 'prompt'),
        e('p2', 'text', 'i2', 'prompt'),
        e('brief', 'text', 'd1', 'brief'),
        e('brief', 'text', 'd2', 'brief'),
        e('i1', 'image', 'd1', 'image'),
        e('i2', 'image', 'd2', 'image'),
        e('d1', 'text', 'v1', 'prompt'),
        e('d2', 'text', 'v2', 'prompt'),
        e('i1', 'image', 'v1', 'first_frame'),
        e('i2', 'image', 'v2', 'first_frame'),
        e('v1', 'video', 'film', 'clip_1'),
        e('v2', 'video', 'film', 'clip_2'),
        e('film', 'video', 'save', 'media'),
      ],
    },
  },
  {
    id: 'talking-head',
    category: 'talk',
    modules: ['image', 'video'],
    icon: '🎙️',
    name: L('口播数字人：文案 → 配音 → 开口说话', 'Talking head: script → voice → avatar'),
    description: L(
      '写好口播文案 → 配音（可选角色音色）→ 生成主播半身像（或换成自己上传的人像）→ 数字人让人像按配音开口说话。',
      'Write the script → text to speech (optionally a character voice) → anchor portrait (or upload your own) → digital human speaks the voice-over.',
    ),
    wizard: [
      { nodeId: 'script', paramId: 'text', label: L('口播文案', 'Script'), kind: 'textarea' },
      { nodeId: 'face', paramId: 'prompt', label: L('主播形象', 'Anchor look'), kind: 'textarea' },
    ],
    graph: {
      nodes: [
        n('script', 'input.text', 0, 0, { text: '大家好，今天用一分钟告诉你，为什么早睡比早起更重要。' }),
        n('tts', 'audio.tts', 380, 0, { instruct: '自然亲切，像和朋友聊天' }),
        n('face', 'image.generate', 380, 360, {
          prompt: '一位亲和的年轻女主播，半身像，正对镜头微笑，干净的演播室背景，柔和正面光，写实摄影',
          aspect: '9:16',
          num_images: 1,
        }),
        n('avatar', 'video.avatar', 760, 160),
        n('save', 'output.save', 1140, 180, { name: '口播视频' }),
      ],
      edges: [
        e('script', 'text', 'tts', 'text'),
        e('tts', 'audio', 'avatar', 'audio'),
        e('face', 'image', 'avatar', 'image'),
        e('avatar', 'video', 'save', 'media'),
      ],
    },
  },
  // ---- Common scenarios: one ready-to-run canvas per scenario ----
  {
    id: 'product-shot',
    category: 'ad',
    modules: ['image'],
    icon: '📦',
    name: L('电商商品图：抠图 + 换场景 + 高清', 'Product shot: cutout + new scene + upscale'),
    description: L(
      '上传一张产品照 → 抠出透明底 PNG；同时用图像编辑把产品放进新场景 → 超分放大。',
      'Upload a product photo → transparent cutout PNG; in parallel an image edit places it in a new scene → upscaled.',
    ),
    wizard: [
      { nodeId: 'photo', paramId: 'assetId', label: L('产品照片', 'Product photo'), kind: 'asset' },
      { nodeId: 'scene', paramId: 'prompt', label: L('新场景', 'New scene'), kind: 'textarea' },
    ],
    graph: {
      nodes: [
        n('photo', 'input.image', 0, 160),
        withLabel(n('cut', 'image.cutout', 380, 0, { mode: 'general' }), '透明底'),
        n('cutSave', 'output.save', 760, 0, { name: '商品透明底' }),
        withLabel(
          n('scene', 'image.generate', 380, 320, {
            prompt: '把这件产品放在晨光下的大理石台面上，背景是虚化的绿植，商业摄影质感，保持产品外观不变',
          }),
          '换场景',
        ),
        n('up', 'image.upscale', 760, 320),
        n('sceneSave', 'output.save', 1140, 320, { name: '商品场景图' }),
      ],
      edges: [
        e('photo', 'image', 'cut', 'image'),
        e('cut', 'image', 'cutSave', 'media'),
        e('photo', 'image', 'scene', 'image'),
        e('scene', 'image', 'up', 'image'),
        e('up', 'image', 'sceneSave', 'media'),
      ],
    },
  },
  {
    id: 'auto-subtitles',
    category: 'video',
    modules: ['video'],
    icon: '💬',
    name: L('视频自动加字幕', 'Auto subtitles for a video'),
    description: L(
      '上传视频 → Qwen3-ASR 识别语音生成带时间轴的字幕 → 字幕烧进画面，同时保存 SRT 文本。',
      'Upload a video → Qwen3-ASR transcribes timed captions → burned into the picture; the SRT text is kept too.',
    ),
    wizard: [{ nodeId: 'src', paramId: 'assetId', label: L('视频', 'Video'), kind: 'asset' }],
    graph: {
      nodes: [
        n('src', 'input.video', 0, 100),
        n('asr', 'audio.transcribe', 380, 0),
        n('film', 'edit.compose', 760, 100, { transition: 'cut' }),
        n('srt', 'output.text', 760, 360, { save: true }),
        n('save', 'output.save', 1140, 100, { name: '加字幕视频' }),
      ],
      edges: [
        e('src', 'video', 'asr', 'video'),
        e('src', 'video', 'film', 'clip_1'),
        e('asr', 'srt', 'film', 'subtitles'),
        e('asr', 'srt', 'srt', 'value'),
        e('film', 'video', 'save', 'media'),
      ],
    },
  },
  {
    id: 'dub-lipsync',
    category: 'talk',
    modules: ['video'],
    icon: '👄',
    name: L('视频配音 + 对口型', 'Dub a video + lip-sync'),
    description: L(
      '上传人物视频，写好新台词 → 配音（预置音色或角色克隆音色）→ LatentSync 让人物嘴型对上新台词。',
      'Upload a talking video and write new lines → text to speech (preset or cloned character voice) → LatentSync matches the lips.',
    ),
    wizard: [
      { nodeId: 'src', paramId: 'assetId', label: L('人物视频', 'Talking video'), kind: 'asset' },
      { nodeId: 'lines', paramId: 'text', label: L('新台词', 'New lines'), kind: 'textarea' },
    ],
    graph: {
      nodes: [
        n('src', 'input.video', 0, 0),
        n('lines', 'input.text', 0, 300, { text: '欢迎来到我们的直播间，今天给大家带来三款新品。' }),
        n('tts', 'audio.tts', 380, 300),
        n('sync', 'video.lipsync', 760, 120),
        n('save', 'output.save', 1140, 140, { name: '配音对口型' }),
      ],
      edges: [
        e('lines', 'text', 'tts', 'text'),
        e('src', 'video', 'sync', 'video'),
        e('tts', 'audio', 'sync', 'audio'),
        e('sync', 'video', 'save', 'media'),
      ],
    },
  },
  {
    id: 'stem-split',
    category: 'audio',
    modules: ['music'],
    icon: '🎚️',
    name: L('人声 / 伴奏分离', 'Vocals / instrumental split'),
    description: L(
      '上传一首歌（或视频）→ Mel-Band RoFormer 分离出干声和伴奏，可用于翻唱、配乐、声音克隆样本。',
      'Upload a song (or video) → Mel-Band RoFormer splits vocals and instrumental for covers, scoring or voice-clone samples.',
    ),
    wizard: [{ nodeId: 'song', paramId: 'assetId', label: L('歌曲', 'Song'), kind: 'asset' }],
    graph: {
      nodes: [
        n('song', 'input.audio', 0, 100),
        n('sep', 'audio.separate', 380, 100, { mode: 'vocals' }),
        n('v', 'output.save', 760, 0, { name: '人声' }),
        n('i', 'output.save', 760, 240, { name: '伴奏' }),
      ],
      edges: [e('song', 'audio', 'sep', 'audio'), e('sep', 'vocals', 'v', 'media'), e('sep', 'instrumental', 'i', 'media')],
    },
  },
  {
    id: 'wan-t2v',
    category: 'video',
    modules: ['video'],
    icon: '🌊',
    name: L('文生视频（Wan2.2 开源）', 'Text to video (Wan2.2, open)'),
    description: L(
      '一句中文描述 → Wan2.2 A14B 生成 5 秒 480p 视频（Apache-2.0，可商用；没有原生音频，可再接配乐 / 配音）。',
      'One line → 5 s 480p video with Wan2.2 A14B (Apache-2.0; no native audio — add music or voice after).',
    ),
    wizard: [{ nodeId: 'idea', paramId: 'text', label: L('画面描述', 'Scene'), kind: 'textarea' }],
    graph: {
      nodes: [
        n('idea', 'input.text', 0, 0, { text: '清晨的江南古镇，薄雾笼罩石桥，一位撑着油纸伞的姑娘缓缓走过，镜头缓慢推进' }),
        n('wan', 'video.wan', 380, 0, { duration_seconds: 5 }),
        n('save', 'output.save', 760, 0, { name: 'Wan 视频' }),
      ],
      edges: [e('idea', 'text', 'wan', 'prompt'), e('wan', 'video', 'save', 'media')],
    },
  },
  {
    id: 'long-take',
    category: 'video',
    modules: ['video'],
    icon: '⏩',
    name: L('长镜头：生成 + 两次续写', 'Long take: generate + extend twice'),
    description: L(
      '先生成第一段，再以上一段的尾帧续写两次，自动拼接成约 15 秒的连续长镜头。',
      'Generate the first clip, then extend twice from the last frame — joined into a ~15 s continuous shot.',
    ),
    wizard: [
      { nodeId: 'p1', paramId: 'text', label: L('第 1 段', 'Part 1'), kind: 'textarea' },
      { nodeId: 'x1', paramId: 'prompt', label: L('第 2 段', 'Part 2'), kind: 'textarea' },
      { nodeId: 'x2', paramId: 'prompt', label: L('第 3 段', 'Part 3'), kind: 'textarea' },
    ],
    graph: {
      nodes: [
        n('p1', 'input.text', 0, 0, { text: '无人机视角掠过金色麦田，远处是一座红色风车' }),
        n('v1', 'video.generate', 380, 0, { duration_seconds: 5 }),
        n('x1', 'video.extend', 760, 0, { prompt: '镜头继续向前，飞过风车，看到一条蜿蜒的小河' }),
        n('x2', 'video.extend', 1140, 0, { prompt: '沿着小河飞向夕阳下的村庄，炊烟升起' }),
        n('save', 'output.save', 1520, 0, { name: '长镜头' }),
      ],
      edges: [
        e('p1', 'text', 'v1', 'prompt'),
        e('v1', 'video', 'x1', 'video'),
        e('x1', 'video', 'x2', 'video'),
        e('x2', 'video', 'save', 'media'),
      ],
    },
  },
  {
    id: 'photo-restore',
    category: 'image',
    modules: ['image'],
    icon: '🖼️',
    name: L('图片高清放大', 'Image upscale'),
    description: L('上传一张图 → Real-ESRGAN 放大，适合老照片、网络小图。', 'Upload an image → Real-ESRGAN upscale.'),
    wizard: [{ nodeId: 'img', paramId: 'assetId', label: L('图片', 'Image'), kind: 'asset' }],
    graph: {
      nodes: [n('img', 'input.image', 0, 0), n('up', 'image.upscale', 380, 0), n('save', 'output.save', 760, 0, { name: '高清图' })],
      edges: [e('img', 'image', 'up', 'image'), e('up', 'image', 'save', 'media')],
    },
  },
];

/** For U23 templates: give nodes a display name ("镜头 N" / "镜头 N · 首帧" let the storyboard recognise shots). */
function withLabel<T extends { data: { params: Record<string, unknown> } }>(node: T, label: string) {
  return { ...node, data: { ...node.data, label } };
}

// ---------------- Template language: when the user picks English, sample copy / prompts / output names / node names in template graphs switch to English ----------------
/** Whole-string lookup (including Chinese samples in node default params); add the English here when adding a Chinese sample — a test checks for gaps. */
const EN: Record<string, string> = {
  '毕业季，和好友在天台看最后一次日落': 'Graduation season: watching one last sunset on the rooftop with friends',
  夏夜海边的城市恋爱: 'A summer-night love story in a seaside city',
  'MV 歌曲': 'MV song',
  '电影感写实摄影，暖色黄昏': 'Cinematic realistic photography, warm dusk light',
  '霓虹雨夜的城市街景，电影感，35mm': 'A neon-lit city street on a rainy night, cinematic, 35mm',
  'MV 片段': 'MV clip',
  '清晨薄雾中的江南古镇，一只白猫跳上石桥，远处传来摇橹声':
    'A water town in the early-morning mist; a white cat jumps onto a stone bridge while oars creak in the distance',
  '一张城市流行唱片封面，霓虹雨夜': 'A city-pop album cover, neon rainy night',
  动态画面: 'Animated scene',
  '雨夜霓虹街头，一位女歌手撑着透明伞缓缓走来，镜头慢推':
    'A neon street on a rainy night; a female singer walks slowly toward the camera under a clear umbrella, slow push-in',
  我的视频: 'My video',
  '雨夜的咖啡馆，久别重逢': 'A café on a rainy night, meeting again after years apart',
  新歌: 'New song',
  '音乐节海报，标题「夏夜不眠」，霓虹手写字体，城市天台乐队演出':
    'Music festival poster titled "Summer Nights Awake", neon hand-lettered type, a band playing on a city rooftop',
  海报: 'Poster',
  '[Verse]\n路灯眨着眼睛 偷看谁的身影\n街道哼着小调 节奏多轻盈\n\n[Chorus]\n今晚不眠 快乐无限\n城市在狂欢 我们在中间\n':
    "[Verse]\nStreetlights blink their eyes, catching someone's silhouette\nThe avenue hums a tune, light on its feet\n\n[Chorus]\nNo sleep tonight, the joy has no end\nThe city is dancing and we're right in the middle\n",
  '保持旋律音高和节奏，改为爵士和声': 'Keep the melody pitches and rhythm; reharmonize with jazz chords',
  我的作品: 'My work',
  '雨夜的豪门宴会厅外，被赶出门的女主浑身湿透，回头望向灯火通明的大厅':
    'Outside a lavish banquet hall on a rainy night, the heroine, thrown out and soaked through, looks back at the brightly lit hall',
  '他们以为，我再也回不来了。': 'They thought I would never come back.',
  '电影感写实，竖屏短剧，高对比戏剧光': 'Cinematic realism, vertical short drama, high-contrast dramatic lighting',
  '三年后，同一扇大门被推开，女主一身白色西装走进宴会厅，全场安静':
    'Three years later the same doors swing open; the heroine walks into the hall in a white suit and the room falls silent',
  '三年了，该算账了。': 'Three years. Time to settle the score.',
  '男主手中的酒杯一顿，抬头与女主对视，特写他震惊的眼神':
    'The hero freezes with his glass mid-air and meets her gaze; close-up on his stunned eyes',
  '是她……她怎么会回来？': "It's her… how is she back?",
  '他们以为，我再也回不来了。\n三年了，该算账了。\n是她……她怎么会回来？':
    "They thought I would never come back.\nThree years. Time to settle the score.\nIt's her… how is she back?",
  短剧开场: 'Short drama opener',
  '一款磨砂黑保温杯，24 小时保温，杯身有极简白色 logo，适合通勤和户外':
    'A matte-black insulated bottle that keeps drinks hot for 24 hours, with a minimal white logo — made for commutes and the outdoors',
  '高端商业广告摄影，产品英雄镜头，干净背景，柔和轮廓光':
    'Premium commercial product photography, hero shot, clean background, soft rim light',
  '微距产品细节特写，质感材质，浅景深，商业广告摄影':
    'Macro close-up of product details, tactile materials, shallow depth of field, commercial photography',
  '一杯温度，陪你一整天\n保温 24 小时': 'Warmth that lasts all day\nHot for 24 hours',
  产品广告: 'Product ad',
  '大家好，今天用一分钟告诉你，为什么早睡比早起更重要。':
    "Hi everyone — in one minute I'll tell you why going to bed early matters more than getting up early.",
  '自然亲切，像和朋友聊天': 'Natural and warm, like chatting with a friend',
  '一位亲和的年轻女主播，半身像，正对镜头微笑，干净的演播室背景，柔和正面光，写实摄影':
    'A friendly young female presenter, half-length portrait, smiling at the camera, clean studio background, soft front light, realistic photography',
  口播视频: 'Talking-head video',
  透明底: 'Transparent background',
  商品透明底: 'Product cutout',
  '把这件产品放在晨光下的大理石台面上，背景是虚化的绿植，商业摄影质感，保持产品外观不变':
    'Place this product on a marble counter in morning light with blurred plants behind it, commercial photography look, keep the product unchanged',
  换场景: 'New scene',
  商品场景图: 'Product in scene',
  加字幕视频: 'Subtitled video',
  '欢迎来到我们的直播间，今天给大家带来三款新品。': 'Welcome to our live stream — today we have three new products for you.',
  配音对口型: 'Dubbed and lip-synced',
  人声: 'Vocals',
  伴奏: 'Instrumental',
  '清晨的江南古镇，薄雾笼罩石桥，一位撑着油纸伞的姑娘缓缓走过，镜头缓慢推进':
    'An old water town at dawn, mist over a stone bridge, a young woman with an oil-paper umbrella walks slowly across, slow push-in',
  'Wan 视频': 'Wan video',
  '无人机视角掠过金色麦田，远处是一座红色风车': 'A drone glides over golden wheat fields toward a red windmill in the distance',
  '镜头继续向前，飞过风车，看到一条蜿蜒的小河': 'The camera keeps flying forward past the windmill and finds a winding stream',
  '沿着小河飞向夕阳下的村庄，炊烟升起': 'Following the stream toward a village at sunset, chimney smoke rising',
  长镜头: 'Long take',
  高清图: 'Upscaled image',
  '温柔的女声，适合下雨天听': 'Gentle female vocal, perfect for a rainy day',
};
/** Non-text params that also change in English templates (lyrics language, dialogue language). */
const EN_PARAMS: Record<string, Record<string, unknown>> = {
  'agent.lyrics': { language: 'en' },
  'agent.video_director': { dialogue_language: 'English' },
};
const CJK = /[一-鿿]/;
const enLabel = (s: string) => EN[s] ?? s.replace(/^镜头 (\d+) · 首帧$/, 'Shot $1 · First frame').replace(/^镜头 (\d+)$/, 'Shot $1');

function localizeGraph(graph: WorkflowGraph, lang: 'zh' | 'en'): WorkflowGraph {
  if (lang === 'zh') return graph;
  return {
    ...graph,
    nodes: graph.nodes.map((node) => {
      const params: Record<string, unknown> = {};
      const zhDefaults = defaultParams(node.type, 'zh');
      const enDefaults = defaultParams(node.type, 'en');
      for (const [k, v] of Object.entries(node.data.params ?? {}))
        params[k] =
          v === zhDefaults[k] && zhDefaults[k] !== enDefaults[k] ? enDefaults[k] : typeof v === 'string' && CJK.test(v) ? (EN[v] ?? v) : v;
      Object.assign(params, EN_PARAMS[node.type] ?? {});
      const label = (node.data as { label?: string }).label;
      return { ...node, data: { ...node.data, params, ...(label ? { label: enLabel(label) } : {}) } };
    }),
  };
}

/** Built-in templates for a language (names / descriptions are already bilingual and shown by UI language; this swaps the canvas content). */
export function templatesFor(lang: 'zh' | 'en'): Template[] {
  return TEMPLATES.map((t) => ({ ...t, graph: localizeGraph(t.graph, lang) }));
}
/** For tests: places where Chinese remains in the English version. */
export function untranslated(): string[] {
  const out: string[] = [];
  for (const t of templatesFor('en'))
    for (const node of t.graph.nodes) {
      for (const [k, v] of Object.entries(node.data.params)) if (typeof v === 'string' && CJK.test(v)) out.push(`${t.id}/${node.id}.${k}`);
      const label = (node.data as { label?: string }).label;
      if (label && CJK.test(label)) out.push(`${t.id}/${node.id}.label`);
    }
  return out;
}
