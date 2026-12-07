// Create-page draft (Slate-style composer): one sentence + a mode + optional choices. Anything left unset is up to the agent.
// The guided flow hands the brief to the agent as one message with the choices written out as requirements.
import { SAFE_ZONES } from '@kiloframe/shared';
import { pick, registerStrings } from '../../lib/i18n';

export type Kind = 'agent' | 'image' | 'video' | 'music' | 'model3d';
export type Auto = 'auto';
export interface Draft {
  kind: Kind;
  brief: string;
  web: boolean;
  style: string | Auto;
  seconds: number | Auto;
  ratio: string | Auto;
  voice: boolean | Auto;
  /** true = burned into the picture, 'soft' = a subtitle track of the film (+ .srt, editable in a JianYing draft) */
  captions: boolean | 'soft' | Auto;
  bgm: 'off' | 'procedural' | 'ai' | Auto;
  review: boolean;
  look: 'product' | 'animation' | Auto;
  /** Music: generative model (vocals, paid) or muser (instrumental, local, free) */
  engine: 'model' | 'procedural' | Auto;
  /** Vertical films for short-video apps: a platform's safe zone to keep captions and key visuals inside, or none */
  safe: string | 'off' | Auto;
  /** Films: see the storyboard (scenes, lines, length) and approve it before anything is rendered */
  confirmBoard: boolean;
  /** A sung song: the agent shows the lyrics for approval (and rewrites them on request) before generating it */
  confirmLyrics: boolean;
  /** Narration engine: the voice endpoint (Qwen3-TTS / CosyVoice) or Amazon Polly */
  tts: 'endpoint' | 'polly' | Auto;
  /** Programmatic (muser) music bed: mood and tempo */
  bgmMood: string | Auto;
  /** Let the agent pick this machine's third-party (VST3 / CLAP / LV2) instruments and effects for the programmatic music */
  bgmPlugins: boolean;
  bgmTempo: 'slow' | 'mid' | 'fast' | Auto;
  /** AI music bed: instrumental only, or a sung song (then its genre and voice) */
  bgmVocal: 'instrumental' | 'vocal' | Auto;
  bgmGenre: string | Auto;
  bgmVoice: 'female' | 'male' | 'duet' | Auto;
  /** Films: output resolution and frame rate */
  res: '720' | '1080' | Auto;
  fps: 30 | 60 | Auto;
}

export const DEFAULT_DRAFT: Draft = {
  kind: 'agent',
  brief: '',
  web: true,
  style: 'auto',
  seconds: 'auto',
  ratio: 'auto',
  voice: 'auto',
  captions: 'auto',
  bgm: 'auto',
  review: false,
  look: 'auto',
  engine: 'auto',
  safe: 'auto',
  confirmBoard: false,
  confirmLyrics: false,
  tts: 'auto',
  bgmMood: 'auto',
  bgmPlugins: true,
  bgmTempo: 'auto',
  bgmVocal: 'auto',
  bgmGenre: 'auto',
  bgmVoice: 'auto',
  res: 'auto',
  fps: 'auto',
};

export const DURATIONS: Record<Kind, number[]> = {
  agent: [15, 30, 60, 90, 180],
  video: [5, 8, 10, 15],
  music: [30, 60, 120, 180],
  image: [],
  model3d: [],
};
export const RATIOS: Record<Kind, string[]> = {
  agent: ['16:9', '9:16', '1:1', '4:3', '3:4', '4:5'],
  video: ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9'],
  image: ['1:1', '16:9', '9:16', '4:3', '3:4'],
  music: [],
  model3d: [],
};

