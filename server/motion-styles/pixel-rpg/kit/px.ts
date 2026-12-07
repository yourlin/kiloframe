// px.ts — 索引色像素引擎：帧缓冲存调色板索引（横屏 320×180，竖屏 180×320），
// 色深 / 褪色 / 塌缩 / 回涨都是换查找表（像 SNES 的 CGRAM），不混色、不用透明度。
export const T = 255; // 透明索引

// —— 主调色板：ENDESGA-32（0–31）+ 保护色（32+，褪色和塌缩表都不动它们）——
const HEX = [
  "#be4a2f", "#d77643", "#ead4aa", "#e4a672", "#b86f50", "#733e39", "#3e2731", "#a22633",
  "#e43b44", "#f77622", "#feae34", "#fee761", "#63c74d", "#3e8948", "#265c42", "#193c3e",
  "#124e89", "#0099db", "#2ce8f5", "#ffffff", "#c0cbdc", "#8b9bb4", "#5a6988", "#3a4466",
  "#262b44", "#181425", "#ff0044", "#68386c", "#b55088", "#f6757a", "#e8b796", "#c28569",
  // 32 保护红 33 保护红暗 34 保护红亮   35 保护青 36 保护蓝 37 保护白 38 保护深蓝   39 保护金 40 保护金暗
  "#e43b44", "#a22633", "#f6757a", "#2ce8f5", "#0099db", "#ffffff", "#124e89", "#feae34", "#b86f50",
];
export const C = {
  rust: 0, clay: 1, sand: 2, tan: 3, brown: 4, dbrown: 5, umber: 6, crimson: 7, red: 8, orange: 9, amber: 10, yellow: 11,
  lime: 12, green: 13, dgreen: 14, teal: 15, navy: 16, blue: 17, cyan: 18, white: 19, silver: 20, steel: 21, slate: 22,
  dslate: 23, night: 24, ink: 25, hot: 26, plum: 27, rose: 28, pink: 29, skin: 30, skinS: 31,
  scarf: 32, scarfD: 33, scarfL: 34, xc: 35, xb: 36, xw: 37, xd: 38, gold: 39, goldD: 40,
} as const;
export type Idx = number;
export const NPAL = HEX.length;
export const PROTECT = new Set<number>([32, 33, 34, 35, 36, 37, 38, 39, 40]);
export type RGB3 = [number, number, number];
const rgb = (h: string): RGB3 => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const RGB: RGB3[] = HEX.map(rgb);
export const HEXES = HEX;
const lum = ([r, g, b]: RGB3) => 0.299 * r + 0.587 * g + 0.114 * b;
const pack = ([r, g, b]: RGB3) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;

