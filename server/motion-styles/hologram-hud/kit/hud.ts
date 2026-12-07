// 界面层：背景点阵、暗角、取景框、文字底板、目标框、引线、滚动数字、参数卡、芯片、热点标记、光柱、字幕、故障闪烁、速度线。
// 全部是 Canvas 2D 函数，确定性（只依赖参数）。颜色从 theme() 取；像素尺寸都乘 T.u（= min(宽,高)/1080）。
import { clamp, lerp, eo, hash, TAU } from "./ease";
import { FONT, Theme } from "./theme";
import type { Project } from "./holo";
import { SAFE, safeCenterX } from "../../slate/captions";

type Ctx = CanvasRenderingContext2D;
type Pt = number[];

/** 背景：暗场 + 主体后方微光 + 远景点阵（48px，按 px/py 视差平移） */
export function background(ctx: Ctx, T: Theme, o: { px?: number; py?: number; cx?: number; cy?: number; alpha?: number } = {}) {
  const { W, H, u } = T;
  ctx.fillStyle = T.bg0; ctx.fillRect(0, 0, W, H);
  const cx = o.cx ?? W * 0.5, cy = o.cy ?? H * 0.55, R = Math.max(W, H) * 0.62;
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R);
  g.addColorStop(0, T.bg1); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const step = 48 * u, a = o.alpha ?? 1;
  const px = (o.px || 0) * u, py = (o.py || 0) * u;
  ctx.fillStyle = T.dim(0.16 * a);
  const ox = ((px % step) + step) % step, oy = ((py % step) + step) % step;
  for (let y = -step + oy; y < H + step; y += step) for (let x = -step + ox; x < W + step; x += step) {
    const d = Math.hypot(x - cx, y - cy) / (Math.max(W, H) * 0.6);
    if (d > 1) continue;
    const s = ((1 - d) * 1.6 + 0.4) * u;
    ctx.fillRect(x - s / 2, y - s / 2, s, s);
  }
}

/** 暗角（默认 0.5） */
export function vignette(ctx: Ctx, T: Theme, k = 0.5) {
  const { W, H } = T;
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.72);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, `rgba(0,0,0,${k})`);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
}

/** 四角括号 */
export function corners(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, L: number) {
  ctx.beginPath();
  ctx.moveTo(x0, y0 + L); ctx.lineTo(x0, y0); ctx.lineTo(x0 + L, y0);
  ctx.moveTo(x1 - L, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + L);
  ctx.moveTo(x1, y1 - L); ctx.lineTo(x1, y1); ctx.lineTo(x1 - L, y1);
  ctx.moveTo(x0 + L, y1); ctx.lineTo(x0, y1); ctx.lineTo(x0, y1 - L);
  ctx.stroke();
}

/** 文字底板：深色半透明（默认 72%）+ 1px 细边框（28%）+ 四角 10px 短刻。文字永远放在底板上，不直接压在线框上 */
export function plate(ctx: Ctx, T: Theme, x: number, y: number, w: number, h: number, a = 1, o: { op?: number } = {}) {
  if (a <= 0 || w <= 0 || h <= 0) return;
  const u = T.u;
  ctx.save(); ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = T.plateFill((o.op ?? 0.72) * a); ctx.fillRect(x, y, w, h);
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = T.line(0.28 * a); ctx.lineWidth = u; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.strokeStyle = T.line(0.7 * a); ctx.lineWidth = 1.4 * u; corners(ctx, x, y, x + w, y + h, 10 * u);
  ctx.restore();
}

