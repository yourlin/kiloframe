// 字形图集：把点阵字画成一张白色图集（带一点电子束扩散），再染成"琥珀通道"(红) / "第二色通道"(绿) / 黑三份。
// 场景画布约定：R = 磷光强度，G = 第二色强度，用 'lighter' 叠加；CrtScreen 的着色器负责上色。
// 图集在第一次用到时建一次（同一个页面里所有镜头共用），全部确定性。
import { BLOCKS, CHARSET, GLYPH_ROWS } from "./font";

/** 图集里一格的像素：宽 64、高 128（格子比例 1:2） */
export const GW = 64;
export const GH = 128;
const PAD = 4;
const COLS = 16;
/** 点阵的横向点距、纵向行距（像素，图集坐标）：大写字从格顶 1% 占到基线 80%（照旧版 VT323 的字高），下伸部两行压到格底 */
const UX = GW / 7;
const BASE = GH * 0.8;
const UY = (BASE * 0.99) / 7;
const TOP = BASE - 7 * UY;
const DY = (GH - BASE) / 2;
const rowY = (j: number) => (j < 7 ? TOP + UY * j : BASE + DY * (j - 7));
const rowH = (j: number) => (j < 7 ? UY : DY);

export type Atlas = {
  red: HTMLCanvasElement;
  green: HTMLCanvasElement;
  black: HTMLCanvasElement;
  pos: Record<string, [number, number]>;
  /** 每个字的墨量（0~1，按格子面积） */
  cov: Record<string, number>;
  /** 不加扩散的细字形位图（GW×GH，0/255），推进到字形内部时按它取样 */
  thin: Record<string, Uint8Array>;
};

const dots = (ch: string): [number, number][] => {
  const rows = GLYPH_ROWS[ch] ?? [];
  const out: [number, number][] = [];
  rows.forEach((r, j) => {
    for (let i = 0; i < r.length; i++) if (r[i] === "1") out.push([i, j]);
  });
  return out;
};
const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

/** 在 (x, y) 处画一个字（白色）。spread = 电子束扩散的描边宽度 */
const paintGlyph = (g: CanvasRenderingContext2D, ch: string, x: number, y: number, spread: number) => {
  g.beginPath();
  if (ch in BLOCKS) {
    const lv = BLOCKS[ch];
    if (lv >= 1) g.rect(x + 1, y + 1, GW - 2, GH - 2);
    else {
      const sw = GW / 4;
      const sh = GH / 8;
      for (let j = 0; j < 8; j++)
        for (let i = 0; i < 4; i++)
          if ((BAYER4[(j % 4) * 4 + i] + 0.5) / 16 < lv) g.rect(x + i * sw + 1.5, y + j * sh + 1.5, sw - 3, sh - 3);
    }
  } else {
    for (const [i, j] of dots(ch)) g.rect(x + UX * (1 + i), y + rowY(j), UX, rowH(j));
  }
  g.fill();
  if (spread > 0) g.stroke();
};

let ATLAS: Atlas | null = null;

