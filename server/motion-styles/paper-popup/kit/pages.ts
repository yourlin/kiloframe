// 书页美术：背景页（sky，立起的封板内侧）和地面页（ground，下半页）。每张 2048×1396 的画布，按 key 缓存。
import { cv, paperFill, grain, smoothOpen } from './paper';
import { mulberry, TAU } from './motion';
import { BOOK, FONT } from './theme';

export const PW = 2048, PH = Math.round((2048 * BOOK.D) / BOOK.W);
/** 米 → 页面像素：gx(x) 左右，gz(z) 书脊 → 读者，sy(y) 背景页从下往上 */
export const gx = (xm: number) => (xm / BOOK.W + 0.5) * PW;
export const gz = (zm: number) => (zm / BOOK.D) * PH;
export const sy = (ym: number) => (1 - ym / BOOK.D) * PH;

type Painter = (x: CanvasRenderingContext2D, W: number, H: number) => void;
const cache = new Map<string, HTMLCanvasElement>();
/** 自己画一张书页：key 相同就复用（画一次） */
export function paintPage(key: string, fn: Painter, grainA = 0.7): HTMLCanvasElement {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = cv(PW, PH), x = c.getContext('2d');
  fn(x, PW, PH);
  x.save(); x.globalAlpha = grainA; x.fillStyle = x.createPattern(grain(), 'repeat'); x.fillRect(0, 0, PW, PH); x.restore();
  cache.set(key, c);
  return c;
}