/** 取景框：四角（46px，离边 44px）+ 左右刻度尺（每 24px，每 5 个长，按 px 视差）+ 四角状态文字 */
export function chrome(ctx: Ctx, T: Theme, o: { alpha?: number; px?: number; tl?: string; tr?: string; bl?: string; br?: string } = {}) {
  const { W, H, u } = T;
  const a = o.alpha ?? 1, m = 44 * u, L = 46 * u, px = (o.px || 0) * u;
  if (a <= 0) return;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = T.line(0.55 * a); ctx.lineWidth = 1.5 * u;
  corners(ctx, m, m, W - m, H - m, L);
  ctx.strokeStyle = T.dim(0.45 * a); ctx.lineWidth = u;
  ctx.beginPath();
  const st = 24 * u, off = (((px * 1.4) % st) + st) % st;
  for (let y = 160 * u + off; y < H - 160 * u; y += st) {
    const big = Math.round((y - off) / st) % 5 === 0;
    ctx.moveTo(m + 8 * u, y); ctx.lineTo(m + (8 + (big ? 14 : 7)) * u, y);
    ctx.moveTo(W - m - 8 * u, y); ctx.lineTo(W - m - (8 + (big ? 14 : 7)) * u, y);
  }
  ctx.stroke();
  ctx.font = `${20 * u}px ${FONT.mono}`; ctx.textBaseline = "middle";
  ctx.fillStyle = T.line(0.75 * a);
  if (o.tl) { ctx.textAlign = "left"; ctx.fillText(o.tl, m + 22 * u, m + 26 * u); }
  if (o.tr) { ctx.textAlign = "right"; ctx.fillText(o.tr, W - m - 22 * u, m + 26 * u); }
  ctx.fillStyle = T.dim(0.7 * a);
  if (o.bl) { ctx.textAlign = "left"; ctx.fillText(o.bl, m + 22 * u, H - m - 22 * u); }
  if (o.br) { ctx.textAlign = "right"; ctx.fillText(o.br, W - m - 22 * u, H - m - 22 * u); }
  ctx.restore();
}

/**
 * 目标框。k：0 = 1.9 倍大、旋转 45°、很淡；1 = 贴合锁定（默认按三次缓出走）。
 * 标准用法：k = seg(t, 锁定时刻, 锁定时刻 + 0.22)，flash = 锁定后 3 帧（0.12 秒）内为 true，tag = "TGT 01 · LOCK"。
 */
export function targetBox(ctx: Ctx, T: Theme, bb: number[] | undefined, k: number,
  o: { pad?: number; lockK?: number; alpha?: number; flash?: boolean; tag?: string } = {}) {
  if (!bb || k <= 0) return;
  const u = T.u, pad = (o.pad ?? 26) * u;
  const x0 = bb[0] - pad, y0 = bb[1] - pad, x1 = bb[2] + pad, y1 = bb[3] + pad;
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const e = o.lockK ?? eo(k);
  const s = lerp(1.9, 1, e), rot = lerp(Math.PI / 4, 0, e);
  const hw = ((x1 - x0) / 2) * s, hh = ((y1 - y0) / 2) * s;
  const a = (o.alpha ?? 1) * clamp(k * 4);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(rot); ctx.globalCompositeOperation = "lighter";
  const L = Math.min(hw, hh) * 0.38 + 8 * u;
  ctx.strokeStyle = o.flash ? T.hi(a) : T.line(0.9 * a); ctx.lineWidth = (o.flash ? 3 : 2) * u;
  corners(ctx, -hw, -hh, hw, hh, L);
  const t10 = 10 * u;
  ctx.lineWidth = u; ctx.strokeStyle = T.line(0.5 * a);
  ctx.beginPath();
  ctx.moveTo(-t10, 0); ctx.lineTo(t10, 0); ctx.moveTo(0, -t10); ctx.lineTo(0, t10);
  ctx.moveTo(-hw, 0); ctx.lineTo(-hw + t10, 0); ctx.moveTo(hw, 0); ctx.lineTo(hw - t10, 0);
  ctx.moveTo(0, -hh); ctx.lineTo(0, -hh + t10); ctx.moveTo(0, hh); ctx.lineTo(0, hh - t10);
  ctx.stroke();
  ctx.restore();
  if (o.tag && e > 0.8) {
    const ta = a * clamp((e - 0.8) * 5);
    ctx.save(); ctx.globalCompositeOperation = "lighter";
    ctx.font = `600 ${19 * u}px ${FONT.ui}`; ctx.textBaseline = "bottom"; ctx.textAlign = "left";
    const tx = cx - hw, ty = cy - hh - 8 * u;
    const w = ctx.measureText(o.tag).width + 20 * u;
    ctx.fillStyle = o.flash ? T.hi(0.95 * ta) : T.line(0.9 * ta);
    ctx.fillRect(tx, ty - 26 * u, w, 26 * u);
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = T.bg0; ctx.fillText(o.tag, tx + 10 * u, ty - 3 * u);
    ctx.restore();
  }
}

