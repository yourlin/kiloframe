// 数据叙事画风的设计常量：颜色、数值色带、字体、版面。镜头代码从这里取值，不要自己写颜色。

/** 颜色：奶油纸 + 暖墨 + 红蓝两支铅笔。颜色只表示数值（见 RAMP），其余都是墨 */
export const P = {
  paper: "#F6F3EC",
  dotgrid: "#E4DDCF",
  ink: "#2B2723", // 坐标轴、序列线、标题、字幕
  inkSoft: "#6E665C", // 刻度数字、说明小字
  rule: "#DDD6C9", // 网格线
  zero: "#BDB4A5", // 零线
  blue: "#2F5D8A", // 蓝铅笔：回忆、人的批注
  red: "#A8283A", // 红铅笔：纪录、警告、空格子
  graphite: "#3A3733",
  wood: "#E3C79C",
  woodDark: "#C9A774",
  leadBlue: "#274E75",
  leadRed: "#8E2232",
  shadow: "rgb(70,50,30)",
  accent: "#D97757", // 唯一可以绕过色带的强调色（标记不是数据时用）
} as const;

/** 发散色带（ColorBrewer RdBu 一族），u = (v − center) / half；u > 1 继续到深红 */
export const RAMP: [number, string][] = [
  [-1, "#2166AC"], [-0.72, "#4393C3"], [-0.45, "#92C5DE"], [-0.2, "#D1E5F0"], [0, "#F2EEE8"],
  [0.2, "#FDDBC7"], [0.45, "#F4A582"], [0.72, "#D6604D"], [1, "#B2182B"], [1.4, "#7A0F1E"],
];
/** 顺序色带（没有自然中心的数据用）：u 0..1 从纸色到深红 */
export const SEQ_RAMP: [number, string][] = [
  [0, "#F2EEE8"], [0.25, "#FDDBC7"], [0.5, "#F4A582"], [0.75, "#D6604D"], [1, "#B2182B"],
];

const hex2 = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
const toRGB = (r: [number, string][]) => r.map(([u, h]) => [u, hex2(h)] as [number, [number, number, number]]);
const RAMPC = toRGB(RAMP);
const SEQC = toRGB(SEQ_RAMP);

const sample = (C: [number, [number, number, number]][], u: number): [number, number, number] => {
  if (u <= C[0][0]) return C[0][1];
  for (let i = 0; i < C.length - 1; i++) {
    const [a, ca] = C[i];
    const [b, cb] = C[i + 1];
    if (u <= b) {
      const f = (u - a) / (b - a);
      return ca.map((c, j) => c + (cb[j] - c) * f) as [number, number, number];
    }
  }
  return C[C.length - 1][1];
};
export const rampRGB = (u: number) => sample(RAMPC, u);
export const rgb = (c: [number, number, number], a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

export type RampOpts = { center?: number; half?: number; alpha?: number };
/** 数值 → 颜色。center = 有意义的参照期平均，half = 对称的半跨度（不要为了戏剧性缩小 half） */
export const valueColor = (v: number, { center = 0.22, half = 0.85, alpha = 1 }: RampOpts = {}) =>
  rgb(rampRGB((v - center) / half), alpha);
/** 顺序色带：v 在 [lo, hi] 里 */
export const seqColor = (v: number, lo: number, hi: number, alpha = 1) => rgb(sample(SEQC, (v - lo) / (hi - lo || 1)), alpha);

/** 字体：平台只有系统的思源黑体。数字用等宽数字（tabular-nums）代替原来的等宽字体 */
export const FONT = {
  title: '"Noto Sans CJK SC", sans-serif', // 图表标题、图注字幕
  hand: '"Noto Sans CJK SC", sans-serif', // 手写批注（逐字歪斜 + 颗粒）
  mono: '"Noto Sans CJK SC", sans-serif', // 刻度、数值、kicker（配 tabular-nums）
} as const;

/** 线宽与尺寸（世界单位 = 1080p、缩放 1 时的像素） */
export const SIZE = {
  dotR: 6,
  dotRing: 1.5,
  seriesLine: 2.8,
  axis: 1.5,
  grid: 1,
  zeroLine: 1.3,
  tick: 17, // 刻度字号
  hand: 30, // 手写批注字号
  title: 66,
  subtitle: 17,
  dotStep: 24, // 点阵间距
} as const;