// ---------- 画页面的小工具 ----------
export function grad(x: CanvasRenderingContext2D, stops: [number, string][]) { const g = x.createLinearGradient(0, 0, 0, PH); stops.forEach(([o, c]) => g.addColorStop(o, c)); x.fillStyle = g; x.fillRect(0, 0, PW, PH); }
export function softClouds(x: CanvasRenderingContext2D, seed: number, col = 'rgba(255,255,255,.55)', n = 7, y0 = .1, y1 = .55) {
  const R = mulberry(seed);
  for (let i = 0; i < n; i++) { const cx = R() * PW, cy = PH * (y0 + R() * (y1 - y0)), w = 180 + R() * 260; x.fillStyle = col; for (let k = 0; k < 5; k++) { x.beginPath(); x.ellipse(cx + (k - 2) * w * .22, cy - Math.sin(k / 4 * Math.PI) * w * .12, w * .2, w * .13, 0, 0, TAU); x.fill(); } }
}
export function birds(x: CanvasRenderingContext2D, seed: number, n = 5) {
  const R = mulberry(seed); x.strokeStyle = 'rgba(60,70,90,.55)'; x.lineWidth = 5; x.lineCap = 'round';
  for (let i = 0; i < n; i++) { const px = PW * (.2 + R() * .6), py = PH * (.15 + R() * .25), s = 14 + R() * 10; x.beginPath(); x.moveTo(px - s, py); x.quadraticCurveTo(px - s * .4, py - s * .6, px, py); x.quadraticCurveTo(px + s * .4, py - s * .6, px + s, py); x.stroke(); }
}
export function dots(x: CanvasRenderingContext2D, seed: number, n: number, cols: string[], y0 = 0, y1 = PH, r0 = 5, r1 = 11) {
  const R = mulberry(seed);
  for (let i = 0; i < n; i++) { x.beginPath(); x.arc(R() * PW, y0 + R() * (y1 - y0), r0 + R() * (r1 - r0), 0, TAU); x.fillStyle = cols[(R() * cols.length) | 0]; x.fill(); }
}
/** 地面上的小路（页面像素坐标点列） */
export function pathStroke(x: CanvasRenderingContext2D, pts: number[][], w: number, col: string, edge?: string) {
  x.lineCap = 'round'; x.lineJoin = 'round';
  if (edge) { x.beginPath(); smoothOpen(x, pts); x.lineWidth = w + 14; x.strokeStyle = edge; x.stroke(); }
  x.beginPath(); smoothOpen(x, pts); x.lineWidth = w; x.strokeStyle = col; x.stroke();
}
export function stripes(x: CanvasRenderingContext2D, n = 9, a = .1) { for (let i = 0; i < n; i++) { x.fillStyle = i % 2 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * .5})`; x.fillRect(0, PH * i / n, PW, PH / n); } }
/** 铅笔线 */
export function pen(x: CanvasRenderingContext2D, fn: () => void, a = .5, w = 4) { x.save(); fn(); x.lineWidth = w; x.strokeStyle = `rgba(70,72,82,${a})`; x.lineCap = 'round'; x.stroke(); x.restore(); }

// ---------- 现成的页面（旧示范片的四个跨页） ----------
export const PAGES = {
  meadowSky: () => paintPage('meadowSky', (x) => { grad(x, [[0, '#7cc6ef'], [.7, '#c9ecf7'], [1, '#e8f7ee']]); softClouds(x, 3); birds(x, 4); }),
  meadowGround: () => paintPage('meadowGround', (x) => {
    grad(x, [[0, '#86c763'], [1, '#9fd57a']]); stripes(x, 10, .06);
    pathStroke(x, [[gx(-.13), gz(.09)], [gx(-.11), gz(.15)], [gx(-.02), gz(.17)], [gx(.03), gz(.22)], [gx(.0), gz(.3)]], 120, '#ecd49a', '#d6b877');
    dots(x, 5, 160, ['#ffffff', '#ffe066', '#ff9ec1'], 0, PH, 5, 10);
  }),
  forestSky: () => paintPage('forestSky', (x) => {
    grad(x, [[0, '#a8e0cf'], [.75, '#e3f5df'], [1, '#f2f7df']]);
    x.save(); x.globalCompositeOperation = 'lighter'; for (let i = 0; i < 5; i++) { x.beginPath(); const x0 = PW * (.1 + i * .2); x.moveTo(x0, 0); x.lineTo(x0 + 140, 0); x.lineTo(x0 + 420, PH); x.lineTo(x0 + 220, PH); x.closePath(); x.fillStyle = 'rgba(255,255,230,.10)'; x.fill(); } x.restore();
    const R = mulberry(8); x.fillStyle = '#b6ddc6';
    for (let i = 0; i < 26; i++) { const px = R() * PW, h = PH * (.35 + R() * .3), w = 60 + R() * 60; x.beginPath(); x.moveTo(px, PH - h); x.lineTo(px + w, PH); x.lineTo(px - w, PH); x.closePath(); x.fill(); }
  }),
  forestGround: () => paintPage('forestGround', (x) => {
    grad(x, [[0, '#4f8f46'], [1, '#62a653']]); stripes(x, 8, .05);
    pathStroke(x, [[gx(-.25), gz(.15)], [gx(-.1), gz(.16)], [gx(.05), gz(.14)], [gx(.25), gz(.155)]], 150, '#c9a877', '#a8875a');
    dots(x, 9, 220, ['#e8a33a', '#c9612e', '#f2c14e', '#7a4a2a'], 0, PH, 6, 12);
  }),
  seaSky: () => paintPage('seaSky', (x) => {
    grad(x, [[0, '#4fb3ea'], [.8, '#bfe9fa'], [1, '#e6f8fb']]);
    const g = x.createRadialGradient(PW * .75, PH * .3, 0, PW * .75, PH * .3, 500); g.addColorStop(0, 'rgba(255,250,210,.9)'); g.addColorStop(1, 'rgba(255,250,210,0)'); x.fillStyle = g; x.fillRect(0, 0, PW, PH);
    x.beginPath(); x.arc(PW * .75, PH * .3, 90, 0, TAU); x.fillStyle = '#fff4c2'; x.fill();
    softClouds(x, 12, 'rgba(255,255,255,.7)', 6, .12, .5); birds(x, 13, 4);
  }),
  nightSky: () => paintPage('nightSky', (x) => {
    grad(x, [[0, '#131d44'], [.7, '#2d3f7a'], [1, '#4a5a94']]);
    const R = mulberry(21); for (let i = 0; i < 260; i++) { x.beginPath(); x.arc(R() * PW, R() * PH * .85, .8 + R() * 2.6, 0, TAU); x.fillStyle = `rgba(255,248,220,${.3 + R() * .6})`; x.fill(); }
    x.save(); x.globalAlpha = .12; x.fillStyle = '#c8d4ff'; x.beginPath(); x.ellipse(PW * .5, PH * .35, PW * .6, 90, -.25, 0, TAU); x.fill(); x.restore();
  }),
  seaGround: () => paintPage('seaGround', (x) => {
    grad(x, [[0, '#3a86cf'], [1, '#2e6fb3']]);
    const R = mulberry(31); x.strokeStyle = 'rgba(255,255,255,.3)'; x.lineWidth = 6; x.lineCap = 'round';
    for (let i = 0; i < 90; i++) { const px = R() * PW, py = R() * PH; x.beginPath(); x.moveTo(px, py); x.quadraticCurveTo(px + 30, py - 16, px + 60, py); x.stroke(); }
  }),
  /** 未完成的铅笔草稿页（背景）：可以写一行铅笔小字 */
  sketchSky: (note = '') => paintPage('sketchSky:' + note, (x) => {
    paperFill(x, PW, PH, '#f5eedc', 41, .05);
    pen(x, () => { x.beginPath(); x.arc(PW * .78, PH * .28, 110, -.3, Math.PI * 1.4); });
    pen(x, () => { x.beginPath(); x.arc(PW * .78, PH * .28, 112, Math.PI * 1.45, Math.PI * 1.6); }, .25);
    for (const [cx, cy, s] of [[.22, .22, 1], [.5, .14, .7]]) pen(x, () => { x.beginPath(); x.arc(PW * cx - 70 * s, PH * cy + 10, 50 * s, Math.PI, 0); x.arc(PW * cx, PH * cy - 20 * s, 70 * s, Math.PI * 1.1, -.1); x.arc(PW * cx + 80 * s, PH * cy + 10, 45 * s, Math.PI * 1.3, .2); }, .35);
    x.fillStyle = 'rgba(255,255,255,.35)'; for (let i = 0; i < 4; i++) { x.save(); x.translate(PW * (.3 + i * .15), PH * (.4 + (i % 2) * .15)); x.rotate(-.3); x.fillRect(-90, -24, 180, 48); x.restore(); }
    if (note) { x.font = `500 52px ${FONT}`; x.fillStyle = 'rgba(80,70,60,.55)'; x.textAlign = 'center'; x.fillText(note, PW * .5, PH * .62); }
  }),
  /** 铅笔草稿页（地面）：可以在近处印一行大字 */
  sketchGround: (word = '') => paintPage('sketchGround:' + word, (x) => {
    paperFill(x, PW, PH, '#f5eedc', 43, .05);
    pen(x, () => { x.beginPath(); x.moveTo(gx(-.24), gz(.13)); x.bezierCurveTo(gx(-.1), gz(.12), gx(-.06), gz(.18), gx(-.03), gz(.2)); }, .45);
    pen(x, () => { x.beginPath(); x.moveTo(gx(-.24), gz(.17)); x.bezierCurveTo(gx(-.12), gz(.16), gx(-.08), gz(.2), gx(-.06), gz(.215)); }, .3);
    if (word) {
      x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.fillStyle = '#2d241e';
      x.font = `700 200px ${FONT}`; x.fillText(word, PW * .5, gz(.262));
      x.strokeStyle = '#2d241e'; x.lineWidth = 4;
      x.beginPath(); x.moveTo(PW * .38, gz(.279)); x.bezierCurveTo(PW * .44, gz(.272), PW * .47, gz(.286), PW * .5, gz(.279)); x.bezierCurveTo(PW * .53, gz(.272), PW * .56, gz(.286), PW * .62, gz(.279)); x.stroke();
    }
  }),
  /** 素色纸页（单色 + 斑驳） */
  plain: (col = '#f3ead6', seed = 1) => paintPage(`plain:${col}:${seed}`, (x) => paperFill(x, PW, PH, col, seed, .06)),
};