/** 引线：锚点圈 → 斜线 → 水平线，prog 0~1 逐段画出（标准 0.5 秒）；pulse 0~1 锚点外扩一圈脉冲 */
export function leader(ctx: Ctx, T: Theme, from: Pt, elbow: Pt, to: Pt, prog: number, o: { alpha?: number; pulse?: number } = {}) {
  if (prog <= 0 || !from) return;
  const a = o.alpha ?? 1, u = T.u;
  const d1 = Math.hypot(elbow[0] - from[0], elbow[1] - from[1]), d2 = Math.hypot(to[0] - elbow[0], to[1] - elbow[1]);
  let L = (d1 + d2) * clamp(prog);
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = T.line(0.85 * a); ctx.lineWidth = 1.6 * u;
  ctx.beginPath(); ctx.moveTo(from[0], from[1]);
  if (L <= d1) ctx.lineTo(lerp(from[0], elbow[0], L / d1), lerp(from[1], elbow[1], L / d1));
  else { ctx.lineTo(elbow[0], elbow[1]); L -= d1; ctx.lineTo(lerp(elbow[0], to[0], L / d2), lerp(elbow[1], to[1], L / d2)); }
  ctx.stroke();
  const ra = clamp(prog * 5);
  ctx.beginPath(); ctx.arc(from[0], from[1], 9 * u * ra, 0, TAU); ctx.stroke();
  ctx.fillStyle = T.hi(a); ctx.beginPath(); ctx.arc(from[0], from[1], 3 * u, 0, TAU); ctx.fill();
  if (o.pulse) { ctx.strokeStyle = T.line(a * (1 - o.pulse)); ctx.beginPath(); ctx.arc(from[0], from[1], (9 + 26 * o.pulse) * u, 0, TAU); ctx.stroke(); }
  ctx.restore();
}

const GLY_D = "0123456789", GLY_A = "ABCDEFGHJKLMNPRSTUVWXYZ#%/<>=", GLY_C = "数据扫描锁定系统参数核心模块单元能量传感结构";
/**
 * 滚动文字：k 0~1，各字符从右往左依次锁定（第 i 个在 0.25 + 0.7·(从右数的位置) 锁定），没锁的显示乱码；
 * frame 决定乱码（每帧换一次）。数字的乱码用数字、字母用字母、汉字用汉字。空格和标点不滚
 */
export function rollText(str: string, k: number, frame: number, seed = 0) {
  if (k >= 1) return str;
  const chars = Array.from(str), n = chars.length;
  let out = "";
  for (let i = 0; i < n; i++) {
    const ch = chars[i];
    const lockAt = 0.25 + ((n - 1 - i) / Math.max(1, n)) * 0.7;
    if (k >= lockAt || /[\s.,·:：，。、\-/]/.test(ch)) { out += ch; continue; }
    if (k <= 0) { out += ch === " " ? " " : " "; continue; }
    const set = /\d/.test(ch) ? GLY_D : /[一-鿿]/.test(ch) ? GLY_C : GLY_A;
    out += set[Math.floor(hash(frame * 13.7 + i * 7.1 + seed) * set.length)];
  }
  return out;
}

/** 等宽排版：每个字符占 adv 宽（按 "0" 宽定），滚动时不抖；小数点画成方点（细字重的句点在辉光下像逗号）。返回总宽 */
export function monoText(ctx: Ctx, s: string, x: number, y: number, adv: number) {
  let cx = x;
  for (const ch of Array.from(s)) {
    const w = ctx.measureText(ch).width;
    const narrow = ch === "." || ch === "," || ch === " " || ch === ":";
    const a = narrow ? w * 1.1 : Math.max(adv, w);
    if (ch === ".") {
      const d = Math.max(3, ctx.measureText("0").width * 0.13);
      ctx.fillRect(cx + (a - d) / 2, y - d, d, d);
    } else ctx.fillText(ch, cx + (a - w) / 2, y);
    cx += a;
  }
  return cx - x;
}