/** 查找表：Uint32Array(256)，索引 → ABGR（直接写进 ImageData） */
export type Lut = Uint32Array;
function lutFrom(fn: (i: number) => RGB3): Lut {
  const L = new Uint32Array(256);
  for (let i = 0; i < NPAL; i++) L[i] = pack(fn(i));
  return L;
}
function nearest(c: RGB3, set: RGB3[]): RGB3 {
  let best = set[0], bd = 1e9;
  for (const s of set) {
    const d = (c[0] - s[0]) ** 2 * 0.3 + (c[1] - s[1]) ** 2 * 0.59 + (c[2] - s[2]) ** 2 * 0.11;
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
// 按亮度映射到一条色带（带 gamma，不按名次：按名次会把半个画面压成黑）
function lumaMap(ramp: string[], keep: boolean, gamma = 0.8): Lut {
  return lutFrom((i) => {
    if (keep && PROTECT.has(i)) return RGB[i];
    const k = Math.min(ramp.length - 1, Math.floor(Math.pow(lum(RGB[i]) / 255, gamma) * (ramp.length + 0.2)));
    return rgb(ramp[k]);
  });
}

// 按亮度名次映射（只用于塌缩的 4 阶、2 阶：这两级本来就是"压扁"）
function rankMap(ramp: string[], keep: boolean): Lut {
  const Ls = RGB.map(lum), sorted = [...Ls].sort((a, b) => a - b);
  return lutFrom((i) => {
    if (keep && PROTECT.has(i)) return RGB[i];
    const q = sorted.indexOf(Ls[i]) / (sorted.length - 1);
    return rgb(ramp[Math.min(ramp.length - 1, Math.floor(q * ramp.length))]);
  });
}

export const LUT: Record<string, Lut> = {};
/** 16-bit：原色 */
LUT.full = lutFrom((i) => RGB[i]);
/** 现在 / 失去之后：7 阶蓝灰（lum^0.8），保护色保留 */
export const FADED_RAMP = ["#0e0d17", "#1d2031", "#2d3349", "#434c66", "#646e8a", "#8f99b0", "#c3c9d6"];
LUT.faded = lumaMap(FADED_RAMP, true, 0.8);
/** 4 色（老掌机橄榄绿）：固定亮度阈值 <60 / <115 / <175 */
export const GB4 = ["#1f2a1c", "#4b5e3a", "#93a263", "#d6dba6"];
LUT.gb4 = lutFrom((i) => { const l = lum(RGB[i]); return rgb(GB4[l < 60 ? 0 : l < 115 ? 1 : l < 175 ? 2 : 3]); });
/** 画 4 色场景时用这四个索引（ink / slate / steel / white），每个像素都落在想要的那一级 */
export const GBI = [C.ink, C.slate, C.steel, C.white] as const;
/** 8-bit：15 色（含深绿和深棕，否则夜里的草会变蓝） */
export const NES = ["#000000", "#fcfcfc", "#a4a4b8", "#58587c", "#1c2c8c", "#3c7cfc", "#94e0fc", "#b8141c", "#fc7454", "#fcb81c", "#8c4c1c", "#2c9c2c", "#fcd8a8", "#0c4c18", "#4c2410"];
const NESr = NES.map(rgb);
LUT.nes = lutFrom((i) => nearest(RGB[i], NESr));
LUT.nesKeep = lutFrom((i) => (PROTECT.has(i) ? RGB[i] : nearest(RGB[i], NESr)));
// 塌缩的中间级：子集里一定留暖色（橙、粉、梅紫），否则第一步就把夕阳压成一片红
const SUB16 = [25, 24, 23, 22, 21, 19, 16, 17, 7, 8, 9, 10, 11, 27, 28, 5].map((i) => RGB[i]);
const SUB8 = [25, 23, 21, 19, 7, 9, 11, 27].map((i) => RGB[i]);
LUT.c16 = lutFrom((i) => (PROTECT.has(i) ? RGB[i] : nearest(RGB[i], SUB16)));
LUT.c8 = lutFrom((i) => (PROTECT.has(i) ? RGB[i] : nearest(RGB[i], SUB8)));
LUT.c4 = rankMap(["#16152a", "#3a3f60", "#7c86a8", "#c9cfe4"], true);
LUT.c2 = rankMap(["#1b1d2c", "#565f77"], true);
/** 调色板塌缩的标准顺序：16-bit → 16 色 → 8 色 → 4 灰蓝 → 2 阶 → 褪色 */
export const COLLAPSE = ["full", "c16", "c8", "c4", "c2", "faded"] as const;

function stepLut(L: Lut, f: number, to: RGB3): Lut {
  const q = Math.round(Math.max(0, Math.min(1, f)) * 4) / 4, O = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const v = L[i]; if (!v) continue;
    const r = v & 255, g = (v >> 8) & 255, b = (v >> 16) & 255;
    O[i] = pack([(r + (to[0] - r) * q) | 0, (g + (to[1] - g) * q) | 0, (b + (to[2] - b) * q) | 0]);
  }
  return O;
}
/** 调色板步进压暗：f 0..1，量化成 4 级（不是 alpha 淡出） */
export const darken = (L: Lut, f: number) => stepLut(L, f, [0, 0, 0]);
/** 调色板步进提白：f 0..1，4 级 */
export const whiten = (L: Lut, f: number) => stepLut(L, f, [255, 255, 255]);

// —— 4×4 / 8×8 Bayer ——
const B4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
export const bayer = (x: number, y: number) => (B4[(y & 3) * 4 + (x & 3)] + 0.5) / 16;
const B8 = (() => {
  const m = new Float32Array(64);
  const base = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
  for (let i = 0; i < 64; i++) m[i] = (base[i] + 0.5) / 64;
  return m;
})();
export const bayer8 = (x: number, y: number) => B8[(y & 7) * 8 + (x & 7)];

/** 带种子的确定性散列，0..1（画星星、砖块、余烬用；随机数一律用它） */
export function hash(x: number, y = 0, z = 0) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x: number) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; }
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** smoothstep：a..b 之间 0→1 */
export const ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
/** easeOutQuad（窗口滑入用） */
export const eo = (t: number) => 1 - (1 - t) * (1 - t);
/** easeInOutQuad（镜头摇移用） */
export const eio = (t: number) => (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));
/** 负数安全取模：((n % m) + m) % m */
export const mod = (n: number, m: number) => ((n % m) + m) % m;
/** 第几帧动画：t 秒、fps 张/秒、n 张一循环（精灵 8 fps 走路、12 fps 火焰） */
export const cyc = (t: number, fps: number, n: number) => mod(Math.floor(t * fps), n);

