// 说明书语法：镜头（"台架"）、色面场景、圆形放大框、编号徽章、细节标签、步骤标题、字幕卡、
// 以及几种转场（穿过徽章的圆形转场、按钮圆形转场、色块翻页、收圆）。
import {
  PAL, Ctx, Pt, shape, plane, ink, ellipse, rect, rrect, star, sparkle, text, fit, measure, dashed, back, eo, seg, clamp, lerp,
  twos, pop, tint, shade, TAU, FONT, rays,
} from "./toon";
import { SAFE, safeCenterX } from "../../slate/captions";

/** 一支片子的配色：纸、墨、强调色（星、子弹、箭头头）、产品色（全片不变） */
export type Theme = { paper: string; ink: string; accent: string; product: string; productD: string };
export const THEME: Theme = { paper: PAL.paper, ink: PAL.ink, accent: PAL.coral, product: PAL.teal, productD: PAL.tealD };
/** 场景底色轮换（产品色、强调色以外的颜色） */
export const GROUNDS = [PAL.blue, PAL.mustard, PAL.avocado, PAL.pink, PAL.plum] as const;

// ---------- 节拍 ----------
/** 132 BPM 的节拍格：BEAT ≈ 0.4545 秒，BAR = 4 拍。动作落在拍点上 */
export const beatGrid = (bpm = 132) => ({ BEAT: 60 / bpm, BAR: (60 / bpm) * 4, b: (n: number) => (n * 60) / bpm });

// ---------- 镜头：台架，只推、拉、横移、摇，不手持 ----------
export type Cam = { cx: number; cy: number; z: number; r?: number };
/** 进入镜头坐标（用完 ctx.restore()）。c.cx/c.cy 是画面中心对准的世界点 */
export function cam(ctx: Ctx, W: number, H: number, c: Cam) {
  ctx.translate(W / 2, H / 2); ctx.scale(c.z, c.z); ctx.rotate(c.r || 0); ctx.translate(-c.cx, -c.cy);
}
/** 世界点 → 画面点 */
export const w2s = (x: number, y: number, c: Cam, W: number, H: number): Pt => {
  const dx = x - c.cx, dy = y - c.cy, co = Math.cos(c.r || 0), si = Math.sin(c.r || 0);
  return [W / 2 + c.z * (co * dx - si * dy), H / 2 + c.z * (si * dx + co * dy)];
};

// ---------- 场景：一块色面 + 一条地面带 + 一条有缺口的地平线 ----------
export function bg(ctx: Ctx, col: string) { ctx.fillStyle = col; ctx.fillRect(-6000, -6000, 14000, 14000); }
/** 地面带（底色压暗 16%）+ 断续地平线 */
export function floor(ctx: Ctx, col: string, y: number, x0 = -2000, x1 = 4000) {
  plane(ctx, rect(x0, y, x1 - x0, 3000), shade(col, 0.16), { grain: 0.3 });
  ink(ctx, [[x0 + 2100, y], [x1 - 2100, y + 2]], 4, { breaks: 0.3, seed: 801 });
}
/** 墙：比底色亮 45% 的色板 + 墙角线 + 踢脚板 */
export function wall(ctx: Ctx, col: string, x: number, floorY: number, theme: Theme = THEME) {
  plane(ctx, rect(x, -2000, 3000, floorY + 2000), tint(col, 0.45), { grain: 0.25 });
  ink(ctx, [[x, -400], [x, floorY]], 5, { seed: 802 });
  shape(ctx, rect(x, floorY - 30, 3000, 30), { fill: theme.paper, line: 3.5, seed: 803, grain: 0.2 });
}

// ---------- 圆形放大框（画中画特写 + 虚线引线） ----------
/**
 * t0 开始 0.32 秒回弹弹出。inner 在圆心为原点的坐标里画特写（按原尺寸画，不要把世界放大，否则墨线会变粗）。
 * leader：引线指向的画面点（虚线流动，末端一个墨点）。
 */