export const getAtlas = (): Atlas => {
  if (ATLAS) return ATLAS;
  const rows = Math.ceil(CHARSET.length / COLS);
  const aw = COLS * (GW + PAD * 2);
  const ah = rows * (GH + PAD * 2);
  const white = document.createElement("canvas");
  white.width = aw;
  white.height = ah;
  const g = white.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  g.fillStyle = "#fff";
  g.strokeStyle = "#fff";
  g.lineJoin = "round";
  g.lineWidth = 2.2;
  const pos: Record<string, [number, number]> = {};
  CHARSET.forEach((ch, k) => {
    const x = (k % COLS) * (GW + PAD * 2) + PAD;
    const y = Math.floor(k / COLS) * (GH + PAD * 2) + PAD;
    pos[ch] = [x, y];
    paintGlyph(g, ch, x, y, 2.2);
  });
  const d = g.getImageData(0, 0, aw, ah).data;
  const cov: Record<string, number> = {};
  for (const ch of CHARSET) {
    const [x, y] = pos[ch];
    let s = 0;
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) s += d[((y + j) * aw + x + i) * 4 + 3];
    cov[ch] = s / 255 / (GW * GH);
  }
  const thin: Record<string, Uint8Array> = {};
  const c2 = document.createElement("canvas");
  c2.width = GW;
  c2.height = GH;
  const x2 = c2.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  x2.fillStyle = "#fff";
  for (const ch of CHARSET) {
    x2.clearRect(0, 0, GW, GH);
    paintGlyph(x2, ch, 0, 0, 0);
    const dd = x2.getImageData(0, 0, GW, GH).data;
    const b = new Uint8Array(GW * GH);
    for (let k = 0; k < GW * GH; k++) b[k] = dd[k * 4 + 3];
    thin[ch] = b;
  }
  const tint = (col: string) => {
    const c = document.createElement("canvas");
    c.width = aw;
    c.height = ah;
    const x = c.getContext("2d") as CanvasRenderingContext2D;
    x.drawImage(white, 0, 0);
    x.globalCompositeOperation = "source-in";
    x.fillStyle = col;
    x.fillRect(0, 0, aw, ah);
    return c;
  };
  ATLAS = { red: tint("#ff0000"), green: tint("#00ff00"), black: tint("#000000"), pos, cov, thin };
  return ATLAS;
};

// ---------------- 全角字（中文、全角标点）----------------
// 点阵字库里没有中文：第一次用到时用系统的 Noto Sans CJK SC 在 16×16 的小格上画出来、二值化，
// 再按点放大成 2 格宽的点阵字（像老终端的 16×16 汉字库），和半角字一样有电子束扩散。
export const isWide = (ch: string) => {
  const c = ch.codePointAt(0) ?? 0;
  return (c >= 0x2e80 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7af) || (c >= 0xf900 && c <= 0xfaff) || (c >= 0xff00 && c <= 0xff60) || (c >= 0xffe0 && c <= 0xffe6);
};
/** 一个字占几列（全角 2，半角 1） */
export const colsOf = (str: string) => {
  let n = 0;
  for (const ch of str) n += isWide(ch) ? 2 : 1;
  return n;
};
export type WideGlyph = { red: HTMLCanvasElement; green: HTMLCanvasElement; black: HTMLCanvasElement; cov: number };
const WIDE = new Map<string, WideGlyph>();
const WN = 16;
export const getWide = (ch: string): WideGlyph => {
  const hit = WIDE.get(ch);
  if (hit) return hit;
  const s = document.createElement("canvas");
  s.width = WN;
  s.height = WN;
  const sg = s.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
  sg.fillStyle = "#fff";
  sg.font = '500 15px "Noto Sans CJK SC"';
  sg.textAlign = "center";
  sg.textBaseline = "middle";
  sg.fillText(ch, WN / 2, WN / 2 + 1);
  const d = sg.getImageData(0, 0, WN, WN).data;
  const S = GH / WN;
  const make = (col: string) => {
    const c = document.createElement("canvas");
    c.width = GW * 2;
    c.height = GH;
    const g = c.getContext("2d") as CanvasRenderingContext2D;
    g.fillStyle = col;
    g.strokeStyle = col;
    g.lineJoin = "round";
    g.lineWidth = 2.6;
    g.beginPath();
    for (let j = 0; j < WN; j++) for (let i = 0; i < WN; i++) if (d[(j * WN + i) * 4 + 3] > 110) g.rect(i * S, j * S, S, S);
    g.fill();
    g.stroke();
    return c;
  };
  let on = 0;
  for (let k = 0; k < WN * WN; k++) if (d[k * 4 + 3] > 110) on++;
  const w = { red: make("#ff0000"), green: make("#00ff00"), black: make("#000000"), cov: on / (WN * WN) };
  WIDE.set(ch, w);
  return w;
};
