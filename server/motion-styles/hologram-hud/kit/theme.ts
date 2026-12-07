// 配色和字体。一冷一暖：hue 负责线条、界面、填充；accent 只给锁定的数值。
export const FONT = {
  /** 产品名、大数字（300）、标签（500/600）、字幕（500） */
  ui: '"Noto Sans CJK SC", "Noto Sans SC", sans-serif',
  /** 坐标、计数、状态等微数据 */
  mono: '"Noto Sans Mono CJK SC", "Noto Sans Mono", "DejaVu Sans Mono", monospace',
};

export type Theme = {
  hue: number;
  accentHue: number;
  /** 尺寸单位：min(宽, 高) / 1080。所有界面像素尺寸都乘它，横竖屏通用 */
  u: number;
  W: number;
  H: number;
  /** 主色线条 hsla(hue,100%,72%,a) */
  line: (a: number) => string;
  /** 热色白 hsla(hue,60%,93%,a)：扫描前沿、闪白、正文 */
  hi: (a: number) => string;
  /** 暗主色 hsla(hue,70%,52%,a)：刻度、点阵、次要文字 */
  dim: (a: number) => string;
  /** 强调色 hsla(accent,100%,64%,a)：只给锁定的数值 */
  acc: (a: number) => string;
  /** 舞台底色 */
  bg0: string;
  /** 主体后方的微光 */
  bg1: string;
  /** 文字底板 rgba(1,8,12,a) */
  plateFill: (a: number) => string;
};

/** theme(hue, accent, W, H)：默认青 188 / 琥珀 38（示范片）；换题材时按物体选，例如 170/40 薄荷/橙、204/18 蓝/橙、265/80 紫/青柠 */
export function theme(hue = 188, accent = 38, W = 1920, H = 1080): Theme {
  return {
    hue,
    accentHue: accent,
    u: Math.min(W, H) / 1080,
    W,
    H,
    line: (a) => `hsla(${hue},100%,72%,${a})`,
    hi: (a) => `hsla(${hue},60%,93%,${a})`,
    dim: (a) => `hsla(${hue},70%,52%,${a})`,
    acc: (a) => `hsla(${accent},100%,64%,${a})`,
    bg0: `hsl(${hue + 12},70%,2.4%)`,
    bg1: `hsl(${hue + 6},65%,7%)`,
    plateFill: (a) => `rgba(1,8,12,${a})`,
  };
}