export function callout(ctx: Ctx, t: number, t0: number, cx: number, cy: number, r: number, inner: (g: Ctx) => void, bgc: string, leader?: Pt | null, theme: Theme = THEME) {
  const k = back(seg(t, t0, t0 + 0.32), 1.5);
  if (k <= 0) return;
  const R = r * k;
  if (leader) {
    const a = Math.atan2(leader[1] - cy, leader[0] - cx);
    dashed(ctx, [[cx + Math.cos(a) * (R + 14), cy + Math.sin(a) * (R + 14)], leader], 4, 14, 10, -t * 40, theme.ink, clamp(k));
    shape(ctx, ellipse(leader[0], leader[1], 9, 9, 12), { fill: theme.ink, line: 0, off: [0, 0], grain: 0 });
  }
  shape(ctx, ellipse(cx, cy, R + 16, R + 16, 72), { fill: theme.paper, line: 4.5, seed: 720, grain: 0.15, breaks: 0.05 });
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
  ctx.fillStyle = bgc; ctx.fillRect(cx - R, cy - R, 2 * R, 2 * R);
  ctx.translate(cx, cy); ctx.scale(k, k); inner(ctx); ctx.restore();
  ink(ctx, ellipse(cx, cy, R, R, 72), 4, { closed: true, seed: 721, breaks: 0.1 });
}

// ---------- 编号徽章（盖章，盖在要离开的主体上，下一步从它穿过去） ----------
/** tStamp 起 0.24 秒带过冲盖下（转 0.4 弧度回正）：白色 16 角锯齿外圈 + 色盘 + 双版粗数字 */
export function medallionStamp(ctx: Ctx, t: number, tStamp: number, x: number, y: number, num: number | string, color: string, r = 104, theme: Theme = THEME) {
  const k = pop(t, tStamp, 0.24);
  if (k <= 0) return;
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k); ctx.rotate((1 - k) * 0.4);
  star(ctx, 0, 0, r * 1.2, { n: 16, inner: 0.84, fill: PAL.white, off: [0, 0], rot: 0.2 });
  shape(ctx, ellipse(0, 0, r, r, 64), { fill: color, line: 5, seed: 730, grain: 0.3 });
  text(ctx, String(num), 0, r * 0.38, { font: FONT.num(r * 1.05), fill: theme.ink, plate: PAL.white, off: [5, 5], align: "center" });
  ctx.restore();
}
/** 海报/清单上的徽章：外圈锯齿 + 色盘 + 图标（drawIcon 在徽章中心画）+ 左上角墨色小号码 */
export function posterMedallion(ctx: Ctx, num: number | string, cx: number, cy: number, R: number, k: number, color: string, drawIcon?: (g: Ctx, size: number) => void, theme: Theme = THEME) {
  if (k <= 0) return;
  ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
  star(ctx, 0, 0, R * 1.18, { n: 16, inner: 0.84, fill: PAL.white, off: [0, 0], rot: 0.2, grain: 0.1 });
  shape(ctx, ellipse(0, 0, R, R, 64), { fill: color, line: 4.5, seed: 300, grain: 0.35 });
  if (drawIcon) { ctx.save(); ctx.translate(0, 6); drawIcon(ctx, R * 1.25); ctx.restore(); }
  shape(ctx, ellipse(-R * 0.74, -R * 0.74, R * 0.3, R * 0.3, 30), { fill: theme.ink, line: 0, seed: 310, grain: 0.1, off: [0, 0] });
  text(ctx, String(num), -R * 0.74, -R * 0.74 + R * 0.14, { font: FONT.num(R * 0.4), fill: theme.paper, align: "center" });
  ctx.restore();
}

// ---------- 细节标签（纸卡 + 强调色星，在动作拍点上弹出） ----------
export type TagOpts = { px?: number; maxW?: number; align?: "left" | "center" | "right"; theme?: Theme };
/** 返回卡片外框（没出现时返回 null），方便在旁边放图标 */
export function tag(ctx: Ctx, t: number, t0: number, str: string, x: number, y: number, o: TagOpts = {}) {
  const theme = o.theme || THEME;
  const k = pop(t, t0);
  if (k <= 0) return null;
  const f = fit(ctx, str, (p) => FONT.sans(p), o.px || 36, o.maxW || 620, 2, 24);
  const w = Math.max(...f.lines.map((l) => measure(ctx, l, f.font))) + 96, h = 30 + f.lines.length * f.px * 1.2;
  const X = o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
  ctx.save(); ctx.translate(X + w / 2, y + h / 2); ctx.scale(k, k); ctx.translate(-(X + w / 2), -(y + h / 2));
  shape(ctx, rrect(X, y, w, h, 14), { fill: theme.paper, line: 3.6, seed: 710, grain: 0.15, off: [6, 5] });
  star(ctx, X + 38, y + h / 2, 17, { n: 8, inner: 0.42, fill: theme.accent, off: [0, 0], rot: t * 0.6 });
  f.lines.forEach((l, i) => text(ctx, l, X + 66, y + 15 + f.px * 0.92 + i * f.px * 1.2, { font: f.font, fill: theme.ink }));
  ctx.restore();
  return { x: X, y, w, h };
}