/** 精灵：{w,h,d}，d 是索引（T = 透明）。骨架精灵还带原点 ox/oy（脚底中心） */
export type Spr = { w: number; h: number; d: Uint8Array; ox?: number; oy?: number };

// —— 帧缓冲 ——
export class FB {
  w: number; h: number; d: Uint8Array; clip: [number, number, number, number];
  constructor(w = 320, h = 180) { this.w = w; this.h = h; this.d = new Uint8Array(w * h); this.clip = [0, 0, w, h]; }
  clear(c: Idx = 0) { this.d.fill(c); }
  px(x: number, y: number, c: Idx) {
    x |= 0; y |= 0; const [cx, cy, cw, ch] = this.clip;
    if (x < cx || y < cy || x >= cw || y >= ch || c === T) return;
    this.d[y * this.w + x] = c;
  }
  get(x: number, y: number): Idx { x |= 0; y |= 0; if (x < 0 || y < 0 || x >= this.w || y >= this.h) return T; return this.d[y * this.w + x]; }
  rect(x: number, y: number, w: number, h: number, c: Idx) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
  }
  hline(x0: number, x1: number, y: number, c: Idx) { for (let x = Math.round(x0); x <= Math.round(x1); x++) this.px(x, y, c); }
  vline(x: number, y0: number, y1: number, c: Idx) { for (let y = Math.round(y0); y <= Math.round(y1); y++) this.px(x, y, c); }
  line(x0: number, y0: number, x1: number, y1: number, c: Idx) {
    x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let e = dx + dy;
    for (let guard = 0; guard < 4000; guard++) {
      this.px(x0, y0, c); if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * e; if (e2 >= dy) { e += dy; x0 += sx; } if (e2 <= dx) { e += dx; y0 += sy; }
    }
  }
  disc(cx: number, cy: number, r: number, c: Idx) {
    for (let y = Math.floor(-r); y <= r; y++) for (let x = Math.floor(-r); x <= r; x++) if (x * x + y * y <= r * r + r * 0.8) this.px(cx + x, cy + y, c);
  }
  /** 抖动填充：f(x,y) 0..1，按 Bayer 在 a / b 两色间取 */
  dither(x0: number, y0: number, w: number, h: number, f: (x: number, y: number) => number, a: Idx, b: Idx) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const X = x0 + x, Y = y0 + y; this.px(X, Y, bayer(X, Y) < f(X, Y) ? b : a); }
  }
  /** 竖向多色抖动渐变（cols 从上到下） */
  gradV(x0: number, y0: number, w: number, h: number, cols: Idx[]) {
    const n = cols.length - 1;
    for (let y = 0; y < h; y++) {
      const v = (y / Math.max(1, h - 1)) * n, b = Math.min(n - 1, Math.floor(v)), f = v - b;
      for (let x = 0; x < w; x++) this.px(x0 + x, y0 + y, cols[bayer(x0 + x, y0 + y) < f ? b + 1 : b]);
    }
  }
  /** 贴精灵；flip 水平翻转；map 索引重映射（换色、去高光） */
  blit(src: Spr, dx: number, dy: number, flip = false, map: Record<number, number> | null = null) {
    dx = Math.round(dx); dy = Math.round(dy);
    for (let y = 0; y < src.h; y++) for (let x = 0; x < src.w; x++) {
      let c = src.d[y * src.w + (flip ? src.w - 1 - x : x)]; if (c === T) continue;
      if (map) { const m = map[c]; if (m !== undefined) c = m; if (c === T) continue; }
      this.px(dx + x, dy + y, c);
    }
  }
  /** 从另一块缓冲拷一块（T 不拷）：窗口先画进临时缓冲再整体滑入 */
  copy(src: FB, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number) {
    for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) { const c = src.get(sx + x, sy + y); if (c !== T) this.px(dx + x, dy + y, c); }
  }
}
/** 字符画精灵：rows 每行一个字符串，'.' 和空格透明，map 字符 → 索引 */
export function sprFromRows(rows: string[], map: Record<string, number>): Spr {
  const h = rows.length, w = Math.max(...rows.map((r) => r.length)), d = new Uint8Array(w * h).fill(T);
  rows.forEach((r, y) => {
    for (let x = 0; x < r.length; x++) {
      const ch = r[x]; if (ch === "." || ch === " ") continue;
      const c = map[ch]; if (c === undefined) throw new Error("sprite char " + ch);
      d[y * w + x] = c;
    }
  });
  return { w, h, d };
}
/** 新建一块透明缓冲（窗口滑入、片名溶解时先画在这里） */
export function layer(w: number, h: number) { const f = new FB(w, h); f.clear(T); return f; }
/** 半分辨率缓冲 ×2 贴回（4 色年代原生画在一半分辨率上） */
export function blitDouble(fb: FB, half: FB, ox = 0, oy = 0) {
  for (let y = 0; y < half.h; y++) for (let x = 0; x < half.w; x++) {
    const c = half.d[y * half.w + x]; if (c === T) continue;
    fb.rect(ox + x * 2, oy + y * 2, 2, 2, c);
  }
}

