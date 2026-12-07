// 程序化的颜料道具：每帧用固定种子重画（颜料不会"沸腾"）。
// 行人、侧面伞、俯视伞、雨、水花、颜料飘带、湿地倒影、颜料迸溅。坐标都是场景单位。
import { Strokes, KNIFE, BRUSH, DAB, LINE, hex, shade, RGB } from "./engine";
import { hash, clamp, lerp, Pt } from "./math";
import { rnd } from "./plate";

const rot = (x: number, y: number, a: number): Pt => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];

/** 伞的满彩色对（[亮面, 暗面]） */
export const UMB: Record<string, [string, string]> = {
  red: ["#dc2f28", "#b8201e"],
  yellow: ["#f4bc2a", "#e09a18"],
  cobalt: ["#2f62c0", "#1f468e"],
  viridian: ["#23906c", "#18704f"],
  magenta: ["#cc3a82", "#a02866"],
  orange: ["#ee7a2a", "#cc5a18"],
  turq: ["#26aab4", "#1a8088"],
  violet: ["#6e4cc0", "#523494"],
  cream: ["#f2ead6", "#d8cdb4"],
  lime: ["#9cc83a", "#78a024"],
  black: ["#2a2830", "#1c1a22"],
  grey: ["#4a4854", "#383640"],
};
export type Pattern = [string, string][];
/** 伞面图案：每片伞面轮流用的颜色，如 pat('cobalt','cream') 是蓝白相间 */
export const pat = (...names: string[]): Pattern => names.map((n) => UMB[n] || [n, n]);