// ---------- 步骤标题（墨色圆 + 纸色数字 + "第 n 步 / 共 N 步" + 带奶白色版的粗标题），在双帧上滑入 ----------
export type StepHeaderOpts = { total?: number; small?: string; x?: number; y?: number; theme?: Theme; maxW?: number };
/** t0 起 0.05～0.4 秒从左滑入 520 px（easeOutCubic，按 12 fps 取样）。num 是字符串时（比如"贴士"）画成强调色星章 */
export function stepHeader(ctx: Ctx, t: number, t0: number, title: string, num: number | string, o: StepHeaderOpts = {}) {
  const theme = o.theme || THEME;
  const k = eo(seg(twos(t), t0 + 0.05, t0 + 0.4));
  if (k <= 0) return;
  const X = o.x ?? 74, Y = o.y ?? 78;
  ctx.save(); ctx.translate(X - 74 - (1 - k) * 520, Y - 78);
  shape(ctx, ellipse(128, 132, 54, 54, 40), { fill: theme.ink, line: 0, seed: 700, grain: 0.1, off: [0, 0] });
  if (typeof num === "number") text(ctx, String(num), 128, 154, { font: FONT.num(60), fill: theme.paper, align: "center" });
  else { star(ctx, 128, 132, 40, { n: 12, inner: 0.6, fill: theme.accent, off: [0, 0] }); text(ctx, num, 128, 141, { font: FONT.slab(24), fill: PAL.white, align: "center", maxW: 70 }); }
  const small = o.small ?? (typeof num === "number" && o.total ? `第 ${num} 步 · 共 ${o.total} 步` : "");
  if (small) text(ctx, small, 206, 104, { font: FONT.sans(26, 700), fill: theme.ink, track: 6 });
  const f = fit(ctx, title, (p) => FONT.slab(p), 72, o.maxW ?? 1100, 1, 40);
  text(ctx, f.lines[0], 204, small ? 180 : 160, { font: f.font, fill: theme.ink, plate: PAL.white, off: [4, 4] });
  ctx.restore();
}

// ---------- 字幕卡 ----------
/**
 * 纸色圆角卡 + 细墨边（色版错开 5px）+ 两端转动的小星，约 40 px 正文字，底部居中。
 * a 是出现进度（0～1，带 10 px 上浮）；w 不给时按文字宽度 + 120。返回卡片高度。
 */
export function captionCard(ctx: Ctx, W: number, H: number, str: string, a: number, t: number, theme: Theme = THEME, w?: number) {
  if (a <= 0) return;
  // Short-video safe zone: SAFE is in frame pixels, this canvas draws in design pixels (frame / k)
  const k = ctx.canvas.width / W, zoned = SAFE.left + SAFE.right > 0, cap = zoned ? W - (SAFE.left + SAFE.right) / k - 24 : Infinity;
  const f = fit(ctx, str, (p) => FONT.sans(p), 42, Math.min(1280, W - 260, cap - 120), 1, 30);
  const cx = zoned ? safeCenterX(W * k) / k : W / 2, h = 78;
  const cw = Math.min(w ?? measure(ctx, f.lines[0], f.font) + 120, cap), x = cx - cw / 2;
  const y = Math.min(H - 60 - h, SAFE.bottom ? H - SAFE.bottom / k - 24 - h : Infinity);
  ctx.save(); ctx.globalAlpha *= a; ctx.translate(0, (1 - a) * 10);
  shape(ctx, rrect(x, y, cw, h, 12), { fill: theme.paper, line: 3.2, seed: 901, grain: 0.15, breaks: 0.08, off: [5, 5] });
  star(ctx, x + 30, y + h / 2, 14, { n: 8, inner: 0.4, fill: theme.accent, off: [0, 0], rot: t * 0.8 });
  star(ctx, x + cw - 30, y + h / 2, 14, { n: 8, inner: 0.4, fill: theme.accent, off: [0, 0], rot: -t * 0.8 });
  if (str) text(ctx, f.lines[0], cx, y + h / 2 + f.px * 0.36, { font: f.font, fill: theme.ink, align: "center" });
  ctx.restore();
}

