// 1920s 默片画风的设计常量：颜色、灰值、字体、片窗几何、各段的印片预设。
// 镜头代码不要自己写这些颜色和坐标常量，从这里取。
import { useVideoConfig } from "remotion";

/** 颜色 */
export const SF = {
  card: "#0e0d0b", // 字幕卡黑
  cardFg: "#ece5d5", // 字幕卡字和边框（暖白）
  ink: "#15120f", // 墨线
  house: "#050404", // 影院暗处
  irisBlack: "8,7,6", // 光圈外（rgb 分量，做渐变用）
} as const;

/** 五级淡彩灰值（暗 → 亮）。场景只用灰值作画，印片组件负责色调 */
export const V = [0.1, 0.24, 0.43, 0.65, 0.9] as const;

/** 常用材质的印片密度（0 黑 … 1 白） */
export const TONE = {
  ink: 0.07,
  darkCloth: 0.2, // 深色衣料 0.15～0.3
  midWood: 0.52, // 木头 0.45～0.6
  skin: 0.82, // 默片妆的苍白皮肤
  linen: 0.92, // 白衬衫、围裙 0.9～0.95
  sky: 0.93,
} as const;

/** 灰值 → CSS 颜色 */
export const grey = (v: number, a = 1): string => {
  const c = Math.round(Math.max(0, Math.min(1, v)) * 255);
  return a >= 1 ? `rgb(${c},${c},${c})` : `rgba(${c},${c},${c},${a})`;
};

/** 画内光的方向（从左上来，单位向量，屏幕坐标 y 向下） */
export const LIGHT: [number, number] = [-0.62, -0.78];

/** 字体：平台只有 Noto Sans CJK SC。title 用 900 粗黑、字距收紧；body 用 400 正体（要斜体时浏览器合成） */
export const FONT = {
  title: '"Noto Sans CJK SC Black", "Noto Sans CJK SC", sans-serif',
  body: '"Noto Sans CJK SC", sans-serif',
} as const;

/** 片子内部坐标：所有场景都画在 1440×1080（4:3）的胶片坐标里，SilentFilm 负责缩放进片窗 */
export const FILM = { W: 1440, H: 1080 } as const;

export type Gate = {
  /** 片窗在输出画面里的位置和大小（像素） */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 胶片坐标 → 输出像素 */
  scale: number;
  portrait: boolean;
  W: number;
  H: number;
  /** 常驻字幕条的中心 y 和最大宽度（输出像素） */
  captionY: number;
  captionW: number;
};

/** 按输出尺寸算片窗。横屏：高度占满、居中（1920×1080 时 x=240, w=1440）；竖屏：宽 92%，中心在 42% 高处 */
export const gateFor = (W: number, H: number): Gate => {
  const portrait = W / H < 4 / 3;
  if (!portrait) {
    const h = H;
    const w = (h * 4) / 3;
    const scale = h / FILM.H;
    return { x: (W - w) / 2, y: 0, w, h, scale, portrait, W, H, captionY: H - 112 * scale, captionW: w * 0.72 };
  }
  const w = W * 0.92;
  const h = (w * 3) / 4;
  const scale = w / FILM.W;
  const y = H * 0.42 - h / 2;
  return { x: (W - w) / 2, y, w, h, scale, portrait, W, H, captionY: y + h + H * 0.09, captionW: W * 0.88 };
};

export const useGate = (): Gate => {
  const { width, height } = useVideoConfig();
  return gateFor(width, height);
};

/** 印片参数（FilmPrint / SilentFilm 的 look） */
export type Look = {
  /** 总损伤量 0～1：闪烁、晃动、划痕、灰尘、烧灼、颗粒都按它缩放 */
  strength: number;
  /** 0 = 中性银色，1 = 全棕褐 */
  sepia: number;
  /** 放映速度感：1 正常，>1 闪烁更快更强（手摇） */
  crank?: number;
  /** 动作采样帧率（16 正常，18 以上用于追逐） */
  sample?: number;
  /** 动作速度倍数（追逐 1.3） */
  speed?: number;
  grain?: number;
  flicker?: number;
  weave?: number;
  scratches?: number;
  burn?: number;
  vignette?: number;
  halation?: number;
  dust?: number;
  hair?: number;
  blotch?: number;
  /** 印片黑、白端点（默认 0.055 / 0.93）和 S 曲线（默认 1.25） */
  black?: number;
  white?: number;
  contrast?: number;
  /** 曝光倍数（开场灯亮前用小于 1） */
  exposure?: number;
  /** 跳片：竖向位移（像素） */
  jump?: number;
  /** 整段染色（代替棕褐）：琥珀、夜蓝、玫瑰… amount 0～1 */
  tint?: { color: string; amount: number };
  /** 淡彩色阶数（默认 5 级柔和分离；字卡用 0 关掉） */
  levels?: number;
  /** 随机种子（不同镜头用不同种子，划痕位置就不同） */
  seed?: number;
};

/** 旧版示范片各段的印片预设，按情绪选用 */
export const LOOKS = {
  /** 开场：灯还没亮稳 */
  pre: { strength: 0.7, sepia: 0.12, sample: 16 },
  /** 片名卡 */
  title: { strength: 0.55, sepia: 0.14, sample: 16, halation: 1.4, levels: 0 },
  /** 平常叙事 */
  narrate: { strength: 0.5, sepia: 0.14, sample: 16 },
  /** 叙述字卡 */
  card: { strength: 0.55, sepia: 0.14, sample: 16, halation: 1.4, levels: 0 },
  /** 追逐、慌乱：损伤多、偏冷、手摇加快 */
  chase: { strength: 0.85, sepia: 0.1, sample: 18, speed: 1.3, crank: 1.35 },
  /** 喘口气、静场 */
  calm: { strength: 0.45, sepia: 0.18, sample: 16 },
  /** 温柔：干净、暖 */
  tender: { strength: 0.32, sepia: 0.34, sample: 16 },
  /** 结尾光圈 */
  iris: { strength: 0.3, sepia: 0.36, sample: 16 },
  /** 片尾字卡 */
  end: { strength: 0.45, sepia: 0.3, sample: 16, halation: 1.4, levels: 0 },
} satisfies Record<string, Look>;

/** 整段染色的常用颜色 */
export const TINTS = {
  amber: "#e0a050", // 日间室内
  night: "#5a7fb8", // 夜晚
  rose: "#d88a92", // 浪漫
  green: "#8fae7a", // 户外、阴森
} as const;