export interface UmbrellaOpts {
  /** 张开 0～1 */
  open?: number;
  /** 倾斜，弧度 */
  tilt?: number;
  cols?: Pattern;
  seed?: number;
  alpha?: number;
  rev?: number;
  shaft?: number;
}
/** 侧面的伞。(x,y) 是握手处，r 是伞面半径（人身高的 0.34 倍读起来是伞，0.46 倍像遮阳伞）。返回伞顶 */
export function umbrellaSide(out: Strokes, x: number, y: number, r: number, { open = 1, tilt = 0, cols = pat("black"), seed = 1, alpha = 1, rev = 0, shaft = 1.05 }: UmbrellaOpts = {}): Pt {
  const ap: Pt = [x + Math.sin(tilt) * r * shaft, y - Math.cos(tilt) * r * shaft];
  const T = (px: number, py: number): Pt => {
    const [a, b] = rot(px, py, tilt);
    return [ap[0] + a, ap[1] + b];
  };
  const hx = x;
  const hy = y + r * 0.12;
  out.push({ x: (ap[0] + hx) / 2, y: (ap[1] + hy) / 2, ang: Math.atan2(hy - ap[1], hx - ap[0]), len: Math.hypot(hx - ap[0], hy - ap[1]), wid: Math.max(2.5, r * 0.045), c: hex("#2a2224"), seed: seed + 0.1, type: LINE, alpha, rev });
  const o = clamp(open);
  const n = 6;
  const rimW = lerp(0.13, 1, o);
  const rimY = lerp(r * 0.95, 0, o);
  const domeH = lerp(-r * 0.05, r * 0.62, o);
  for (let k = 0; k < n; k++) {
    const u0 = -1 + (2 * k) / n;
    const u1 = -1 + (2 * (k + 1)) / n;
    const um = (u0 + u1) / 2;
    const rim = T(um * r * rimW, rimY - Math.cos(um * 1.2) * r * 0.06 * o);
    const top = T(um * r * 0.12 * o, -domeH);
    const pc = cols[k % cols.length];
    const lit = 1.12 - (um + 1) * 0.2;
    out.push({
      x: (rim[0] + top[0]) / 2, y: (rim[1] + top[1]) / 2, ang: Math.atan2(rim[1] - top[1], rim[0] - top[0]), len: Math.hypot(rim[0] - top[0], rim[1] - top[1]) * 1.02,
      wid: (u1 - u0) * r * rimW * 1.3 + r * 0.05, c: shade(hex(pc[0]), lit), c2: shade(hex(pc[1]), lit), seed: seed * 10 + k, type: KNIFE, taper: 0.78 * o,
      bend: -0.22 * Math.sign(um) * Math.min(1, Math.abs(um) * 2.2) * o, alpha, rev, hgt: 1.1,
    });
  }
  for (let k = 0; k < n; k++) {
    const u0 = -1 + (2 * k) / n;
    const u1 = -1 + (2 * (k + 1)) / n;
    const a = T(u0 * r * rimW, rimY - Math.cos(u0 * 1.2) * r * 0.06 * o);
    const b = T(u1 * r * rimW, rimY - Math.cos(u1 * 1.2) * r * 0.06 * o);
    const pc = cols[k % cols.length];
    out.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 - r * 0.02, ang: Math.atan2(b[1] - a[1], b[0] - a[0]), len: Math.hypot(b[0] - a[0], b[1] - a[1]), wid: r * 0.06 * o + 1, c: shade(hex(pc[1]), 0.7), seed: seed * 10 + k + 5, type: KNIFE, bend: 0.12, alpha, rev });
  }
  if (o > 0.5) {
    const a = T(-r * 0.45, -domeH * 0.72);
    const b = T(-r * 0.1, -domeH * 0.98);
    out.push({ x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, ang: Math.atan2(b[1] - a[1], b[0] - a[0]), len: r * 0.45, wid: r * 0.09, c: [1, 1, 1], c2: [0.9, 0.92, 1], seed: seed + 0.7, type: KNIFE, alpha: alpha * 0.35 * o, rev, hgt: 1.3 });
  }
  for (let k = 0; k <= n; k++) {
    const u = -1 + (2 * k) / n;
    const p = T(u * r * rimW, rimY - Math.cos(u * 1.2) * r * 0.06 * o);
    out.push({ x: p[0], y: p[1], ang: 0, len: r * 0.07, wid: r * 0.06, c: hex("#1e1a1c"), seed: seed + k * 0.3, type: DAB, alpha, rev });
  }
  const f = T(0, -domeH - r * 0.06);
  out.push({ x: f[0], y: f[1], ang: tilt - Math.PI / 2, len: r * 0.1, wid: r * 0.04, c: hex("#2a2224"), seed: seed + 0.2, type: LINE, alpha, rev });
  return ap;
}

/** 俯视的伞：八片伞面，(x,y) 中心，r 半径，rot 自转，light 是光来的方向（弧度，减去相机转角保持光不动） */
export function umbrellaTop(out: Strokes, x: number, y: number, r: number, { rot: sp = 0, cols = pat("red"), seed = 1, open = 1, light = -2.3, alpha = 1, rev = 0 }: { rot?: number; cols?: Pattern; seed?: number; open?: number; light?: number; alpha?: number; rev?: number } = {}) {
  const n = 8;
  const R = r * (0.25 + 0.75 * clamp(open));
  for (let k = 0; k < n; k++) {
    const th = sp + ((k + 0.5) * Math.PI * 2) / n;
    const pc = cols[k % cols.length];
    const l = 0.78 + 0.32 * Math.cos(th - light);
    out.push({ x: x + Math.cos(th) * R * 0.5, y: y + Math.sin(th) * R * 0.5, ang: th, len: R * 1.02, wid: 2 * R * Math.sin(Math.PI / n) * 1.12, c: shade(hex(pc[0]), l), c2: shade(hex(pc[1]), l), seed: seed * 10 + k, type: KNIFE, taper: 0.92, alpha, rev, hgt: 1.15 });
  }
  for (let k = 0; k < n; k++) {
    const th = sp + (k * Math.PI * 2) / n;
    out.push({ x: x + Math.cos(th) * R * 0.5, y: y + Math.sin(th) * R * 0.5, ang: th, len: R * 0.98, wid: Math.max(1.5, R * 0.03), c: shade(hex(cols[0][1]), 0.55), seed: seed + k, type: LINE, alpha: alpha * 0.6, rev });
    out.push({ x: x + Math.cos(th) * R, y: y + Math.sin(th) * R, ang: th, len: R * 0.08, wid: R * 0.07, c: hex("#1e1a1c"), seed: seed + k * 0.7, type: DAB, alpha, rev });
  }
  out.push({ x: x + Math.cos(light) * R * 0.45, y: y + Math.sin(light) * R * 0.45, ang: light + Math.PI / 2, len: R * 0.7, wid: R * 0.1, c: [1, 1, 1], seed: seed + 0.5, type: KNIFE, alpha: alpha * 0.3, rev, bend: 0.12 });
  out.push({ x, y, ang: 0, len: R * 0.14, wid: R * 0.14, c: hex("#2a2224"), seed: seed + 0.9, type: DAB, alpha, rev });
}