// ---------- 墨色胶囊标签（"三步装好"、行动号召） ----------
export function pill(ctx: Ctx, str: string, x: number, y: number, px = 32, theme: Theme = THEME, align: "left" | "center" = "left") {
  const font = FONT.sans(px, 700), w = measure(ctx, str, font, 7) + 46, h = px * 1.8;
  const X = align === "center" ? x - w / 2 : x;
  shape(ctx, rrect(X, y - h * 0.69, w, h, h / 2), { fill: theme.ink, line: 0, grain: 0.1, off: [0, 0] });
  text(ctx, str, X + 23, y + px * 0.03, { font, fill: theme.paper, track: 7 });
  return { x: X, w, h };
}

// ---------- 放射光芒亮相（底色提亮 35% 的 30 条楔形，半透明，慢转） ----------
export function sunburst(ctx: Ctx, cx: number, cy: number, r: number, ground: string, t: number, o: { n?: number; alpha?: number; speed?: number } = {}) {
  rays(ctx, cx, cy, o.n ?? 30, r, tint(ground, 0.35), { rot: t * (o.speed ?? 0.06), alpha: o.alpha ?? 0.55 });
}
/** 一圈弹出的原子星（亮相、"好了"）：k 0～1 */
export function sparkleRing(ctx: Ctx, cx: number, cy: number, r: number, k: number, t: number, theme: Theme = THEME, n = 6) {
  for (let i = 0; i < n; i++) {
    const a = -2.05 + i * 0.44 + Math.sin(t * 1.3 + i) * 0.03, rr = r + 90 + (i % 2) * 50, kk = back(clamp(k * 1.4 - i * 0.07));
    sparkle(ctx, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, (26 + (i % 3) * 12) * kk, { fill: i % 2 ? theme.accent : PAL.white });
  }
}

// ---------- 转场 ----------
/**
 * 穿过徽章的圆形转场：圆从 focus（徽章位置，半径 r0）长到盖满画面并移到中心，圆外是上一场、圆内是下一场，圆边一条 7 px 墨线；
 * 前半程徽章数字放大淡出。k 用 eio(seg(t, 切点 - 0.5 拍, 切点 + 0.4 拍))。
 * drawPrev 画上一场停在切点前的画面（局部时间钳在切点之前），可以返回徽章的画面位置（返回了就用它代替 focus）；
 * drawNext 画下一场（钳在切点之后）。
 */