/** 超宽时缩字号（先设好 letterSpacing 再调）。返回最后的字号 */
export function fitFont(ctx: Ctx, text: string, weight: number, size: number, family: string, maxW: number, minSize = 12) {
  let s = size; ctx.font = `${weight} ${s}px ${family}`;
  while (ctx.measureText(text).width > maxW && s > minSize) { s -= 1; ctx.font = `${weight} ${s}px ${family}`; }
  return s;
}

/** 自动换行：英文按词，中文按字（行首不放标点） */
export function wrap(ctx: Ctx, text: string, maxW: number) {
  const tokens = text.match(/[A-Za-z0-9.,'%+\-]+\s*|[一-鿿　-〿＀-￯]|\s+|./g) || [];
  const lines: string[] = []; let cur = "";
  for (const tk of tokens) {
    const t = cur + tk;
    if (ctx.measureText(t.trimEnd()).width > maxW && cur.trim()) {
      if (/^[，。、；：！？）》」]/.test(tk)) { cur = t; continue; }
      lines.push(cur.trimEnd()); cur = tk.trimStart();
    } else cur = t;
  }
  if (cur.trim()) lines.push(cur.trimEnd());
  return lines;
}

export type Spec = { label: string; value: string; unit?: string; detail?: string };

/**
 * 参数卡：顶线从左展开 + 亮短条 + 序号 + 标签（滚入）+ 大数值（滚动，锁定变强调色）+ 单位 + 进度条 + 细节。
 * st：reveal 0~1（框体，0.4 秒），roll 0~1（数值，0.5~1 秒），detail 0~1（0.6 秒），frame，flash（锁定那一帧闪白）。
 * o.w 卡宽（默认 460，乘 u），o.big 大数字字号（默认 132，乘 u）。返回 {w, h}
 */
export function specCard(ctx: Ctx, T: Theme, x: number, y: number, c: Spec,
  st: { reveal: number; roll: number; detail?: number; frame: number; flash?: boolean },
  o: { w?: number; big?: number; alpha?: number; index?: string } = {}) {
  const u = T.u, w = (o.w ?? 460) * u, a = o.alpha ?? 1, big = (o.big ?? 132) * u;
  if (st.reveal <= 0 || a <= 0) return { w, h: 0 };
  const r = eo(st.reveal);
  {
    ctx.save(); ctx.font = `500 ${25 * u}px ${FONT.ui}`;
    const dl = c.detail ? wrap(ctx, c.detail, w).length : 0; ctx.restore();
    const hh = 48 * u + big * 0.9 + 12 * u + (dl ? 36 * u + dl * 30 * u : 0) + 20 * u;
    plate(ctx, T, x - 22 * u, y - 20 * u, (w + 44 * u) * r, hh + 20 * u, a * clamp(st.reveal * 2));
  }
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = T.line(0.9 * a); ctx.lineWidth = 1.6 * u;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * r, y); ctx.stroke();
  ctx.fillStyle = T.line(0.9 * a); ctx.fillRect(x, y - 3 * u, 34 * u * r, 6 * u);
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  ctx.font = `${20 * u}px ${FONT.mono}`; ctx.fillStyle = T.dim(0.95 * a * r);
  ctx.fillText(o.index || "", x, y + 34 * u);
  const lab = (c.label || "").toUpperCase();
  ctx.letterSpacing = `${3 * u}px`;
  fitFont(ctx, lab, 600, 30 * u, FONT.ui, w - 60 * u, 18 * u);
  ctx.fillStyle = T.hi(0.95 * a * clamp(r * 2 - 0.6));
  ctx.fillText(rollText(lab, clamp(st.reveal * 1.6 - 0.2), st.frame, 3), x + 52 * u, y + 36 * u);
  ctx.letterSpacing = "0px";
  let h = 48 * u;
  if (st.roll > 0) {
    const val = String(c.value), unit = c.unit || "";
    const bs = fitFont(ctx, val, 300, big, FONT.ui, w - 110 * u, 60 * u);
    const adv = ctx.measureText("0").width * 1.02;
    const locked = st.roll >= 1;
    ctx.fillStyle = locked ? (st.flash ? T.hi(a) : T.acc(a)) : T.line(0.85 * a);
    const vw = monoText(ctx, rollText(val, st.roll, st.frame, 11), x - 4 * u, y + 48 * u + bs * 0.78, adv);
    ctx.font = `500 ${Math.round(bs * 0.3)}px ${FONT.ui}`; ctx.fillStyle = locked ? T.acc(0.9 * a) : T.line(0.6 * a);
    ctx.fillText(unit, x + vw + 10 * u, y + 48 * u + bs * 0.78);
    h = 48 * u + bs * 0.9;
    ctx.fillStyle = T.dim(0.35 * a); ctx.fillRect(x, y + h + 8 * u, w, 2 * u);
    ctx.fillStyle = locked ? T.acc(0.9 * a) : T.line(0.9 * a); ctx.fillRect(x, y + h + 8 * u, w * clamp(st.roll), 2 * u);
    h += 12 * u;
  }
  if (c.detail && (st.detail ?? 0) > 0) {
    ctx.font = `500 ${25 * u}px ${FONT.ui}`; ctx.fillStyle = T.line(0.8 * a * clamp((st.detail ?? 0) * 2));
    const lines = wrap(ctx, c.detail, w);
    lines.forEach((ln, i) => ctx.fillText(rollText(ln, clamp((st.detail ?? 0) * 1.5 - i * 0.2), st.frame, 21 + i), x, y + h + 36 * u + i * 30 * u));
    h += 36 * u + lines.length * 30 * u;
  }
  ctx.restore();
  return { w, h };
}

/** 参数芯片：停靠在侧栏一直留到落版（序号 + 标签 + 强调色数值 + 单位 + 细节）。o.w 宽（默认 360，乘 u）。返回高度 */
export function chip(ctx: Ctx, T: Theme, x: number, y: number, c: Spec, a = 1, o: { w?: number; index?: string } = {}) {
  if (a <= 0) return 0;
  const u = T.u, w = (o.w ?? 360) * u;
  plate(ctx, T, x - 16 * u, y - 16 * u, w + 32 * u, ((c.detail ? 72 : 44) + 28) * u, a);
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = T.line(0.5 * a); ctx.lineWidth = u;
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.stroke();
  ctx.fillStyle = T.line(0.9 * a); ctx.fillRect(x, y - 2 * u, 14 * u, 4 * u);
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  ctx.font = `${18 * u}px ${FONT.mono}`; ctx.fillStyle = T.dim(0.9 * a); ctx.fillText(o.index || "", x, y + 30 * u);
  const lab = (c.label || "").toUpperCase();
  ctx.letterSpacing = `${2 * u}px`; fitFont(ctx, lab, 600, 21 * u, FONT.ui, w - 170 * u, 13 * u);
  ctx.fillStyle = T.line(0.95 * a); ctx.fillText(lab, x + 40 * u, y + 30 * u); ctx.letterSpacing = "0px";
  ctx.textAlign = "right";
  const un = c.unit || "";
  ctx.font = `500 ${18 * u}px ${FONT.ui}`; const uw = ctx.measureText(un).width;
  ctx.fillStyle = T.acc(0.95 * a); ctx.fillText(un, x + w, y + 32 * u);
  ctx.font = `300 ${42 * u}px ${FONT.ui}`; ctx.textAlign = "left";
  const val = String(c.value), vw = ctx.measureText(val).width;
  squareDotText(ctx, val, x + w - uw - 6 * u - vw, y + 34 * u);
  if (c.detail) {
    fitFont(ctx, c.detail, 500, 20 * u, FONT.ui, w - 40 * u, 13 * u);
    ctx.fillStyle = T.line(0.72 * a); ctx.fillText(c.detail, x + 40 * u, y + 62 * u);
  }
  ctx.restore();
  return (c.detail ? 72 : 44) * u;
}
function squareDotText(ctx: Ctx, s: string, x: number, y: number) {
  let cx = x;
  for (const ch of Array.from(s)) {
    const w = ctx.measureText(ch).width;
    if (ch === ".") { const d = Math.max(3, ctx.measureText("0").width * 0.13); ctx.fillRect(cx + (w - d) / 2, y - d, d, d); }
    else ctx.fillText(ch, cx, y);
    cx += w;
  }
}

/** 热点标记（落版）：钉在零件上的编号圈 + 十字刻 + 编号牌（dir 1 右、-1 左），pulse 0~1 外扩一圈 */
export function marker(ctx: Ctx, T: Theme, p: Pt | undefined, label: string, a = 1, pulse = 0, dir = 1) {
  if (!p || a <= 0) return;
  const u = T.u;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  const r = 17 * u;
  ctx.strokeStyle = T.hi(0.95 * a); ctx.lineWidth = 2 * u;
  ctx.beginPath(); ctx.arc(p[0], p[1], r, 0, TAU); ctx.stroke();
  ctx.lineWidth = 1.4 * u; ctx.beginPath();
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.moveTo(p[0] + dx * (r - 6 * u), p[1] + dy * (r - 6 * u)); ctx.lineTo(p[0] + dx * (r + 6 * u), p[1] + dy * (r + 6 * u)); }
  ctx.stroke();
  ctx.fillStyle = T.hi(a); ctx.beginPath(); ctx.arc(p[0], p[1], 4 * u, 0, TAU); ctx.fill();
  if (pulse > 0) { ctx.strokeStyle = T.line(0.8 * a * (1 - pulse)); ctx.beginPath(); ctx.arc(p[0], p[1], r + 36 * u * pulse, 0, TAU); ctx.stroke(); }
  ctx.font = `600 ${22 * u}px ${FONT.ui}`; ctx.textBaseline = "middle";
  const tw = ctx.measureText(label).width + 18 * u, gap = r + 12 * u, bx = dir > 0 ? p[0] + gap : p[0] - gap - tw;
  ctx.strokeStyle = T.hi(0.9 * a); ctx.beginPath(); ctx.moveTo(p[0] + dir * (r + 6 * u), p[1]); ctx.lineTo(dir > 0 ? bx : bx + tw, p[1]); ctx.stroke();
  ctx.globalCompositeOperation = "source-over";
  ctx.fillStyle = T.plateFill(0.88 * a); ctx.fillRect(bx, p[1] - 15 * u, tw, 30 * u);
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = T.line(0.9 * a); ctx.lineWidth = 1.2 * u; ctx.strokeRect(bx, p[1] - 15 * u, tw, 30 * u);
  ctx.fillStyle = T.hi(a); ctx.textAlign = "left"; ctx.fillText(label, bx + 9 * u, p[1] + u);
  ctx.restore();
}

