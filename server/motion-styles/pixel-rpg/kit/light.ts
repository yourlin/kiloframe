// light.ts — 光照 = 调色板索引沿色带走一步（LIGHT 提亮 / DARK 压暗），光晕是 Bayer 阈值环，不混色
import { C, FB, bayer, cyc } from "./px";

export const LIGHT = new Uint8Array(256), DARK = new Uint8Array(256);
for (let i = 0; i < 256; i++) { LIGHT[i] = i; DARK[i] = i; }
const up = [[C.ink, C.night], [C.night, C.dslate], [C.dslate, C.slate], [C.slate, C.steel], [C.steel, C.silver], [C.silver, C.white],
  [C.umber, C.dbrown], [C.dbrown, C.brown], [C.brown, C.tan], [C.tan, C.sand], [C.teal, C.dgreen], [C.dgreen, C.green], [C.green, C.lime],
  [C.navy, C.blue], [C.blue, C.cyan], [C.crimson, C.red], [C.red, C.pink], [C.plum, C.rose], [C.rose, C.pink], [C.rust, C.clay], [C.clay, C.tan],
  [C.orange, C.amber], [C.amber, C.yellow], [C.yellow, C.white], [C.skinS, C.skin], [C.skin, C.sand], [C.sand, C.white]];
for (const [a, b] of up) LIGHT[a] = b;
const dn = [[C.night, C.ink], [C.dslate, C.night], [C.slate, C.dslate], [C.steel, C.slate], [C.silver, C.steel], [C.white, C.silver],
  [C.dbrown, C.umber], [C.brown, C.dbrown], [C.tan, C.brown], [C.sand, C.tan], [C.dgreen, C.teal], [C.green, C.dgreen], [C.lime, C.green],
  [C.blue, C.navy], [C.cyan, C.blue], [C.red, C.crimson], [C.pink, C.red], [C.rose, C.plum], [C.clay, C.rust], [C.amber, C.orange], [C.yellow, C.amber],
  [C.orange, C.rust], [C.skin, C.skinS], [C.skinS, C.brown], [C.navy, C.night], [C.teal, C.ink], [C.umber, C.ink], [C.plum, C.night], [C.crimson, C.umber]];
for (const [a, b] of dn) DARK[a] = b;