// —— 输出：索引 → RGB ——
/** 区域换表：这块矩形用自己的查找表（回忆缩略图保有自己的色深、字幕框保持鲜艳） */
export type Region = { x: number; y: number; w: number; h: number; lut: Lut };
/**
 * 把索引缓冲转成 RGB（u32 ABGR）。
 * lutB + pick：逐像素在两张表之间选（颜色回涨 / 塌缩的抖动波）。regions：区域换表。
 */
export function presentFB(fb: FB, lut: Lut, lutB: Lut | null = null, pick: ((x: number, y: number) => boolean) | null = null, regions: Region[] = []): Uint32Array {
  const d = fb.d, W = fb.w, H = fb.h, u32 = new Uint32Array(W * H);
  if (!lutB || !pick) for (let i = 0; i < d.length; i++) u32[i] = lut[d[i]];
  else for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) u32[i] = (pick(x, y) ? lutB : lut)[d[i]];
  for (const r of regions) for (let y = Math.max(0, r.y); y < Math.min(H, r.y + r.h); y++) for (let x = Math.max(0, r.x); x < Math.min(W, r.x + r.w); x++) { const i = y * W + x; u32[i] = r.lut[d[i]]; }
  return u32;
}

/**
 * 竖屏里放一段横屏场景：在 320×180 的临时缓冲上画，取中间 fb.w 宽（或从 srcX 起）贴到 fb 的第 y 行。
 * 村庄、篝火、战斗这些按 320×180 排好的环境，竖屏时用它（上下空出来的地方放 UI、片名或延伸天空 / 地面）
 */
export function landBand(fb: FB, paint: (f: FB) => void, o: { y?: number; srcX?: number; w?: number; h?: number } = {}) {
  const f = new FB(o.w ?? 320, o.h ?? 180); f.clear(T); paint(f);
  const sx = o.srcX ?? Math.round((f.w - fb.w) / 2), y = o.y ?? Math.round((fb.h - f.h) / 2);
  fb.copy(f, sx, 0, fb.w, f.h, 0, y);
  return { y, h: f.h, srcX: sx };
}