/**
 * 投影光柱：从投影台升起的光锥（一条路径三个子路径，nonzero 填充，不会出现暗楔和双亮缝）+ 26 条竖向光纹 + 70 粒上升光尘。
 * project 用 holo.draw 返回的 info.project（转台时自己包一层转台旋转）。a 透明度，t 秒
 */
export function beam(ctx: Ctx, T: Theme, project: Project, a: number, t: number, o: { r0?: number; r1?: number; y1?: number; c?: number[] } = {}) {
  if (a <= 0) return;
  const u = T.u;
  const r0 = o.r0 ?? 1.05, r1 = o.r1 ?? 0.9, y1 = o.y1 ?? 1.25, c = o.c || [0, 0, 0];
  const p = new Float32Array(3);
  const bot: number[][] = [], top: number[][] = [];
  for (let i = 0; i < 96; i++) {
    const th = (i / 96) * TAU;
    project(c[0] + Math.cos(th) * r0, 0, c[2] + Math.sin(th) * r0, p); bot.push([p[0], p[1]]);
    project(c[0] + Math.cos(th) * r1, y1, c[2] + Math.sin(th) * r1, p); top.push([p[0], p[1]]);
  }
  const ext = (arr: number[][]) => { let l = 0, r = 0; arr.forEach((q, i) => { if (q[0] < arr[l][0]) l = i; if (q[0] > arr[r][0]) r = i; }); return [l, r]; };
  const [bl, br] = ext(bot), [tl, trr] = ext(top);
  const L0 = bot[bl][0], R0 = bot[br][0], L1 = top[tl][0], R1 = top[trr][0];
  const yb = Math.max(...bot.map((q) => q[1])), yt = Math.min(...top.map((q) => q[1]));
  project(c[0], 0, c[2], p); const ym = p[1]; project(c[0], y1, c[2], p); const yT = p[1];
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  const g = ctx.createLinearGradient(0, yb, 0, yt);
  g.addColorStop(0, T.line(0.1 * a)); g.addColorStop(0.45, T.line(0.04 * a)); g.addColorStop(1, T.line(0));
  ctx.fillStyle = g;
  ctx.beginPath();
  const poly = (arr: number[][]) => { arr.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.closePath(); };
  const cw = (arr: number[][]) => {
    let s = 0;
    for (let i = 0; i < arr.length; i++) { const p0 = arr[i], p1 = arr[(i + 1) % arr.length]; s += p0[0] * p1[1] - p1[0] * p0[1]; }
    return s > 0 ? arr : arr.slice().reverse();
  };
  poly(cw(bot)); poly(cw(top)); poly(cw([[L0, bot[bl][1]], [L1, top[tl][1]], [R1, top[trr][1]], [R0, bot[br][1]]]));
  ctx.fill("nonzero");
  ctx.lineWidth = u;
  for (let i = 0; i < 26; i++) {
    const s = (i + 0.5) / 26, w = 0.5 + 0.5 * Math.sin(i * 12.9898 + t * 1.3);
    ctx.strokeStyle = T.line(0.05 * a * w);
    ctx.beginPath(); ctx.moveTo(L0 + (R0 - L0) * s, ym + (yb - ym) * Math.sin(s * Math.PI)); ctx.lineTo(L1 + (R1 - L1) * s, yT); ctx.stroke();
  }
  for (let i = 0; i < 70; i++) {
    const h1 = hash(i * 3.7), h2 = hash(i * 9.1), h3 = hash(i * 1.3);
    const life = (t * (0.12 + 0.1 * h3) + h1) % 1;
    const th = h2 * TAU, rr = r0 * (0.3 + 0.7 * hash(i * 5.3)) * (1 - life * 0.15);
    project(c[0] + Math.cos(th) * rr, life * y1, c[2] + Math.sin(th) * rr, p);
    ctx.fillStyle = T.hi(Math.sin(life * Math.PI) * a * 0.8); ctx.fillRect(p[0] - u, p[1] - u, 2 * u, 2 * u);
  }
  ctx.restore();
}

