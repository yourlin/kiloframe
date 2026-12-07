// 字符网格：所有画面都是网格上的真字。View = 一张网格（左上角 ox, oy，格宽 cw，格高 2·cw），
// 镜头的推拉 = 换 cw（见 motion.ts 的 lerpLog）。场景画布用 'lighter' 叠加，R = 磷光、G = 第二色。
import { colsOf, getAtlas, getWide, GH, GW, isWide } from "./atlas";

export type View = { ox: number; oy: number; cw: number };
/** 0 = 磷光主色，1 = 第二色（全片最多一种，见说明书"色彩"） */
export type Chan = 0 | 1;
/** 一档字：字符 + 亮度属性（dim .42 / normal .7 / bold 1） */
export type Level = { ch: string; a: number; v: number };

/** 亮度属性 */
export const ATTR = { dim: 0.42, normal: 0.7, bold: 1 } as const;

export class Term {
  readonly g: CanvasRenderingContext2D;
  readonly W: number;
  readonly H: number;
  constructor(g: CanvasRenderingContext2D, W: number, H: number) {
    this.g = g;
    this.W = W;
    this.H = H;
  }
  /** 清成黑屏，之后的绘制都叠加 */
  begin() {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    g.fillStyle = "#000";
    g.fillRect(0, 0, this.W, this.H);
    g.globalCompositeOperation = "lighter";
  }
  /** 把一块区域涂黑（字幕条、反白挖字） */
  blackRect(x: number, y: number, w: number, h: number) {
    const g = this.g;
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    g.fillStyle = "#000";
    g.fillRect(x, y, w, h);
    g.globalCompositeOperation = "lighter";
  }
  /** 贴一个字：左上角 (x, y) 像素，格宽 cw；a = 亮度（>1 时再叠一次，最多 2） */
  glyph(ch: string, x: number, y: number, cw: number, a = 1, chan: Chan = 0) {
    if (ch === " " || a <= 0.004) return;
    if (x > this.W || y > this.H || x + cw * 2 < 0 || y + cw * 2 < 0) return;
    const g = this.g;
    if (isWide(ch)) {
      const w = getWide(ch);
      const src = chan ? w.green : w.red;
      g.globalAlpha = Math.min(1, a);
      g.drawImage(src, x, y, cw * 2, cw * 2);
      if (a > 1) {
        g.globalAlpha = Math.min(1, a - 1);
        g.drawImage(src, x, y, cw * 2, cw * 2);
      }
      return;
    }
    const A = getAtlas();
    const p = A.pos[ch] ?? A.pos[ch.toUpperCase()];
    if (!p) return;
    const src = chan ? A.green : A.red;
    g.globalAlpha = Math.min(1, a);
    g.drawImage(src, p[0], p[1], GW, GH, x, y, cw, cw * 2);
    if (a > 1) {
      g.globalAlpha = Math.min(1, a - 1);
      g.drawImage(src, p[0], p[1], GW, GH, x, y, cw, cw * 2);
    }
  }
  /** 一行字，从第 col 列、第 row 行开始（中文、全角标点占 2 列）。返回写完后的列号 */
  text(str: string, col: number, row: number, view: View, a = 1, chan: Chan = 0) {
    const { ox, oy, cw } = view;
    let c = col;
    for (const ch of str) {
      this.glyph(ch, ox + c * cw, oy + row * cw * 2, cw, a, chan);
      c += isWide(ch) ? 2 : 1;
    }
    return c;
  }
  /** 反白：实心块 + 挖掉字形 */
  inverse(str: string, col: number, row: number, view: View, a = 1, chan: Chan = 0) {
    const { ox, oy, cw } = view;
    const x = ox + col * cw;
    const y = oy + row * cw * 2;
    const g = this.g;
    g.globalAlpha = Math.min(1, a);
    g.fillStyle = chan ? "#00ff00" : "#ff0000";
    g.fillRect(x, y + cw * 0.1, colsOf(str) * cw, cw * 1.8);
    const A = getAtlas();
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 1;
    let c = 0;
    for (const ch of str) {
      if (isWide(ch)) {
        g.drawImage(getWide(ch).black, x + c * cw, y, cw * 2, cw * 2);
        c += 2;
        continue;
      }
      const p = A.pos[ch];
      if (p && ch !== " ") g.drawImage(A.black, p[0], p[1], GW, GH, x + c * cw, y, cw, cw * 2);
      c += 1;
    }
    g.globalCompositeOperation = "lighter";
  }
  /** 块状光标（占格子 88% 宽、78% 高） */
  cursor(col: number, row: number, view: View, a = 1, chan: Chan = 0) {
    if (a <= 0.004) return;
    const { ox, oy, cw } = view;
    const g = this.g;
    g.globalAlpha = Math.min(1, a);
    g.fillStyle = chan ? "#00ff00" : "#ff0000";
    g.fillRect(ox + col * cw + cw * 0.06, oy + row * cw * 2 + cw * 0.22, cw * 0.88, cw * 1.56);
  }
  /** 在一个有 cols 列的网格里，把 str 横向居中时的起始列 */
  centerCol(str: string, cols: number) {
    return Math.floor((cols - colsOf(str)) / 2);
  }
}