export interface WalkerOpts {
  /** 步态相位（弧度，随时间增加） */
  phase?: number;
  /** 朝向：1 向右，-1 向左 */
  f?: number;
  /** 步幅 0～1（0 = 站着） */
  stride?: number;
  coat?: string;
  legs?: string;
  skin?: string;
  hat?: string | null;
  /** 撑伞：{open, cols, r(伞半径/身高，默认 .34), tilt, hang(收起挂下 0～1)} */
  umb?: (UmbrellaOpts & { r?: number; hang?: number }) | null;
  /** 湿地倒影 */
  reflect?: boolean;
  alpha?: number;
  rev?: number;
  seed?: number;
  /** 身体左右摇摆 -1～1（跟着拍子） */
  sway?: number;
}
/** 侧面行走的人：站在 (x,y)，身高 H。A 字形外套 + 受光边 + 肩和头发各一笔，读起来才不像柱子 */
export function walker(out: Strokes, x: number, y: number, H: number, { phase = 0, f = 1, stride = 1, coat = "#2c2c3a", legs = "#1e1c24", skin = "#8a6a5a", hat = null, umb = null, reflect = true, alpha = 1, rev = 0, seed = 1, sway = 0 }: WalkerOpts = {}) {
  const bob = -Math.abs(Math.sin(phase)) * H * 0.018 * stride;
  const hip: Pt = [x, y - H * 0.47 + bob];
  const sw = Math.sin(phase) * 0.38 * stride;
  const C = hex(coat);
  const Lg = hex(legs);
  for (const s of [1, -1]) {
    const a = sw * s;
    const fx = hip[0] + Math.sin(a) * H * 0.47 * f;
    const fy = y;
    out.push({ x: (hip[0] + fx) / 2, y: (hip[1] + fy) / 2, ang: Math.atan2(fy - hip[1], fx - hip[0]), len: H * 0.5, wid: H * 0.075, c: shade(Lg, s > 0 ? 1.2 : 0.8), seed: seed + s, type: KNIFE, alpha, rev, taper: -0.2 });
    out.push({ x: fx + f * H * 0.03, y: fy - H * 0.01, ang: 0, len: H * 0.09, wid: H * 0.04, c: hex("#141214"), seed: seed + s * 2, type: DAB, alpha, rev });
  }
  const sh: Pt = [x + f * H * 0.02 + sway * H * 0.05, y - H * 0.8 + bob];
  out.push({ x: (sh[0] + x) / 2, y: (sh[1] + y - H * 0.3) / 2, ang: Math.atan2(y - H * 0.3 - sh[1], x - sh[0]), len: H * 0.54, wid: H * 0.21, c: C, c2: shade(C, 0.8), seed: seed + 3, type: KNIFE, alpha, rev, taper: 0.38 });
  out.push({ x: (sh[0] + x) / 2 - H * 0.055, y: (sh[1] + y - H * 0.3) / 2 + H * 0.02, ang: Math.PI / 2, len: H * 0.42, wid: H * 0.05, c: shade(C, 1.5), seed: seed + 4, type: KNIFE, alpha: alpha * 0.9, rev, taper: 0.3 });
  out.push({ x: sh[0], y: sh[1] + H * 0.02, ang: 0, len: H * 0.15, wid: H * 0.08, c: shade(C, 1.1), seed: seed + 8, type: DAB, alpha, rev });
  const hd: Pt = [sh[0] + f * H * 0.02, sh[1] - H * 0.09];
  out.push({ x: hd[0], y: hd[1], ang: 0, len: H * 0.085, wid: H * 0.1, c: hex(skin), c2: shade(hex(skin), 0.8), seed: seed + 5, type: DAB, alpha, rev });
  out.push({ x: hd[0] - f * H * 0.012, y: hd[1] - H * 0.03, ang: 0, len: H * 0.09, wid: H * 0.05, c: hex("#2a2024"), seed: seed + 9, type: DAB, alpha, rev });
  if (hat) out.push({ x: hd[0], y: hd[1] - H * 0.05, ang: 0, len: H * 0.16, wid: H * 0.05, c: hex(hat), seed: seed + 6, type: KNIFE, alpha, rev });
  const hand: Pt = [sh[0] + f * H * 0.12, sh[1] + H * 0.12];
  out.push({ x: (sh[0] + hand[0]) / 2, y: (sh[1] + hand[1]) / 2 + H * 0.03, ang: Math.atan2(hand[1] - sh[1], hand[0] - sh[0]), len: H * 0.2, wid: H * 0.07, c: shade(C, 1.1), seed: seed + 7, type: KNIFE, alpha, rev });
  let ap: Pt | null = null;
  if (umb) {
    const hang = umb.hang || 0;
    ap = umbrellaSide(out, hand[0] + hang * f * H * 0.02, hand[1] + hang * H * 0.1, H * (umb.r ?? 0.34), { ...umb, tilt: lerp(umb.tilt || 0, f * 2.9, hang), seed: seed + 20, alpha, rev: umb.rev ?? rev });
  }
  if (reflect) {
    for (let i = 0; i < 7; i++) {
      const yy = y + H * (0.04 + i * 0.07);
      const w = H * (0.2 - i * 0.012);
      out.push({ x: x + (hash(seed * 3 + i) - 0.5) * H * 0.06, y: yy, ang: 0, len: w, wid: H * 0.045, c: shade(C, 0.75), seed: seed + 40 + i, type: KNIFE, alpha: alpha * (0.5 - i * 0.05), rev });
    }
    if (umb && (umb.open ?? 1) > 0.5 && !umb.hang) {
      const col = hex((umb.cols || pat("black"))[0][0]);
      for (let i = 0; i < 4; i++) out.push({ x: x + f * H * 0.1 + (hash(seed + i) - 0.5) * H * 0.1, y: y + H * (0.75 + i * 0.09), ang: 0, len: H * (0.5 - i * 0.08), wid: H * 0.05, c: shade(col, 0.75), seed: seed + 50 + i, type: KNIFE, alpha: alpha * (0.42 - i * 0.08), rev });
    }
  }
  return { hand, head: hd, apex: ap };
}