/** 字幕（画布版）：深底板 + 两只斜角括号 + 4 根随语音跳的声纹条 + 近白字，底部居中。React 镜头里优先用 <HoloCaptions> */
export function subtitle(ctx: Ctx, T: Theme, text: string, a: number, o: { y?: number; x?: number; maxW?: number; t?: number } = {}) {
  if (!text || a <= 0) return;
  const { W, H, u } = T;
  ctx.save();
  const y = o.y ?? H - Math.max(118 * u, SAFE.bottom ? SAFE.bottom + 36 * u : 0), maxW = o.maxW ?? Math.min(1180 * u, W - 220 * u, SAFE.left + SAFE.right ? W - SAFE.left - SAFE.right - 24 * u - 86 * u : Infinity);
  ctx.font = `500 ${38 * u}px ${FONT.ui}`;
  const lines = wrap(ctx, text, maxW);
  const tw = Math.max(...lines.map((l) => ctx.measureText(l).width));
  const x = (o.x ?? safeCenterX(W)) - tw / 2, lh = 46 * u, h = lines.length * lh;
  ctx.fillStyle = T.plateFill(0.62 * a);
  ctx.fillRect(x - 58 * u, y - h - 18 * u, tw + 86 * u, h + 30 * u);
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = T.line(0.55 * a); ctx.lineWidth = 1.2 * u;
  ctx.beginPath();
  ctx.moveTo(x - 58 * u, y - h - 6 * u); ctx.lineTo(x - 58 * u, y - h - 18 * u); ctx.lineTo(x - 46 * u, y - h - 18 * u);
  ctx.moveTo(x + tw + 16 * u, y + 12 * u); ctx.lineTo(x + tw + 28 * u, y + 12 * u); ctx.lineTo(x + tw + 28 * u, y);
  ctx.stroke();
  ctx.fillStyle = T.line(0.9 * a);
  for (let i = 0; i < 4; i++) { const hh = (6 + 14 * Math.abs(Math.sin((o.t || 0) * 9 + i * 1.7))) * u; ctx.fillRect(x - 42 * u + i * 7 * u, y - h / 2 - 3 * u - hh / 2, 3 * u, hh); }
  ctx.fillStyle = T.hi(0.96 * a); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  lines.forEach((l, i) => ctx.fillText(l, x, y - h + (i + 1) * lh - 10 * u));
  ctx.restore();
}