registerStrings({
  zh: {
    compose: {
      kinds: { agent: '视频制作', image: '图像', video: '视频片段', music: '音乐', model3d: '3D 素材' },
      titles: {
        agent: '想做一支什么样的片子？',
        image: '想画一张什么样的图？',
        video: '想要一段什么样的镜头？',
        music: '想写一首什么样的歌？',
        model3d: '想做一个什么样的 3D 素材？',
      },
      subs: {
        agent: '写一句话就够了：讲什么、给谁看、多长。Agent 会查资料、写稿、定画风，用代码动画或 AI 镜头做成片。',
        image: '写下画面：主体、场景、光线、风格。Agent 会补全提示词并生成。',
        video: '写下镜头：发生什么、怎么运镜、多长。Agent 会补全提示词并生成。',
        music: '给一个主题或几句歌词，Agent 会补齐曲风和结构，生成整首歌。',
        model3d:
          '一句话说想做什么，也可以说用在哪里。Agent 会写出三维模型（会动的带上动作），渲染多角度图和转圈视频，之后视频里能直接引用。',
      },
      placeholders: {
        agent: '想做什么片子？讲什么、给谁看、什么风格、多长都可以写',
        image: '描述画面：主体、场景、光线、风格',
        video: '描述这段视频：主体、动作、镜头怎么动、氛围',
        music: '想要什么歌？主题、情绪、曲风、人声或乐器',
        model3d: '描述这个 3D 素材：长什么样、有什么动作',
      },
      ideas: {
        image: [
          '清晨的海边咖啡馆，木质吧台，暖光，胶片质感',
          '小红书封面：极简书桌，一杯拿铁，大字标题留白',
          '赛博朋克雨夜街头，霓虹倒影，电影感广角',
          '产品白底图：玻璃香水瓶，柔光，干净阴影',
        ],
        video: [
          '一只橘猫跳上窗台，镜头缓缓推近，午后阳光',
          '咖啡倒进玻璃杯，慢动作，暖色微距',
          '城市夜景延时，车流光轨，镜头缓慢横移',
          '一朵花在清晨绽放，逆光，浅景深',
        ],
        music: [
          '写一首关于夏天和毕业的轻快民谣',
          '雨夜咖啡馆，温暖的爵士，轻柔女声，低音提琴与钢琴',
          '给科普短视频配的轻快电子乐，30 秒，没有人声',
          '国风古琴与笛子，宁静的山水意境',
        ],
        model3d: [
          '一个圆头圆脑的小机器人吉祥物，会挥手打招呼',
          '卡通小恐龙，原地蹦跳',
          '一台复古收音机，天线会转',
          '低多边形风格的小房子，烟囱冒烟',
        ],
      },
      auto: '交给 Agent',
      more: '更多设置',
      style: '画风',
      seconds: '时长',
      ratio: '画幅',
      voice: '配音',
      captions: '字幕',
      bgm: '背景音乐',
      bgms: { off: '不要', procedural: '程序作曲', ai: 'AI 生成' },
      safe: '短视频安全区',
      safeOff: '不需要',
      safePlatform: '平台',
      safeHints: {
        auto: '按用途判断：说了发哪个平台就避开它的界面',
        off: '画面可以铺满，适合横屏、网页或不在短视频平台播放',
        on: '{{name}} 的顶栏、底部标题和右侧按钮会盖住边缘：字幕和主要画面放在安全区内',
      },
      engine: '作曲方式',
      engines: { model: '生成式模型', procedural: '程序编曲' },
      engineHints: {
        auto: '按描述判断：要唱歌词用生成式模型，纯音乐用程序编曲',
        model: 'AI 音乐模型生成整首歌，可以唱歌词、有人声；云端生成，收费，先给你看歌词再生成',
        procedural: '本机编曲引擎 muser 编排渲染，只有乐器、不唱歌；免费，几十秒一首，可指定乐器和段落',
      },
      review: '自动评估并修改',
      board: '先确认分镜',
      bgmMoodL: '情绪',
      bgmTempoL: '速度',
      bgmVocalL: '类型',
      bgmGenreL: '曲风',
      bgmVoiceL: '人声',
      moods: {
        calm: '平静',
        hopeful: '希望',
        bright: '明亮',
        tech: '科技',
        warm: '温暖',
        tense: '紧张',
        cinematic: '电影感',
        sad: '忧伤',
        epic: '史诗',
        playful: '俏皮',
        lofi: 'Lo-fi',
        chinese: '国风',
        edm: '动感电子',
      },
      moodsMore: '列出的是常用的几种；想要别的（如神秘、浪漫、爵士、摇滚、嘻哈、8-bit），直接写在描述里，Agent 会照着编',
      plugins: '本机 muser 配了 {{i}} 个第三方乐器、{{f}} 个效果器，建议让 Agent 按片子挑',
      pluginsOn: '让 Agent 从本机插件里挑乐器和效果器',
      tempos: { slow: '慢', mid: '中', fast: '快' },
      vocals: { instrumental: '纯背景音乐', vocal: '人声演唱' },
      genres: {
        pop: '流行',
        rap: '说唱',
        folk: '民谣',
        rock: '摇滚',
        electronic: '电子',
        chinese: '国风',
        rnb: 'R&B',
        jazz: '爵士',
        classical: '古典',
      },
      voices: { female: '女声', male: '男声', duet: '对唱' },
      ttsModel: '配音模型',
      ttsModels: { endpoint: '开源模型（Qwen3-TTS / CosyVoice）', polly: 'Amazon Polly' },
      ttsHints: {
        endpoint: '部署在语音 Endpoint 上，可以克隆角色的声音',
        polly: '不用部署，直接调用 AWS，按字符计费；中文 Zhiyu、粤语 Hiujin，还有英日韩音色',
      },
      boardHint: '开：Agent 先出分镜（每镜标题、旁白、时长、画面要点）给你确认，确认后才开始做',
      lyricsFirst: '先确认歌词',
      lyricsFirstHint: '开：Agent 先把歌词写好给你看，可以直接改，也可以让它按你的意见重写，确认后才生成歌曲',
      specs: '规格',
      specsTitle: '规格与声音',
      res: '清晰度',
      fps: '帧率',
      picture: '画面',
      sound: '声音',
      fpsN: '{{n}} 帧',
      reviewHint: '开：渲染后对照检查、反复改进（更慢）；关：只做一遍基础检查',
      look: '风格',
      looks: { product: '实体产品', animation: '动画素材' },
      lookHints: {
        auto: '按描述判断怎么做最合适',
        product: '真实比例，像产品渲染图。适合产品、器材、家电、交通工具',
        animation: '造型夸张、配色鲜明。适合角色、卡通道具、吉祥物',
      },
      on: '开',
      off: '关',
      soft: '外挂',
      burned: '内嵌',
      sec: '{{n}} 秒',
      min: '{{n}} 分钟',
      start: '开始制作',
      startWorkflow: '在画布上打开',
      card: {
        aria: '任务概览',
        title: '片名',
        untitled: '片名（暂定）',
        kind: '类型',
        style: '画风',
        spec: '规格',
        web: '联网',
        flow: '流程',
        wizardFlow: '向导：和 Agent 对话，左边看结果',
        workflowFlow: '画布：Agent 在画布上搭节点',
      },
      ask: {
        req: '要求',
        kind: {
          agent: '做一支视频（由你判断用代码动画还是 AI 镜头）',
          image: '生成一张图',
          video: '生成一段视频片段',
          music: '写一首歌并生成',
          musicProcedural: '用 muser 程序编曲做一首纯音乐（make_music，本机免费，不要人声、不要视频）',
          model3d: '做一个 3D 素材（用 3D 素材工具：写 three.js 模型、渲染检查、保存进素材库）',
        },
        style: '画风',
        seconds: '时长 {{n}} 秒',
        ratio: '画幅 {{r}}',
        voice: '配音：{{v}}',
        captions: '字幕：{{v}}',
        tts: {
          endpoint: '配音用语音 Endpoint 上的开源模型（create_motion_film 的 tts=endpoint：Qwen3-TTS，克隆用 CosyVoice）',
          polly: '配音用 Amazon Polly（create_motion_film 的 tts=polly，中文音色 Zhiyu，不用部署 Endpoint）',
        },
        bgmMood: '程序配乐的情绪：{{v}}（make_music / 程序配乐的 mood）',
        bgmTempo: '程序配乐的速度：{{v}}',
        bgmPlugins:
          '程序配乐可以用本机的第三方插件：先读 get_music_guide 的 plugins，按片子挑合适的乐器和效果器，写进 muser 工程（bgm_arrangement / make_music 的 arrangement），用 check_music 校验',
        songInstrumental: '做纯音乐，不要人声（compose_song 的风格里写 instrumental）',
        songStyle: '曲风：{{genre}}；人声：{{voice}}（写进 compose_song 的风格标签）',
        bgmInstrumental: 'AI 配乐只要纯背景音乐，不要人声（compose_song 的风格里写 instrumental，歌词只写段落标记）',
        bgmVocal: 'AI 配乐要一首人声演唱的歌：曲风 {{genre}}，人声 {{voice}}；歌词贴合片子内容，先给我看歌词',
        lyrics:
          '先确认歌词：写好歌词后先调 request_budget，把完整歌词（带 [Verse]/[Chorus] 段落）、曲风和歌名放进 compose_song 项给我确认，确认前不要生成歌曲；我说要改歌词时，按我的意见重写后再给我确认',
        board: '先给我看分镜：每一镜的标题、旁白 / 字幕、时长和画面要点，我确认后再开始做（还没确认前不要渲染）',
        res: '清晰度 {{r}}p（create_motion_film 的 resolution）',
        fps: '帧率 {{f}}（create_motion_film 的 fps）',
        captionsSoft:
          '字幕用外挂方式：create_motion_film 带 caption_mode=soft，画面里不画字幕，成片节点生成可开关的字幕轨和 .srt（场景里也不要自己画字幕）',
        bgm: '背景音乐：{{v}}',
        review: '做完后自动评估并修改：{{v}}',
        reviewOff: '只做一遍基础检查，不要反复评估',
        look: '3D 风格：{{v}}',
        engine: '作曲方式：{{v}}',
        safe: '竖屏要发 {{v}}：create_motion_film 带 safe_zone={{id}}，字幕和文字、人脸、关键图形都放在安全区内，用 motion_preview 的 with_safe_zone 图检查',
        safeOff: '不需要短视频安全区（safe_zone=none），画面可以铺满',
      },
    },
  },
  en: {
    compose: {
      kinds: { agent: 'Film', image: 'Image', video: 'Video clip', music: 'Music', model3d: '3D asset' },
      titles: {
        agent: 'What film would you like to make?',
        image: 'What should the picture be?',
        video: 'What shot do you want?',
        music: 'What should the song be about?',
        model3d: 'What 3D asset do you want?',
      },
      subs: {
        agent:
          'One sentence is enough: what it is about, who it is for, how long. The agent researches, writes, picks a look and makes the film with code animation or AI shots.',
        image: 'Describe the picture: subject, setting, light, style. The agent completes the prompt and generates it.',
        video: 'Describe the shot: what happens, how the camera moves, how long. The agent completes the prompt and generates it.',
        music: 'Give a theme or a few lines of lyrics; the agent fills in the style and structure and generates the song.',
        model3d:
          'Say what to make, and what it is for if you like. The agent writes a 3D model (with actions if it moves), renders views and a turntable, and your films can use it.',
      },
      placeholders: {
        agent: 'What film? The topic, who it is for, the look and the length all help',
        image: 'Describe the picture: subject, setting, light, style',
        video: 'Describe the clip: subject, action, camera move, mood',
        music: 'What song? Theme, mood, genre, voice or instruments',
        model3d: 'Describe the 3D asset: how it looks and moves',
      },
      ideas: {
        image: [
          'A seaside café at dawn, wooden counter, warm light, film look',
          'A social cover: minimal desk, a latte, room for a big title',
          'A cyberpunk street on a rainy night, neon reflections, cinematic wide',
          'Product shot on white: a glass perfume bottle, soft light, clean shadow',
        ],
        video: [
          'A ginger cat jumps onto the windowsill, slow push-in, afternoon sun',
          'Coffee poured into a glass, slow motion, warm macro',
          'City night time-lapse, light trails, slow pan',
          'A flower opening at dawn, backlit, shallow depth of field',
        ],
        music: [
          'A breezy folk song about summer and graduation',
          'A rainy-night café, warm jazz, soft female vocals, double bass and piano',
          'Upbeat electronic bed for an explainer, 30 s, no vocals',
          'Guqin and dizi, a calm landscape mood',
        ],
        model3d: [
          'A round little robot mascot that waves hello',
          'A cartoon baby dinosaur hopping in place',
          'A retro radio with a turning antenna',
          'A low-poly cottage with a smoking chimney',
        ],
      },
      auto: 'Up to the agent',
      more: 'More',
      style: 'Look',
      seconds: 'Length',
      ratio: 'Frame',
      voice: 'Voice-over',
      captions: 'Captions',
      bgm: 'Music bed',
      bgms: { off: 'None', procedural: 'Procedural', ai: 'AI' },
      safe: 'Short-video safe zone',
      safeOff: 'None',
      safePlatform: 'the platform',
      safeHints: {
        auto: 'Decided from the brief: name a platform and its UI is avoided',
        off: 'The picture may fill the frame: landscape, web, or not for short-video apps',
        on: '{{name}}: the top bar, bottom title and side buttons cover the edges; captions and key visuals stay inside the safe zone',
      },
      engine: 'Engine',
      engines: { model: 'Generative model', procedural: 'Procedural' },
      engineHints: {
        auto: 'Decided from the brief: vocals and lyrics go to the model, instrumentals to the procedural engine',
        model: 'An AI music model makes the whole song, lyrics sung with vocals; cloud, paid, you see the lyrics first',
        procedural:
          'Arranged and rendered on this machine by muser: instruments only, no singing; free, under a minute, instruments and sections to order',
      },
      review: 'Review and refine',
      board: 'Storyboard first',
      bgmMoodL: 'Mood',
      bgmTempoL: 'Tempo',
      bgmVocalL: 'Kind',
      bgmGenreL: 'Genre',
      bgmVoiceL: 'Voice',
      moods: {
        calm: 'Calm',
        hopeful: 'Hopeful',
        bright: 'Bright',
        tech: 'Tech',
        warm: 'Warm',
        tense: 'Tense',
        cinematic: 'Cinematic',
        sad: 'Sad',
        epic: 'Epic',
        playful: 'Playful',
        lofi: 'Lo-fi',
        chinese: 'Chinese',
        edm: 'EDM',
      },
      moodsMore:
        'The common ones; for others (mystery, romantic, jazz, rock, hip-hop, 8-bit) write it in the brief and the agent arranges it',
      plugins: 'muser on this machine has {{i}} third-party instruments and {{f}} effects: let the agent pick for the film',
      pluginsOn: "Let the agent pick this machine's plugin instruments and effects",
      tempos: { slow: 'Slow', mid: 'Medium', fast: 'Fast' },
      vocals: { instrumental: 'Instrumental bed', vocal: 'Sung song' },
      genres: {
        pop: 'Pop',
        rap: 'Rap',
        folk: 'Folk',
        rock: 'Rock',
        electronic: 'Electronic',
        chinese: 'Chinese traditional',
        rnb: 'R&B',
        jazz: 'Jazz',
        classical: 'Classical',
      },
      voices: { female: 'Female', male: 'Male', duet: 'Duet' },
      ttsModel: 'Voice model',
      ttsModels: { endpoint: 'Open models (Qwen3-TTS / CosyVoice)', polly: 'Amazon Polly' },
      ttsHints: {
        endpoint: "On the voice endpoint; can clone a character's voice",
        polly: 'No deployment, called on AWS, billed per character; Mandarin, Cantonese, English, Japanese and Korean voices',
      },
      lyricsFirst: 'Lyrics first',
      lyricsFirstHint:
        'On: the agent shows you the lyrics first; edit them or ask for a rewrite, and the song is made only once you approve',
      boardHint:
        'On: the agent shows the storyboard (scene titles, narration, length, key visuals) for you to approve before making anything',
      specs: 'Specs',
      specsTitle: 'Specs and sound',
      res: 'Resolution',
      fps: 'Frame rate',
      picture: 'Picture',
      sound: 'Sound',
      fpsN: '{{n}} fps',
      reviewHint: 'On: check the render and refine repeatedly (slower); off: one basic check',
      look: 'Kind',
      looks: { product: 'Product', animation: 'Animation' },
      lookHints: {
        auto: 'Decided from your description',
        product: 'Real proportions, like a product render. Products, gear, appliances, vehicles',
        animation: 'Stylised shapes, bold colours. Characters, cartoon props, mascots',
      },
      on: 'On',
      off: 'Off',
      soft: 'Soft',
      burned: 'Burned in',
      sec: '{{n}} s',
      min: '{{n}} min',
      start: 'Start',
      startWorkflow: 'Open on the canvas',
      card: {
        aria: 'Overview',
        title: 'Title',
        untitled: 'Title (working)',
        kind: 'Kind',
        style: 'Look',
        spec: 'Spec',
        web: 'Web',
        flow: 'Flow',
        wizardFlow: 'Guided: talk to the agent, results on the left',
        workflowFlow: 'Canvas: the agent builds nodes on the canvas',
      },
      ask: {
        req: 'Requirements',
        kind: {
          agent: 'Make a film (your call: code animation or AI shots)',
          image: 'Generate an image',
          video: 'Generate a video clip',
          music: 'Write and generate a song',
          musicProcedural: 'Make an instrumental track with muser procedural arrangement (make_music, local and free; no vocals, no video)',
          model3d: 'Make a 3D asset (with the 3D asset tools: write a three.js model, render and check, save it to the library)',
        },
        style: 'Look',
        seconds: '{{n}} seconds long',
        ratio: 'Frame {{r}}',
        voice: 'Voice-over: {{v}}',
        captions: 'Captions: {{v}}',
        tts: {
          endpoint:
            'Narrate with the open models on the voice endpoint (create_motion_film tts=endpoint: Qwen3-TTS, CosyVoice for cloning)',
          polly: 'Narrate with Amazon Polly (create_motion_film tts=polly; no endpoint needed)',
        },
        bgmMood: 'Programmatic music mood: {{v}} (make_music / procedural music mood)',
        bgmTempo: 'Programmatic music tempo: {{v}}',
        bgmPlugins:
          "The programmatic music may use this machine's third-party plugins: read the plugins in get_music_guide, pick instruments and effects that suit the film, write them into the muser project (bgm_arrangement / make_music arrangement), check it with check_music",
        songInstrumental: 'Make it instrumental, no vocals (instrumental in the compose_song style)',
        songStyle: 'Genre: {{genre}}; voice: {{voice}} (in the compose_song style tags)',
        bgmInstrumental:
          'AI music: an instrumental bed only, no vocals (instrumental in the compose_song style; section headers only as lyrics)',
        bgmVocal: 'AI music: a sung song, genre {{genre}}, voice {{voice}}; lyrics about the film, show me the lyrics first',
        lyrics:
          'Lyrics first: once the lyrics are written, call request_budget with the full lyrics ([Verse]/[Chorus] headers), style and title in the compose_song item for me to approve; do not make the song before that. When I ask for other lyrics, rewrite them as I say and show me again',
        board:
          "Show me the storyboard first: each scene's title, narration / captions, length and key visuals; start making it only after I approve (render nothing before that)",
        res: 'Resolution {{r}}p (create_motion_film resolution)',
        fps: 'Frame rate {{f}} (create_motion_film fps)',
        captionsSoft:
          'Soft subtitles: create_motion_film with caption_mode=soft; no captions in the picture (do not draw them in scene code either), the Compose node makes a switchable subtitle track and an .srt',
        bgm: 'Music bed: {{v}}',
        review: 'Review and refine when done: {{v}}',
        reviewOff: 'One basic check only, no repeated review',
        look: '3D kind: {{v}}',
        engine: 'Engine: {{v}}',
        safe: 'Vertical film for {{v}}: create_motion_film with safe_zone={{id}}; captions, text, faces and key visuals inside the safe zone, checked with the with_safe_zone stills of motion_preview',
        safeOff: 'No short-video safe zone (safe_zone=none); the picture may fill the frame',
      },
    },
  },
});