export interface RainOpts {
  /** 覆盖的屏幕宽高（默认 1920×1080，竖屏传 1080×1920） */
  W?: number;
  H?: number;
  n?: number;
  /** 下落方向（弧度，1.74 ≈ 略向左斜） */
  ang?: number;
  col?: RGB;
  alpha?: number;
  speed?: number;
  /** 近处粗雨丝的比例 */
  near?: number;
  seed?: number;
  xmax?: number;
}
/** 屏幕空间的雨（LINE 细线），画的时候不带相机：flush({t, grey, hgt:.4}) */
export function rain(out: Strokes, t: number, { W = 1920, H = 1080, n = 220, ang = 1.74, col = [0.82, 0.85, 0.92], alpha = 0.5, speed = 1, near = 0.25, seed = 1, xmax = 1e9 }: RainOpts = {}) {
  const dx = Math.cos(ang);
  const dy = Math.sin(ang);
  for (let i = 0; i < n; i++) {
    const r1 = hash(i * 1.37 + seed);
    const r2 = hash(i * 7.11 + seed);
    const r3 = hash(i * 3.3 + seed);
    const isNear = r3 < near;
    const v = (isNear ? 2600 : 1500 + r2 * 700) * speed;
    const len = isNear ? 140 + r1 * 80 : 45 + r2 * 60;
    const span = H * 1.4;
    const d = ((r2 * span + v * t) % span) - H * 0.2;
    const x = r1 * W * 1.25 - W * 0.1 + dx * d;
    const y = d * dy;
    if (x > xmax) continue;
    out.push({ x, y, ang, len, wid: isNear ? 3.4 : 1.4 + r1 * 1.2, c: col, c2: col.map((c) => c * 0.9) as RGB, seed: i, type: LINE, alpha: alpha * (isNear ? 0.45 : 0.6 + r3 * 0.4), hgt: 0.2 });
  }
}