const glitchTmp: Record<string, HTMLCanvasElement> = {};
/** 故障闪烁：9 条横向切片错位 + 色偏。整片最多一次、3 帧（amt 1 → 0），放在最大的变化上 */
export function glitch(ctx: Ctx, T: Theme, amt: number, seed: number) {
  if (amt <= 0) return;
  const { W, H, u } = T, key = `${W}x${H}`;
  const tmp = glitchTmp[key] || (glitchTmp[key] = Object.assign(document.createElement("canvas"), { width: W, height: H }));
  const g = tmp.getContext("2d")!; g.clearRect(0, 0, W, H); g.drawImage(ctx.canvas, 0, 0);
  for (let i = 0; i < 9; i++) {
    const y = Math.floor(hash(seed + i * 3.1) * H), h = (6 + Math.floor(hash(seed + i * 5.7) * 60)) * u, dx = (hash(seed + i * 9.3) - 0.5) * 120 * amt * u;
    ctx.drawImage(tmp, 0, y, W, h, dx, y, W, h);
  }
  ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.globalAlpha = 0.35 * amt;
  ctx.drawImage(tmp, 8 * amt * u, 0); ctx.restore();
}

/** 甩镜速度线：28 条横向细线，k 0~1（甩镜中段最强） */
export function streaks(ctx: Ctx, T: Theme, k: number, seed = 1) {
  if (k <= 0) return;
  const { W, H, u } = T;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  for (let i = 0; i < 28; i++) {
    const y = (Math.sin(i * 91.7 + seed) * 0.5 + 0.5) * H, len = (200 + 600 * Math.abs(Math.sin(i * 13.1))) * u, x = (Math.sin(i * 7.9 + seed * 3) * 0.5 + 0.5) * W;
    ctx.fillStyle = T.line(0.22 * k); ctx.fillRect(x - len / 2, y, len, 1.4 * u);
  }
  ctx.restore();
}