type T = (k: string, o?: Record<string, unknown>) => string;
export const secLabel = (t: T, n: number) => (n >= 60 && n % 60 === 0 ? t('ui.compose.min', { n: n / 60 }) : t('ui.compose.sec', { n }));
const onOff = (t: T, v: boolean) => (v ? t('ui.compose.on') : t('ui.compose.off'));

/** Spec rows shown on the overview card (only what applies to this kind) */
/** The safe zone applies to vertical films (or when the frame is left to the agent) */
export const safeApplies = (d: Draft) => d.kind === 'agent' && (d.ratio === 'auto' || d.ratio === '9:16');
const safeName = (id: string) => pick(SAFE_ZONES.find((z) => z.id === id)?.label ?? { zh: id, en: id });

/** The work includes a sung song (AI music with vocals): its lyrics can be approved first */
export const singsSong = (d: Draft) =>
  (d.kind === 'agent' && d.bgm === 'ai' && d.bgmVocal === 'vocal') ||
  (d.kind === 'music' && d.engine !== 'procedural' && d.bgmVocal !== 'instrumental');

export function specRows(t: T, d: Draft): [string, string, boolean][] {
  const auto = t('ui.compose.auto');
  const rows: [string, string, boolean][] = [];
  if (DURATIONS[d.kind].length)
    rows.push([t('ui.compose.seconds'), d.seconds === 'auto' ? auto : secLabel(t, d.seconds), d.seconds !== 'auto']);
  if (RATIOS[d.kind].length) rows.push([t('ui.compose.ratio'), d.ratio === 'auto' ? auto : d.ratio, d.ratio !== 'auto']);
  if (d.kind === 'agent') {
    rows.push([t('ui.compose.voice'), d.voice === 'auto' ? auto : onOff(t, d.voice), d.voice !== 'auto']);
    rows.push([
      t('ui.compose.captions'),
      d.captions === 'auto'
        ? auto
        : d.captions === 'soft'
          ? t('ui.compose.soft')
          : d.captions
            ? t('ui.compose.burned')
            : t('ui.compose.off'),
      d.captions !== 'auto',
    ]);
    rows.push([t('ui.compose.bgm'), d.bgm === 'auto' ? auto : t(`compose.bgms.${d.bgm}`), d.bgm !== 'auto']);
    if (d.res !== 'auto') rows.push([t('ui.compose.res'), `${d.res}p`, true]);
    if (d.fps !== 'auto') rows.push([t('ui.compose.fps'), t('ui.compose.fpsN', { n: d.fps }), true]);
    if (d.confirmBoard) rows.push([t('ui.compose.board'), t('ui.compose.on'), true]);
  }
  if (d.confirmLyrics && singsSong(d)) rows.push([t('ui.compose.lyricsFirst'), t('ui.compose.on'), true]);
  if (safeApplies(d))
    rows.push([
      t('ui.compose.safe'),
      d.safe === 'auto' ? auto : d.safe === 'off' ? t('ui.compose.safeOff') : safeName(d.safe),
      d.safe !== 'auto',
    ]);
  if (d.kind === 'music')
    rows.push([t('ui.compose.engine'), d.engine === 'auto' ? auto : t(`compose.engines.${d.engine}`), d.engine !== 'auto']);
  if (d.kind === 'agent' || d.kind === 'model3d') rows.push([t('ui.compose.review'), onOff(t, d.review), true]);
  return rows;
}