export function irisThrough(ctx: Ctx, W: number, H: number, k: number, focus: Pt, drawPrev: () => Pt | void, drawNext: () => void, o: { r0?: number; num?: number | string; theme?: Theme } = {}) {
  const theme = o.theme || THEME, r0 = o.r0 ?? 104;
  ctx.save(); const fp = drawPrev() || focus; ctx.restore();
  const cx = lerp(fp[0], W / 2, k), cy = lerp(fp[1], H / 2, k), r = lerp(r0, Math.hypot(W, H) / 2 + 150, k * k);
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip(); drawNext(); ctx.restore();
  ink(ctx, ellipse(cx, cy, r, r, 90), 7, { closed: true, seed: 960 });
  if (o.num !== undefined && k < 0.5) {
    ctx.save(); ctx.globalAlpha = 1 - k * 2; ctx.translate(cx, cy); ctx.scale(1 + k * 3, 1 + k * 3);
    text(ctx, String(o.num), 0, r0 * 0.38, { font: FONT.num(r0 * 1.05), fill: theme.ink, plate: PAL.white, off: [5, 5], align: "center" });
    ctx.restore();
  }
}
/** 色块翻页：from "right" 侧推（0.3 秒），"bottom" 自下而上（0.2 秒），推进边一条 6 px 墨线。k 用 eio */
export function wipeBlock(ctx: Ctx, W: number, H: number, k: number, from: "right" | "bottom" | "left", drawPrev: () => void, drawNext: () => void) {
  ctx.save(); drawPrev(); ctx.restore();
  ctx.save(); ctx.beginPath();
  if (from === "right") ctx.rect(W * (1 - k), 0, W, H); else if (from === "left") ctx.rect(0, 0, W * k, H); else ctx.rect(0, H * (1 - k), W, H);
  ctx.clip(); drawNext(); ctx.restore();
  if (from === "right") ink(ctx, [[W * (1 - k), -10], [W * (1 - k), H + 10]], 6, { seed: 962 });
  else if (from === "left") ink(ctx, [[W * k, -10], [W * k, H + 10]], 6, { seed: 964 });
  else ink(ctx, [[-10, H * (1 - k)], [W + 10, H * (1 - k)]], 6, { seed: 963 });
}
/** 收圆（经典卡通结尾）：墨色从四周收到 (cx,cy) 一个半径 70 的圆，圆边一条纸色墨线。k 0～1 用 eio，约 1.2 拍 */
export function irisOut(ctx: Ctx, W: number, H: number, k: number, cx: number, cy: number, theme: Theme = THEME) {
  const r = lerp(Math.hypot(W, H) + 100, 70, k);
  ctx.save(); ctx.fillStyle = theme.ink; ctx.beginPath(); ctx.rect(-10, -10, W + 20, H + 20); ctx.arc(cx, cy, r, 0, TAU, true); ctx.fill(); ctx.restore();
  ink(ctx, ellipse(cx, cy, r, r, 80), 5, { closed: true, color: theme.paper, seed: 950 });
}

// ---------- 动作小件 ----------
/** 信号环：从 a 飞到 b 的三道弧（强调色粗弧 + 墨线），k 0～1 */
export function signalRings(ctx: Ctx, a: Pt, b: Pt, k: number, theme: Theme = THEME) {
  if (k <= 0 || k >= 1) return;
  const cx = lerp(a[0], b[0], k), cy = lerp(a[1], b[1], k) - Math.sin(k * Math.PI) * 80, sc = 1 + k * 0.6;
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  for (let j = 0; j < 3; j++) {
    const rr = (34 + j * 30) * sc;
    const arc = ellipse(cx - Math.cos(ang) * 60, cy - Math.sin(ang) * 60, rr, rr, 22, ang - 0.75, ang + 0.75);
    ink(ctx, arc.map(([x, y]) => [x + 4, y + 3] as Pt), 13, { seed: 840 + j, color: theme.accent, taper: false });
    ink(ctx, arc, 4, { seed: 845 + j, color: theme.ink, taper: false });
  }
}
/** 点按涟漪：在 p 处 0.3 秒扩散淡出的强调色圆 */
export function tapRipple(ctx: Ctx, p: Pt, k: number, theme: Theme = THEME) {
  if (k <= 0 || k >= 1) return;
  ink(ctx, ellipse(p[0], p[1], 20 + k * 60, 20 + k * 60, 30), 4, { closed: true, color: theme.accent, alpha: 1 - k, seed: 870 });
}
/** 按住进度环：两拍内沿椭圆填满 */
export function holdRing(ctx: Ctx, p: Pt, rx: number, ry: number, k: number, theme: Theme = THEME) {
  if (k <= 0) return;
  ink(ctx, ellipse(p[0], p[1], rx, ry, 60), 6, { closed: true, color: shade(theme.productD, 0.2), alpha: 0.35, seed: 880, taper: false });
  ink(ctx, ellipse(p[0], p[1], rx, ry, 60, -Math.PI / 2, -Math.PI / 2 + TAU * k), 12, { color: theme.accent, taper: false, seed: 881 });
}
/** 推到位的冲击线（三道短墨线），k 0～1 */
export function impactLines(ctx: Ctx, x: number, y: number, k: number, dir = 1) {
  if (k <= 0 || k >= 1) return;
  for (let i = 0; i < 3; i++) ink(ctx, [[x, y - 50 + i * 50], [x + dir * (30 * k + 10), y - 60 + i * 50 - 10 * k]], 4, { seed: 813 + i });
}