/**
 * 标题块（产品名像数值一样滚入）：大字产品名（300 细体、宽字距）→ 细线 → 型号 · 类别（等宽）→ 标语。
 * st：roll 0~1（产品名，0.5 秒），sub 0~1（细线和型号），tag 0~1（标语）。o.size 产品名字号（默认 176，乘 u）
 */
export function titleBlock(ctx: Ctx, T: Theme, x: number, y: number,
  c: { product: string; code?: string; tagline?: string },
  st: { roll: number; sub: number; tag: number; frame: number }, a = 1, o: { size?: number; maxW?: number } = {}) {
  if (a <= 0) return;
  const u = T.u, maxW = (o.maxW ?? 420) * u;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  const cjk = /[一-鿿]/.test(c.product);
  ctx.letterSpacing = `${(cjk ? 10 : 26) * u}px`;
  fitFont(ctx, c.product, 300, (o.size ?? 176) * u, FONT.ui, maxW * 1.6, 60 * u);
  ctx.fillStyle = T.hi(a);
  ctx.fillText(rollText(c.product, st.roll, st.frame, 5), x - 6 * u, y);
  ctx.letterSpacing = "0px";
  ctx.fillStyle = T.line(0.9 * a); ctx.fillRect(x, y + 26 * u, 360 * u * eo(st.sub), 2 * u);
  if (c.code) {
    ctx.font = `${22 * u}px ${FONT.mono}`; ctx.fillStyle = T.line(0.9 * a * st.sub);
    ctx.fillText(rollText(c.code.toUpperCase(), st.sub * 1.3, st.frame, 9), x, y + 62 * u);
  }
  if (c.tagline && st.tag > 0) {
    fitFont(ctx, c.tagline, 500, 36 * u, FONT.ui, maxW, 20 * u);
    ctx.fillStyle = T.hi(0.85 * a * st.tag);
    wrap(ctx, c.tagline, maxW).forEach((l, i) => ctx.fillText(l, x, y + 114 * u + i * 40 * u));
  }
  ctx.restore();
}