/** The first message for the agent: the brief, then the choices as requirements */
export function askOf(t: T, d: Draft, styleName: (id: string) => string, hasPlugins = false) {
  const req: string[] = [t(`compose.ask.kind.${d.kind === 'music' && d.engine === 'procedural' ? 'musicProcedural' : d.kind}`)];
  if (d.kind === 'music' && d.engine === 'model') req.push(t('compose.ask.engine', { v: `${t('compose.engines.model')}（compose_song）` }));
  if (d.kind === 'music' && d.engine === 'procedural') {
    if (d.bgmMood !== 'auto') req.push(t('compose.ask.bgmMood', { v: `${t(`compose.moods.${d.bgmMood}`)}（${d.bgmMood}）` }));
    if (d.bgmTempo !== 'auto') req.push(t('compose.ask.bgmTempo', { v: t(`compose.tempos.${d.bgmTempo}`) }));
    if (d.bgmPlugins && hasPlugins) req.push(t('compose.ask.bgmPlugins'));
  }
  if (d.kind === 'music' && d.engine === 'model') {
    if (d.bgmVocal === 'instrumental') req.push(t('compose.ask.songInstrumental'));
    if (d.bgmVocal === 'vocal' || d.bgmGenre !== 'auto' || d.bgmVoice !== 'auto')
      req.push(
        t('compose.ask.songStyle', {
          genre: d.bgmGenre !== 'auto' ? t(`compose.genres.${d.bgmGenre}`) : t('ui.compose.auto'),
          voice: d.bgmVoice !== 'auto' ? t(`compose.voices.${d.bgmVoice}`) : t('ui.compose.auto'),
        }),
      );
  }
  if (d.kind === 'agent' && d.style !== 'auto') req.push(`${t('compose.ask.style')}：${styleName(d.style)}（${d.style}）`);
  if (DURATIONS[d.kind].length && d.seconds !== 'auto') req.push(t('compose.ask.seconds', { n: d.seconds }));
  if (RATIOS[d.kind].length && d.ratio !== 'auto') req.push(t('compose.ask.ratio', { r: d.ratio }));
  if (d.kind === 'agent') {
    if (d.voice !== 'auto') req.push(t('compose.ask.voice', { v: onOff(t, d.voice) }));
    if (d.captions === 'soft') req.push(t('compose.ask.captionsSoft'));
    else if (d.captions !== 'auto') req.push(t('compose.ask.captions', { v: onOff(t, d.captions) }));
    if (d.bgm !== 'auto') req.push(t('compose.ask.bgm', { v: t(`compose.bgms.${d.bgm}`) }));
    if (d.bgm === 'procedural') {
      if (d.bgmMood !== 'auto') req.push(t('compose.ask.bgmMood', { v: `${t(`compose.moods.${d.bgmMood}`)}（${d.bgmMood}）` }));
      if (d.bgmTempo !== 'auto') req.push(t('compose.ask.bgmTempo', { v: t(`compose.tempos.${d.bgmTempo}`) }));
      if (d.bgmPlugins && hasPlugins) req.push(t('compose.ask.bgmPlugins'));
    }
    if (d.bgm === 'ai') {
      if (d.bgmVocal === 'instrumental') req.push(t('compose.ask.bgmInstrumental'));
      if (d.bgmVocal === 'vocal')
        req.push(
          t('compose.ask.bgmVocal', {
            genre: d.bgmGenre !== 'auto' ? t(`compose.genres.${d.bgmGenre}`) : t('ui.compose.auto'),
            voice: d.bgmVoice !== 'auto' ? t(`compose.voices.${d.bgmVoice}`) : t('ui.compose.auto'),
          }),
        );
    }
    if (d.res !== 'auto') req.push(t('compose.ask.res', { r: d.res }));
    if (d.fps !== 'auto') req.push(t('compose.ask.fps', { f: d.fps }));
    if (d.tts !== 'auto' && d.voice !== false) req.push(t(`compose.ask.tts.${d.tts}`));
    if (d.confirmBoard) req.push(t('compose.ask.board'));
  }
  if (d.confirmLyrics && singsSong(d)) req.push(t('compose.ask.lyrics'));
  if (safeApplies(d) && d.safe !== 'auto')
    req.push(d.safe === 'off' ? t('compose.ask.safeOff') : t('compose.ask.safe', { v: safeName(d.safe), id: d.safe }));
  if (d.kind === 'model3d' && d.look !== 'auto') req.push(t('compose.ask.look', { v: `${t(`compose.looks.${d.look}`)}（${d.look}）` }));
  if (d.kind === 'agent' || d.kind === 'model3d')
    req.push(d.review ? t('compose.ask.review', { v: t('ui.compose.on') }) : t('compose.ask.reviewOff'));
  return `${d.brief.trim()}\n\n【${t('compose.ask.req')}】\n${req.map((r) => `- ${r}`).join('\n')}`;
}
