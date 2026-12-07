/** Modes, script-setter options and viral presets for the Agent dock (U17–U19). Pure data, easy to reuse and test. */
type L = { zh: string; en: string };
const L = (zh: string, en: string): L => ({ zh, en });

export type AgentMode = 'original' | 'adapt' | 'director';

/** Mode chips: sent to the Agent as a prefix instruction with the message */
export const AGENT_MODES: { id: AgentMode; label: L; prefix: L }[] = [
  {
    id: 'original',
    label: L('剧本原创', 'Original script'),
    prefix: L(
      '【模式：剧本原创】你是原创短剧编剧：先确认题材、受众与核心看点，再给出片名与卖点、人物小传、分集大纲（每集结尾留钩子），需要画面时再按分镜落到画布。',
      '[Mode: Original script] You are an original short-drama screenwriter: confirm genre, audience and hooks, then give title & logline, character bios and an episode outline (each episode ends on a hook); move to storyboard on the canvas when visuals are needed.',
    ),
  },
  {
    id: 'adapt',
    label: L('剧本改编', 'Adaptation'),
    prefix: L(
      '【模式：剧本改编】你是改编编剧：忠于原故事的核心人物与主线，压缩成适合竖屏短剧的分集结构，标注改编取舍（删减 / 合并 / 新增）。',
      '[Mode: Adaptation] You are an adaptation screenwriter: keep the source’s core characters and plot, compress into a short-drama episode structure, and note what you cut / merge / add.',
    ),
  },
  {
    id: 'director',
    label: L('导演执导', 'Director'),
    prefix: L(
      '【模式：导演执导】你是导演：把剧本拆成镜头（景别、运镜、动作、台词、时长），写首帧图与视频提示词，并在画布上搭建「首帧 → 视频 → 成片」流程；生成前先列计划。',
      '[Mode: Director] You are the director: break the script into shots (size, camera move, action, line, length), write first-frame and video prompts, and build the first frame → video → film pipeline on the canvas; plan before generating.',
    ),
  },
];

/** Chinese prefixes use 【】, English ones use []: ChatPanel only treats a leading 【】 as a mode tag; English prefixes are shown as-is */
export const withMode = (mode: AgentMode | null, text: string, lang: string) => {
  const m = AGENT_MODES.find((x) => x.id === mode);
  return m ? `${lang.startsWith('zh') ? m.prefix.zh : m.prefix.en}\n\n${text}` : text;
};

// ---------------- U19 script setter ----------------
export const GENRES: L[] = [
  L('玄幻修仙', 'Xianxia fantasy'),
  L('都市现实', 'Urban realism'),
  L('古装言情', 'Period romance'),
  L('悬疑推理', 'Mystery'),
  L('惊悚怪谈', 'Horror'),
  L('犯罪谍战', 'Crime / spy'),
  L('家庭伦理', 'Family drama'),
  L('末世科幻', 'Post-apocalyptic sci-fi'),
  L('历史传奇', 'Historical legend'),
  L('喜剧', 'Comedy'),
  L('主旋律', 'Inspirational'),
  L('体育竞技', 'Sports'),
  L('职场行业', 'Workplace'),
  L('文旅非遗', 'Culture & heritage'),
];
export const AUDIENCES: L[] = [
  L('男频', 'Male-oriented'),
  L('女频', 'Female-oriented'),
  L('全年龄', 'All ages'),
  L('青少年', 'Teens'),
  L('银发族', 'Seniors'),
];
export const ERAS: L[] = [
  L('现代都市', 'Modern city'),
  L('古代', 'Ancient China'),
  L('民国', 'Republican era'),
  L('近未来', 'Near future'),
  L('末世', 'Post-apocalypse'),
  L('架空玄幻', 'Fantasy world'),
];
export const HOOKS: L[] = [
  L('逆袭', 'Underdog rise'),
  L('甜宠', 'Sweet romance'),
  L('复仇', 'Revenge'),
  L('反转', 'Twists'),
  L('爽点密集', 'Rapid payoffs'),
  L('悬念', 'Suspense'),
  L('治愈', 'Healing'),
  L('搞笑', 'Comedy beats'),
  L('群像', 'Ensemble'),
  L('视觉奇观', 'Visual spectacle'),
];
export const ART_STYLES: L[] = [
  L('真人写实', 'Live-action realism'),
  L('电影感', 'Cinematic'),
  L('国漫', 'Chinese animation'),
  L('日漫', 'Anime'),
  L('3D 动画', '3D animation'),
  L('水墨国风', 'Ink-wash'),
  L('赛博朋克', 'Cyberpunk'),
];