/** 地面矩形上的水花（场景空间），fs(y) 是这一深度的缩放 */
export function splashes(out: Strokes, t: number, { x0, x1, y0, y1, n = 40, fs = () => 1, col = [0.85, 0.87, 0.93], alpha = 0.6, seed = 3 }: { x0: number; x1: number; y0: number; y1: number; n?: number; fs?: (y: number) => number; col?: RGB; alpha?: number; seed?: number }) {
  for (let i = 0; i < n; i++) {
    const per = 0.45 + hash(i + seed) * 0.3;
    const ph = ((t + hash(i * 3.1 + seed) * per) % per) / per;
    const cyc = Math.floor((t + hash(i * 3.1 + seed) * per) / per);
    const x = lerp(x0, x1, hash(i * 5.3 + cyc * 1.7 + seed));
    const y = lerp(y0, y1, Math.pow(hash(i * 9.1 + cyc * 0.7 + seed), 1.6));
    const s = fs(y) * 14;
    if (ph < 0.6) out.push({ x, y, ang: 0, len: s * (1 + ph * 2.2), wid: s * (0.3 + ph * 0.5), c: col, seed: i, type: DAB, alpha: alpha * (1 - ph / 0.6), hgt: 0.4 });
    if (ph < 0.3) for (const k of [-1, 1]) out.push({ x: x + k * s * ph * 3, y: y - s * (1.2 * ph - ph * ph * 2) * 3, ang: 0, len: s * 0.35, wid: s * 0.3, c: col, seed: i + k, type: DAB, alpha: alpha * 0.8, hgt: 0.3 });
  }
}

export interface RibbonOpts {
  /** 沿带子循环的颜色 */
  cols?: string[];
  wid?: number;
  /** 分几笔 */
  n?: number;
  /** 每笔铺上后停留多久（秒）再淡出 */
  life?: number;
  /** 被雨冲刷：带子下坠 + 往下流的细痕，0～1 */
  drip?: number;
  alpha?: number;
  seed?: number;
  fade?: number;
}
/** 颜料飘带（声音变成颜料）：沿 path(u)（u 0～1）在 dur 秒内一笔笔铺出鬃毛笔触，从 t0 开始 */
export function ribbon(out: Strokes, path: (u: number) => Pt, t: number, t0: number, dur: number, { cols = ["#f0b040"], wid = 22, n = 26, life = 2.5, drip = 0, alpha = 1, seed = 1, fade = 0.8 }: RibbonOpts = {}) {
  if (t < t0) return;
  for (let k = 0; k < n; k++) {
    const u0 = k / n;
    const u1 = (k + 1) / n;
    const ta = t0 + u0 * dur;
    if (t < ta) break;
    const age = t - ta;
    const a = alpha * clamp(1 - (age - life) / fade);
    if (a <= 0.01) continue;
    const grow = clamp((t - ta) / (dur / n));
    const u1g = u0 + (u1 - u0) * grow;
    const [xa, ya] = path(u0);
    const [xb, yb] = path(u1g);
    const dy = drip * age * age * 40;
    const w = wid * Math.sin(Math.PI * clamp(0.08 + u0 * 0.92)) * (1 - drip * clamp(age / 3) * 0.4);
    const c = hex(cols[k % cols.length]);
    const c2 = hex(cols[(k + 1) % cols.length]);
    out.push({ x: (xa + xb) / 2, y: (ya + yb) / 2 + dy, ang: Math.atan2(yb - ya, xb - xa), len: Math.hypot(xb - xa, yb - ya) * 1.9 + w * 0.6, wid: Math.max(2, w), c, c2, seed: seed * 50 + k, type: BRUSH, alpha: a, hgt: 1.2 });
    if (drip > 0 && age > 0.6 && hash(k + seed) > 0.55) {
      const L = Math.min(90, (age - 0.6) * 70) * drip;
      out.push({ x: (xa + xb) / 2, y: (ya + yb) / 2 + dy + L / 2, ang: Math.PI / 2, len: L, wid: Math.max(2, w * 0.25), c, seed: seed * 70 + k, type: BRUSH, alpha: a * 0.7, hgt: 0.8 });
    }
  }
}

