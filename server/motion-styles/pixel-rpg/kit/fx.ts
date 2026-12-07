// fx.ts — RGB 级转场和后期（作用在 presentFB 之后的 u32 缓冲上）。全部是游戏原生的转场：
// 马赛克、缩略图放大、遇敌旋涡、屏幕震动、颜色回涨的抖动波。不用透明度淡入淡出。
import { bayer, bayer8, clamp, eio } from "./px";

const WHITE = 0xffffffff >>> 0, BLACK = 0xff000000 >>> 0;
/** 马赛克：块 n 像素，取块左上角颜色，网格对齐画面中心（原地改 u32） */
export function mosaic(u32: Uint32Array, w: number, h: number, n: number) {
  n = Math.round(n); if (n <= 1) return;
  const src = u32.slice(), ox = (w / 2) % n, oy = (h / 2) % n;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const bx = Math.max(0, Math.floor((x - ox) / n) * n + ox), by = Math.max(0, Math.floor((y - oy) / n) * n + oy);
    u32[y * w + x] = src[Math.min(h - 1, by) * w + Math.min(w - 1, bx)];
  }
}
/**
 * 马赛克交叉：u 0..1，块 1 → 16 → 1，在峰值（u=0.5）从 A 切到 B（换调色板就在这一下）。
 * 旧版用 0.8 秒（出 0.4 + 进 0.4）
 */
export function mosaicCross(a: Uint32Array, b: Uint32Array, w: number, h: number, u: number, peak = 16) {
  const out = (u < 0.5 ? a : b).slice();
  const k = u < 0.5 ? u / 0.5 : (1 - u) / 0.5;
  mosaic(out, w, h, 1 + (peak - 1) * k * k * (3 - 2 * k));
  return out;
}
export type Rect = { x: number; y: number; w: number; h: number };
/** 缩略图放大进入：B 从 rect（比如存档位缩略图）放大到全屏，同时马赛克 10 → 1。u 0..1（旧版 0.75 秒，easeInOut） */
export function thumbExpand(a: Uint32Array, b: Uint32Array, w: number, h: number, u: number, r: Rect) {
  const e = eio(clamp(u, 0, 1)), out = a.slice();
  const rx = r.x * (1 - e), ry = r.y * (1 - e), rw = r.w + (w - r.w) * e, rh = r.h + (h - r.h) * e, n = Math.max(1, Math.round(10 * (1 - e)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (x >= rx && x < rx + rw && y >= ry && y < ry + rh) {
      let sx = Math.floor(((x - rx) / rw) * w), sy = Math.floor(((y - ry) / rh) * h);
      sx = Math.floor(sx / n) * n; sy = Math.floor(sy / n) * n;
      out[y * w + x] = b[Math.min(h - 1, sy) * w + Math.min(w - 1, sx)];
    }
  }
  return out;
}
/**
 * 遇敌旋涡：极坐标扭转（强度 u^1.6）+ 马赛克 + 末段 Bayer 溶解到白。u 0..1（旧版 0.8 秒，之后硬切到战斗）。
 * 旋涡开始时画面 A 最好放慢到 0.3 倍速
 */
export function encounterSwirl(a: Uint32Array, w: number, h: number, u: number) {
  const s = Math.pow(clamp(u, 0, 1), 1.6), n = 1 + Math.round(6 * s), out = new Uint32Array(w * h), R = Math.hypot(w, h) / 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = x - w / 2, dy = y - h / 2, r = Math.hypot(dx, dy), ang = Math.atan2(dy, dx) + s * 7 * (1.2 - r / R);
    let sx = Math.round(w / 2 + Math.cos(ang) * r * (1 - s * 0.35)), sy = Math.round(h / 2 + Math.sin(ang) * r * (1 - s * 0.35));
    sx = clamp(Math.floor(sx / n) * n, 0, w - 1); sy = clamp(Math.floor(sy / n) * n, 0, h - 1);
    out[y * w + x] = a[sy * w + sx];
  }
  // 后 40% 用 Bayer 阈值连续溶成白（旧版在 0.7、0.85 两处硬切成半白、全白，两帧跳变看着卡）
  if (u > 0.6) { const th = clamp((u - 0.6) / 0.4, 0, 1) ** 0.8; for (let i = 0; i < out.length; i++) if (bayer(i % w, (i / w) | 0) < th) out[i] = WHITE; }
  return out;
}
/** 屏幕震动：dt 秒（从撞击起），3–2–1 px 衰减、24 fps 换一次，共约 0.35 秒（原地改 u32） */
export function shake(u32: Uint32Array, w: number, h: number, dt: number, amp = 1) {
  if (dt < 0) return;
  const k = Math.floor(dt * 24);
  const dx = Math.round(([3, -3, 2, -2, 1, -1, 1, 0, 0][k] || 0) * amp), dy = Math.round(([0, 2, -2, 1, -1, 0, 1, 0, 0][k] || 0) * amp);
  if (!dx && !dy) return;
  const s = u32.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const X = x - dx, Y = y - dy;
    u32[y * w + x] = X < 0 || Y < 0 || X >= w || Y >= h ? BLACK : s[Y * w + X];
  }
}
/**
 * 颜色回涨 / 塌缩的抖动波：返回 pick(x,y)，交给 presentFB / PixelStage 的 lutB + pick。
 * 圆心 (cx,cy)、当前半径 R，边缘用 8×8 Bayer 打散 soft 像素
 */
export function floodPick(cx: number, cy: number, R: number, soft = 34, squash = 1.1) {
  return (x: number, y: number) => Math.hypot(x - cx, (y - cy) * squash) < R - bayer8(x, y) * soft;
}
/** 横向扫过的抖动波（从左到右，u 0..1） */
export function wipePick(w: number, u: number, soft = 24) {
  return (x: number, y: number) => x < u * (w + soft) - bayer8(x, y) * soft;
}
/** 两块画面 Bayer 溶解：u 0..1，A → B（片名显现、白闪也可以这样做） */
export function dissolve(a: Uint32Array, b: Uint32Array, w: number, h: number, u: number) {
  const out = a.slice();
  for (let i = 0; i < out.length; i++) if (bayer(i % w, (i / w) | 0) < u) out[i] = b[i];
  return out;
}
/** 纯色缓冲（白闪、黑场） */
export function solid(w: number, h: number, white = true) { return new Uint32Array(w * h).fill(white ? WHITE : BLACK); }