export interface ScriptSettings {
  genres: string[];
  audience: string | null;
  persona: string;
  era: string | null;
  hooks: string[];
  artStyle: string | null;
  /** null = auto */
  episodes: number | null;
}
export const EMPTY_SETTINGS: ScriptSettings = {
  genres: [],
  audience: null,
  persona: '',
  era: null,
  hooks: [],
  artStyle: null,
  episodes: 20,
};

/** Top 8 viral presets (matching LibTV's presets). Values are the Chinese option keys; the English UI translates them when building the prompt */
export const PRESETS: { id: string; name: L; blurb: L; settings: ScriptSettings }[] = [
  {
    id: 'xianxia-rise',
    name: L('玄幻修仙逆袭', 'Xianxia underdog'),
    blurb: L('废柴少年得上古传承，一路打脸升级', 'A “trash” disciple inherits ancient power and levels up'),
    settings: {
      genres: ['玄幻修仙'],
      audience: '男频',
      persona: '被宗门逐出的废柴少年，意外获得上古传承',
      era: '架空玄幻',
      hooks: ['逆袭', '爽点密集'],
      artStyle: '国漫',
      episodes: 30,
    },
  },
  {
    id: 'workplace-growth',
    name: L('现实职场成长', 'Workplace growth'),
    blurb: L('实习生在大厂摸爬滚打的成长记', 'An intern grows up inside a big tech company'),
    settings: {
      genres: ['职场行业', '都市现实'],
      audience: '全年龄',
      persona: '名校毕业却屡屡碰壁的实习生，和严厉的女上司',
      era: '现代都市',
      hooks: ['逆袭', '治愈'],
      artStyle: '真人写实',
      episodes: 20,
    },
  },
  {
    id: 'apocalypse-base',
    name: L('末世生存基建', 'Apocalypse base-building'),
    blurb: L('觉醒囤货系统，在末世建起安全区', 'A hoarding system lets the hero build a safe zone'),
    settings: {
      genres: ['末世科幻'],
      audience: '男频',
      persona: '提前重生回末世前三天、觉醒空间系统的普通职员',
      era: '末世',
      hooks: ['爽点密集', '群像'],
      artStyle: '电影感',
      episodes: 30,
    },
  },
  {
    id: 'heritage-visual',
    name: L('非遗国潮视觉', 'Heritage visual'),
    blurb: L('非遗传承人与古物之间的奇幻故事', 'A heritage artisan and a magical relic'),
    settings: {
      genres: ['文旅非遗', '玄幻修仙'],
      audience: '全年龄',
      persona: '守着老手艺的年轻传承人',
      era: '现代都市',
      hooks: ['视觉奇观', '治愈'],
      artStyle: '水墨国风',
      episodes: 12,
    },
  },
  {
    id: 'period-sweet',
    name: L('古代女频甜宠', 'Period sweet romance'),
    blurb: L('替嫁小医女与冷面王爷先婚后爱', 'A stand-in bride healer and a cold prince'),
    settings: {
      genres: ['古装言情'],
      audience: '女频',
      persona: '替姐出嫁的小医女，冷面腹黑的王爷',
      era: '古代',
      hooks: ['甜宠', '反转'],
      artStyle: '真人写实',
      episodes: 24,
    },
  },
  {
    id: 'rules-horror',
    name: L('规则怪谈悬疑', 'Rule-based horror'),
    blurb: L('违反规则就会消失的诡异公寓', 'An apartment where breaking a rule means vanishing'),
    settings: {
      genres: ['惊悚怪谈', '悬疑推理'],
      audience: '青少年',
      persona: '搬进诡异公寓的大学生，手里只有一张规则纸条',
      era: '现代都市',
      hooks: ['悬念', '反转'],
      artStyle: '电影感',
      episodes: 16,
    },
  },
  {
    id: 'rebirth-revenge',
    name: L('重生复仇爽剧', 'Rebirth revenge'),
    blurb: L('被害身亡的豪门千金重生归来', 'A murdered heiress is reborn for revenge'),
    settings: {
      genres: ['都市现实', '家庭伦理'],
      audience: '女频',
      persona: '被未婚夫和闺蜜联手害死的豪门千金，重生回十八岁',
      era: '现代都市',
      hooks: ['复仇', '爽点密集', '反转'],
      artStyle: '真人写实',
      episodes: 30,
    },
  },
  {
    id: 'sect-pet',
    name: L('仙门团宠日常', 'Sect darling slice-of-life'),
    blurb: L('全宗门都宠着的小师妹', 'The little junior everyone in the sect adores'),
    settings: {
      genres: ['玄幻修仙', '喜剧'],
      audience: '女频',
      persona: '天赋异禀却迷糊的小师妹，和一群护短的师兄',
      era: '架空玄幻',
      hooks: ['甜宠', '搞笑', '治愈'],
      artStyle: '国漫',
      episodes: 20,
    },
  },
];