/** 湿地倒影：光源 (x, yTop) 下面一串短的横向刀块，向下断续、渐淡。建画板时调用（用 rnd，种子跟着 paintRef） */
export function reflectionStack(st: Strokes, x: number, yTop: number, len: number, w: number, col: RGB, { k = 1, alpha = 0.85, scale = () => 1, rev = 0 }: { k?: number; alpha?: number; scale?: (y: number) => number; rev?: number | ((x: number, y: number) => number) } = {}) {
  const n = Math.round(len / 9);
  for (let i = 0; i < n; i++) {
    const f = i / n;
    const y = yTop + f * len;
    const sc = scale(y);
    if (rnd() < f * 0.45) continue;
    const ww = w * (1 - f * 0.5) * (0.55 + rnd() * 0.6);
    const c = col.map((v) => v * (1 - f * 0.35) * k) as RGB;
    st.push({ x: x + (rnd() - 0.5) * w * 0.5, y, ang: (rnd() - 0.5) * 0.12, len: ww, wid: 7 * sc + rnd() * 5, c, c2: c.map((v) => v * 0.85) as RGB, type: KNIFE, hgt: 0.7, alpha: alpha * (1 - f * 0.7), seed: rnd() * 999, rev: typeof rev === "function" ? rev(x, y) : rev, skew: rnd() - 0.5 });
  }
}

/** 颜料迸溅：物体弹开（POP）时从 (cx,cy) 飞出的厚点，a 是弹开后经过的秒数，持续 life 秒；dir0～dir1 是飞出的角度范围（弧度） */
export function paintBurst(out: Strokes, cx: number, cy: number, a: number, { size = 30, n = 16, speed = 800, gravity = 900, life = 0.6, cols = ["#e03028", "#ff6a4a"], dir0 = Math.PI * 1.05, dir1 = Math.PI * 1.95, seed = 1 }: { size?: number; n?: number; speed?: number; gravity?: number; life?: number; cols?: string[]; dir0?: number; dir1?: number; seed?: number } = {}) {
  if (a < 0 || a > life) return;
  for (let j = 0; j < n; j++) {
    const th = lerp(dir0, dir1, hash(j * 1.3 + seed));
    const v = speed * (0.6 + hash(j * 2.1 + seed) * 0.9);
    out.push({ x: cx + Math.cos(th) * v * a, y: cy + Math.sin(th) * v * a + gravity * a * a, ang: th, len: size * (1 - (a / life) * 0.55), wid: size * 0.7 * (1 - (a / life) * 0.55), c: hex(cols[j % cols.length]), seed: j + seed * 100, type: DAB, alpha: 1 - a / life, hgt: 1.2 });
  }
}
