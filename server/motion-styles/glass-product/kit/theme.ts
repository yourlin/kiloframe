// 玻璃质感产品：颜色、字体、节奏。世界是中性的（黑、灰、灯条的白、金属本色），只有"光"用一个强调色族。
export const GP = {
  /** 无限黑影棚 */
  black: "#000000",
  /** 背景径向渐变（影棚 sweep）：中心 → 中段 → 外圈 */
  sweep: ["#34383d", "#16181b", "#000000"] as const,
  /** 默认强调色族：冰蓝 → 淡紫（只给发光、焦散环、字幕顶线） */
  accentA: "#62DCFF",
  accentB: "#A98BFF",
  /** 字的颜色 */
  title: "#ECF2F8",
  text: "#F5F8FC",
  kicker: "#CFD8E0",
  credit: "#8F9AA6",
  /** 磨砂玻璃里只负责照亮的发光体：冷白、偏暗 */
  coolWhite: "#DFF3FF",
  /** 材质本色 */
  titanium: "#D4D7DB",
  chrome: "#E8EAEC",
  champagne: "#C8C2B8",
  steel: "#B9BEC4",
  graphite: "#15181C",
  gold: "#C9A25A",
  guide: "#15181B",
  frostTint: "#EEF2F5",
  glassAtten: "#F3F8FB",
} as const;

/** 换一个强调色族（从产品做的事里挑，不从品牌挑）。两个相邻色相，按能量或"年龄"漂移 */
export const ACCENTS = {
  ice: [GP.accentA, GP.accentB],
  amber: ["#FFB25C", "#FF7FA0"],
  mint: ["#5CF2B0", "#55D6FF"],
} as const;
export type AccentName = keyof typeof ACCENTS;

/** 字体：系统里的 Noto Sans CJK SC。标题用极细（100～200）、超宽字距 */
export const FONT = {
  family: '"Noto Sans CJK SC", "Noto Sans SC", sans-serif',
} as const;

/** 节奏：120 BPM，1 拍 0.5 s，1 小节 2 s。切点、光扫、脉冲、合拢都落在拍点上 */
export const BEAT_GRID = { bpm: 120, beat: 0.5, bar: 2 } as const;