/** Translate a Chinese option key to English (preset values are Chinese) */
const toEn = (v: string) => [...GENRES, ...AUDIENCES, ...ERAS, ...HOOKS, ...ART_STYLES].find((x) => x.zh === v)?.en ?? v;

/** English versions of the preset personas (preset values are Chinese free text) */
const PERSONA_EN: Record<string, string> = {
  '被宗门逐出的废柴少年，意外获得上古传承': 'A “trash” disciple expelled from his sect who stumbles upon an ancient inheritance',
  '名校毕业却屡屡碰壁的实习生，和严厉的女上司': 'An elite-university graduate intern who keeps hitting walls, and a strict female boss',
  '提前重生回末世前三天、觉醒空间系统的普通职员':
    'An ordinary office worker reborn three days before the apocalypse who awakens a storage-space system',
  守着老手艺的年轻传承人: 'A young heir keeping an old craft alive',
  '替姐出嫁的小医女，冷面腹黑的王爷': 'A young healer who marries in her sister’s place, and a cold, scheming prince',
  '搬进诡异公寓的大学生，手里只有一张规则纸条': 'A college student who moves into an eerie apartment with nothing but a slip of rules',
  '被未婚夫和闺蜜联手害死的豪门千金，重生回十八岁': 'A wealthy heiress murdered by her fiancé and best friend, reborn at eighteen',
  '天赋异禀却迷糊的小师妹，和一群护短的师兄':
    'A gifted but scatterbrained junior sister, and a band of fiercely protective senior brothers',
};

/** Localize a preset's free-text persona for the UI language (option keys stay Chinese) */
export const localizeSettings = (s: ScriptSettings, lang: string): ScriptSettings =>
  lang.startsWith('zh') ? s : { ...s, persona: PERSONA_EN[s.persona] ?? s.persona };

/** Script settings → structured prompt sent to the Agent */
export function settingsPrompt(s: ScriptSettings, lang: string, presetName?: string): string {
  const zh = lang.startsWith('zh');
  const auto = zh ? '自动（由你选择最有爆款潜力的）' : 'auto (pick what has the best viral potential)';
  const list = (v: string[]) => (v.length ? (zh ? v.join(' + ') : v.map(toEn).join(' + ')) : auto);
  const one = (v: string | null) => (v ? (zh ? v : toEn(v)) : auto);
  if (zh)
    return [
      presetName ? `请按「${presetName}」爆款预设原创一部短剧剧本，设定如下：` : '请按以下设定原创一部短剧剧本：',
      `- 题材：${list(s.genres)}${s.genres.length > 1 ? '（多题材融合）' : ''}`,
      `- 目标受众：${one(s.audience)}`,
      `- 角色设定：${s.persona.trim() || auto}`,
      `- 时代背景：${one(s.era)}`,
      `- 核心看点：${list(s.hooks)}`,
      `- 画风：${one(s.artStyle)}`,
      `- 剧本结构：${s.episodes ? `${s.episodes} 集，每集 1–2 分钟` : auto}`,
      '',
      '请输出：1. 片名与一句话卖点；2. 主要人物小传；3. 分集大纲（每集一段，结尾留钩子）；4. 第 1 集完整剧本（场景、动作、台词）。',
      '先给我确认，确认后再按分镜落到画布。',
    ].join('\n');
  return [
    presetName
      ? `Write an original short drama based on the “${presetName}” preset:`
      : 'Write an original short drama with these settings:',
    `- Genre: ${list(s.genres)}${s.genres.length > 1 ? ' (blend)' : ''}`,
    `- Audience: ${one(s.audience)}`,
    `- Characters: ${(PERSONA_EN[s.persona] ?? s.persona).trim() || auto}`,
    `- Era / setting: ${one(s.era)}`,
    `- Core hooks: ${list(s.hooks)}`,
    `- Art style: ${one(s.artStyle)}`,
    `- Structure: ${s.episodes ? `${s.episodes} episodes, 1–2 minutes each` : auto}`,
    '',
    'Deliver: 1. title and logline; 2. main character bios; 3. episode outline (one paragraph each, ending on a hook); 4. the full script of episode 1 (scenes, action, lines).',
    'Check with me first; after I confirm, storyboard it onto the canvas.',
  ].join('\n');
}