/** 横向放下 cols 列、左右各留 margin（占宽度比例）时的网格；oy 默认顶边 margin·W·0.5 */
export const gridView = (cols: number, W: number, H: number, margin = 0.0625, oy?: number): View => {
  const cw = Math.floor((W * (1 - 2 * margin)) / cols);
  return { cw, ox: Math.round((W - cols * cw) / 2), oy: oy ?? Math.round(H * 0.06) };
};
/** 字号 cw 的一行字 str 在画面里水平居中、顶边在 y 的网格 */
export const centeredView = (str: string, cw: number, W: number, y: number): View => ({
  cw,
  ox: (W - colsOf(str) * cw) / 2,
  oy: y,
});

// ---------------- 密度表 ----------------
/** 一组字符按实测墨量排序 × 亮度属性 → 级别表；亮度差 < .018 的去掉（保留更粗的字）。第 0 级是空格 */
export const makeRamp = (chars: string, attrs: number[] = [ATTR.dim, ATTR.normal, ATTR.bold]): Level[] => {
  const A = getAtlas();
  const set = [...new Set(chars.split(""))].filter((c) => c !== " " && A.cov[c] !== undefined);
  const mx = Math.max(...set.map((c) => A.cov[c]));
  const lv: Level[] = [];
  for (const c of set) for (const a of attrs) lv.push({ ch: c, a, v: (A.cov[c] / mx) * a });
  lv.sort((p, q) => p.v - q.v);
  const out: Level[] = [{ ch: " ", a: 0, v: 0 }];
  for (const l of lv) {
    const last = out[out.length - 1];
    if (l.v - last.v > 0.018) out.push(l);
    else if (l.a > last.a) out[out.length - 1] = l;
  }
  return out;
};
/** 常用密度表：标准（.:-=+*#%@）、数字、块 */
export const RAMPS = {
  std: " .:-=+*#%@",
  digits: "1704235986",
  blocks: ".:░▒▓█",
} as const;

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5);
/** 带种子的格子哈希（0~1） */
export const cellHash = (i: number, j: number) => {
  const h = Math.sin(i * 12.9898 + j * 78.233) * 43758.5453;
  return h - Math.floor(h);
};
/** 亮度 L(0~1) → 一档字（4×4 有序抖动 + 哈希抖动，dither 默认 .7） */
export const pick = (ramp: Level[], L: number, i: number, j: number, dither = 0.7): Level => {
  const n = ramp.length - 1;
  const x = L * n + (BAYER[(j & 3) * 4 + (i & 3)] * 0.5 + (cellHash(i, j) - 0.5) * 0.5) * dither * 1.6;
  return ramp[Math.max(0, Math.min(n, Math.round(x)))];
};