/** 抖动光晕：中心 (cx,cy)、半径 R，按 Bayer 把像素提亮 1–2 级；k 强度 0..1，sy 竖向压扁（<1 扁） */
export function glow(fb: FB, cx: number, cy: number, R: number, k = 1, sy = 1) {
  for (let y = Math.floor(-R); y <= R; y++) for (let x = Math.floor(-R); x <= R; x++) {
    const X = Math.round(cx + x), Y = Math.round(cy + y); if (X < 0 || Y < 0 || X >= fb.w || Y >= fb.h) continue;
    const d = Math.hypot(x, y / sy) / R; if (d >= 1) continue;
    const f = (1 - d) * k, b = bayer(X, Y), i = Y * fb.w + X, c = fb.d[i];
    if (b < f * 0.55) fb.d[i] = LIGHT[LIGHT[c]]; else if (b < f * 1.1) fb.d[i] = LIGHT[c];
  }
}
/** 区域压暗：f(x,y) 0..1，按 Bayer 压暗一级（暗角、阴影侧） */
export function shade(fb: FB, x0: number, y0: number, w: number, h: number, f: (x: number, y: number) => number) {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
    if (x < 0 || y < 0 || x >= fb.w || y >= fb.h) continue;
    if (bayer(x, y) < f(x, y)) { const i = y * fb.w + x; fb.d[i] = DARK[fb.d[i]]; }
  }
}
/** 光束：平的 50% 棋盘格 + 25% 边（比渐变干净）。从 (x0,y0) 起、宽 w、每下降 1 px 横移 slope，到 y1 */
export function shaft(fb: FB, x0: number, y0: number, y1: number, w = 18, slope = 0.62, fadeFrom = y1) {
  for (let y = Math.round(y0); y < y1; y++) {
    const sx = Math.round(x0 + (y - y0) * slope);
    for (let x = 0; x < w; x++) {
      const X = sx + x; if (X < 0 || X >= fb.w || y < 0 || y >= fb.h) continue;
      const edge = x < 2 || x > w - 3, fade = y > fadeFrom ? 1 - (y - fadeFrom) / Math.max(1, y1 - fadeFrom) : 1;
      const on = edge ? (X + y) % 4 === 0 : (X + y) % 2 === 0;
      if (on && bayer(X * 3, y) < fade) { const i = y * fb.w + X; fb.d[i] = LIGHT[fb.d[i]]; }
    }
  }
}
/** 脚下的影子：一条压暗的扁椭圆 */
export function shadowBlob(fb: FB, cx: number, y: number, r: number) {
  cx = Math.round(cx); y = Math.round(y);
  for (let x = -r; x <= r; x++) {
    const X = cx + x; if (X < 0 || X >= fb.w || y < 0 || y >= fb.h - 1) continue;
    const i = y * fb.w + X; fb.d[i] = DARK[fb.d[i]];
    if (Math.abs(x) < r - 2) fb.d[i + fb.w] = DARK[fb.d[i + fb.w]];
  }
}
/** 火把：铁托 + 12 fps 四帧火焰；lit 0..1（0 = 熄灭，点燃时火苗从低长高） */
export function torch(fb: FB, x: number, y: number, t: number, lit = 1) {
  fb.rect(x - 1, y, 3, 9, C.dbrown); fb.px(x - 1, y, C.brown); fb.vline(x - 1, y + 1, y + 8, C.brown);
  fb.rect(x - 3, y - 2, 7, 3, C.slate); fb.hline(x - 3, x + 3, y - 2, C.steel); fb.px(x - 3, y, C.night); fb.px(x + 3, y, C.night);
  fb.rect(x - 2, y + 9, 5, 2, C.slate); fb.hline(x - 2, x + 2, y + 11, C.night);
  if (lit <= 0) { fb.px(x, y - 3, C.night); fb.px(x - 1, y - 3, C.ink); return; }
  const fr = cyc(t, 12, 4), hgt = Math.round(8 * Math.min(1, lit * 1.3));
  const shape = [[3, 3, 2, 2, 1, 1, 1, 0], [3, 3, 3, 2, 2, 1, 0, 0], [3, 2, 2, 2, 1, 1, 1, 0], [3, 3, 2, 1, 1, 1, 0, 0]][fr];
  const lean = [0, 1, 0, -1][fr];
  for (let i = 0; i < hgt; i++) {
    const w = shape[i], sx = Math.round((lean * i) / 5);
    for (let dx = -w + 1; dx < w; dx++) {
      const edge = Math.abs(dx) === w - 1;
      fb.px(x + dx + sx, y - 3 - i, i < 2 ? (edge ? C.orange : C.yellow) : i < 5 ? (edge ? C.orange : C.amber) : edge ? C.rust : C.orange);
    }
  }
  fb.px(x + lean, y - 4, C.white);
  if (fr % 2) fb.px(x + lean * 2, y - 12, C.amber);
}
/** 火把的光晕（在火把、墙都画完之后叠） */
export function torchGlow(fb: FB, x: number, y: number, t: number, lit = 1) {
  if (lit > 0) glow(fb, x, y - 5, 26 * lit + Math.sin(t * 9 + x) * 1.2, 0.9 * lit, 0.8);
}
/** 暖光重映射：低色深场景里的火光，绿 → 棕 → 锈红（不要普通提亮，会把草变成荧光绿） */
export function warmLight(fb: FB, fx: number, fy: number, R: number) {
  const warm1: Record<number, number> = { [C.dgreen]: C.umber, [C.teal]: C.umber, [C.green]: C.dbrown, [C.dbrown]: C.brown, [C.brown]: C.tan };
  const warm2: Record<number, number> = { [C.dgreen]: C.dbrown, [C.teal]: C.dbrown, [C.green]: C.rust, [C.umber]: C.dbrown, [C.dbrown]: C.rust, [C.brown]: C.clay, [C.navy]: C.blue, [C.skin]: C.sand };
  for (let y = Math.round(fy - R * 0.8); y < fb.h; y++) for (let x = Math.round(fx - R - 20); x < fx + R + 20; x++) {
    if (x < 0 || x >= fb.w || y < 0) continue;
    const d = Math.hypot(x - fx, (y - fy + 4) * 1.6) / R; if (d >= 1) continue;
    const i = y * fb.w + x, c = fb.d[i], b = bayer(x, y), f = 1 - d;
    if (b < f * f * 1.3 && warm2[c] !== undefined) fb.d[i] = warm2[c];
    else if (b < f * 1.2 && warm1[c] !== undefined) fb.d[i] = warm1[c];
  }
}
