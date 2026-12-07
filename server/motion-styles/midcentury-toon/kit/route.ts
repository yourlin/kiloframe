// 俯视平面图 + 真实路线：把一个真实过程（清扫路线、浇水范围、配送路线）一区一拍地画出来，
// 拉远一看就是一块原子时代的印花布。路线按"势流"绕开障碍物，流线不相交。
import {
  PAL, Ctx, Pt, shape, plane, ink, ellipse, rrect, spline, move, star, sparkle, text, dashed, subpath, pointAt, plen,
  kidney, boomerang, clamp, lerp, seg, eio, back, TAU, FONT, shade,
} from "./toon";
import { Theme, THEME } from "./manual";

export type PlanItem = {
  shape: "sofa" | "boomerang" | "chair" | "plant" | "table" | "kidney" | "bed" | "round";
  x: number; y: number; s: number; rot?: number; color: string; accent?: string;
};
export type PlanZone = { name: string; x0: number; x1: number; color: string; checks?: boolean };
/** 平面图（设计坐标）：y0～y1 是房间上下边，zones 从左到右相邻，dock 是起点 */
export type Plan = {
  y0: number; y1: number; dock: Pt; zones: PlanZone[];
  rug?: { x: number; y: number; rx: number; ry: number; color: string };
  items: PlanItem[];
};
type Obs = { cx: number; cy: number; rx: number; ry: number };
export type Route = { pts: Pt[]; tot: number; M: Record<string, number>; decor: { x: number; y: number; kind: "star" | "dot"; idx: number; u: number }[]; homeFrom: number };

function obstacles(P: Plan): Obs[] {
  const m = 30;
  return P.items.map((it) => {
    if (it.shape === "sofa" || it.shape === "kidney") return { cx: it.x, cy: it.y, rx: it.s * 1.05 + m, ry: it.s * 0.52 + m };
    if (it.shape === "boomerang") return { cx: it.x, cy: it.y, rx: it.s * 1.02 + m, ry: it.s * 0.55 + m };
    if (it.shape === "chair") return { cx: it.x, cy: it.y, rx: 70 * it.s + m, ry: 66 * it.s + m };
    if (it.shape === "bed") return { cx: it.x, cy: it.y, rx: it.s + m, ry: it.s * 0.6 + m };
    if (it.shape === "table") return { cx: it.x, cy: it.y, rx: it.s * 1.72 + m, ry: it.s * 1.72 + m };
    return { cx: it.x, cy: it.y, rx: (it.s || 60) + m, ry: (it.s || 60) + m };
  });
}
/** 势流流线：高度 y0 的一条水平通道绕开每个椭圆障碍，不会穿进去 */
export function laneY(x: number, y0: number, obs: Obs[]) {
  let y = y0;
  for (const o of obs) {
    const X = (x - o.cx) / o.rx, Y0 = (y0 - o.cy) / o.ry;
    if (Math.abs(X) > 5 || Math.abs(Y0) > 3) continue;
    const sg = Y0 >= 0 ? 1 : -1, a = Math.abs(Y0);
    const f = (Y: number) => Y - Y / (X * X + Y * Y) - a;
    let lo = Math.sqrt(Math.max(0, 1 - X * X)) + 1e-4, hi = a + 2;
    if (f(lo) > 0) lo = 1e-4;
    for (let i = 0; i < 40; i++) { const mm = (lo + hi) / 2; if (f(mm) > 0) hi = mm; else lo = mm; }
    y += ((sg * (lo + hi)) / 2 - Y0) * o.ry;
  }
  return y;
}
const CACHE = new WeakMap<Plan, Route>();
/** 生成路线：每个区先沿墙走一圈，再自下而上往返（弓字形），每个掉头处一个小卷；最后沿虚线回到起点 */
export function buildRoute(P: Plan): Route {
  const hit = CACHE.get(P);
  if (hit) return hit;
  const obs = obstacles(P), pts: Pt[] = [], marks: Record<string, number> = {}, decor: Omit<Route["decor"][number], "u">[] = [];
  const Z = P.zones, y0 = P.y0, y1 = P.y1, ins = 34, door = (P.y0 + P.y1) / 2;
  const push = (p: Pt) => pts.push(p);
  const last = () => pts[pts.length - 1];
  const lineTo = (x: number, y: number, n = 12) => { const a = last(); for (let i = 1; i <= n; i++) push([lerp(a[0], x, i / n), lerp(a[1], y, i / n)]); };
  const cum = () => plen(pts);
  push([P.dock[0], P.dock[1] - 44]);
  Z.forEach((z, zi) => {
    const L = z.x0 + ins, R = z.x1 - ins, Tp = y0 + ins, Bt = y1 - ins;
    if (zi === 0) lineTo(P.dock[0], Bt, 6); else lineTo(L, door, 10);
    const start = last().slice() as Pt;
    const perim: Pt[] = zi === 0 ? [[L, Bt], [L, Tp], [R, Tp], [R, Bt], [start[0] + 30, Bt]] : [[L, Bt], [R, Bt], [R, Tp], [L, Tp], [L, door - 30]];
    perim.forEach(([x, y]) => lineTo(x, y, Math.max(1, Math.ceil(Math.hypot(x - last()[0], y - last()[1]) / 10))));
    marks["perim" + zi] = cum();
    const narrow = z.x1 - z.x0 < 400, S = 82, n = narrow ? 0 : Math.max(3, Math.floor((Bt - Tp - 60) / S) | 1);
    const gap = (Bt - Tp - 60) / Math.max(1, n - 1);
    let first = true;
    if (narrow) {
      const xa = L + (R - L) * 0.33, xb = L + (R - L) * 0.67, i0 = pts.length;
      lineTo(xa, door, 8); lineTo(xa, Tp + 44, 40);
      const cy = Tp + 44, r = (xb - xa) / 2;
      for (let j = 1; j <= 10; j++) { const a = Math.PI + (j / 10) * Math.PI; push([xa + r + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9]); }
      const ap = last();
      for (let j = 1; j <= 20; j++) { const ph = (j / 20) * TAU; push([ap[0] - 11 + 11 * Math.cos(ph), ap[1] + 11 * Math.sin(ph)]); }
      lineTo(xb, Bt - 44, 50);
      for (let y = Tp + 110; y < Bt - 60; y += 120) decor.push({ x: (xa + xb) / 2, y, kind: ((y / 120) | 0) % 2 ? "star" : "dot", idx: i0 + 8 + Math.round(((y - Tp) / (Bt - Tp)) * 40) });
    }
    for (let k = 0; k < n; k++) {
      const yk = Bt - 30 - k * gap, dir = k % 2 ? -1 : 1, xa = dir > 0 ? L + 40 : R - 40, xb = dir > 0 ? R - 40 : L + 40;
      const N = Math.ceil(Math.abs(xb - xa) / 8), lane: Pt[] = [];
      for (let i = 0; i <= N; i++) { const x = lerp(xa, xb, i / N); lane.push([x, clamp(laneY(x, yk, obs), Tp + 14, Bt - 14)]); }
      if (first) { if (zi > 0) lineTo(L, lane[0][1], 20); lineTo(lane[0][0], lane[0][1], 8); first = false; }
      const l0 = pts.length;
      lane.forEach((p) => push(p));
      if (k < n - 1) for (let x = L + 70 + (k % 2) * 64; x < R - 50; x += 128) {
        const yy = laneY(x, yk - gap / 2, obs);
        if (obs.some((o) => ((x - o.cx) / o.rx) ** 2 + ((yy - o.cy) / o.ry) ** 2 < 1.25)) continue;
        decor.push({ x, y: yy, kind: (((x / 128) | 0) + k) % 2 ? "star" : "dot", idx: l0 + Math.round((dir > 0 ? x - xa : xa - x) / 8) });
      }
      if (k < n - 1) {
        const [ex, ey] = last(), ny = clamp(laneY(ex, yk - gap, obs), Tp + 14, Bt - 14), r = Math.min((ey - ny) / 2, 34), ox = ex + dir * r, my = (ey + ny) / 2;
        for (let j = 1; j <= 8; j++) { const th = ((j / 8) * Math.PI) / 2; push([ex + dir * r * Math.sin(th), ey - r + r * Math.cos(th)]); }
        lineTo(ox, my, 4);
        for (let j = 1; j <= 20; j++) { const ph = (j / 20) * TAU; push([ox + dir * 12 - dir * 12 * Math.cos(ph), my - 12 * Math.sin(ph)]); }
        lineTo(ox, ny + r, 4);
        for (let j = 1; j <= 8; j++) { const th = ((j / 8) * Math.PI) / 2; push([ex + dir * r * Math.cos(th), ny + r - r * Math.sin(th)]); }
      }
    }
    marks["zone" + zi] = cum();
    if (zi < Z.length - 1) { const e = last(); lineTo(R, e[1], 6); lineTo(R + 10, door, 12); lineTo(z.x1 + ins, door, 8); }
  });
  const homeFrom = pts.length - 1;
  { const zl = Z[Z.length - 1], e = last(); lineTo(e[0], y0 + ins, 6); lineTo(zl.x0 + ins, y0 + ins, 30); lineTo(zl.x0 + ins, door, 20); }
  lineTo(Z[Z.length - 1].x0 + 30, door, 20);
  lineTo(Z[0].x1 - 50, door, 20);
  lineTo(Z[0].x1 - 50, y1 - 62, 30);
  lineTo(P.dock[0], y1 - 62, 50);
  lineTo(P.dock[0], P.dock[1] - 44, 10);
  const tot = cum(), cumArr = [0];
  for (let i = 1; i < pts.length; i++) cumArr.push(cumArr[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const M: Record<string, number> = {};
  for (const k in marks) M[k] = marks[k] / tot;
  M.homeStart = cumArr[homeFrom] / tot;
  const route: Route = { pts, tot, M, decor: decor.map((d) => ({ ...d, u: cumArr[Math.min(d.idx, cumArr.length - 1)] / tot })), homeFrom };
  CACHE.set(P, route);
  return route;
}
/**
 * 路线进度 0～1：一区一拍。start 起先沿第一区墙走（到 perimEnd 秒），每个区在 zoneTimes[i] 起 0.6～0.75 秒内画完，
 * homeAt～homeEnd 虚线回家。时间都是镜头内秒数。
 */
export function routeProgress(route: Route, t: number, k: { start: number; perimEnd: number; zoneTimes: number[]; homeAt: number; homeEnd: number }) {
  const M = route.M, keys: [number, number][] = [[k.start, 0], [k.perimEnd, M.perim0]];
  k.zoneTimes.forEach((st, z) => {
    const en = st + (z === 0 ? 0.75 : 0.6);
    if (z > 0) keys.push([st, M["zone" + (z - 1)]]);
    keys.push([en, M["zone" + z]]);
  });
  keys.push([k.homeAt, M.homeStart], [k.homeEnd, 1]);
  if (t <= keys[0][0]) return 0;
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const [ta, pa] = keys[i - 1], [tb, pb] = keys[i]; return lerp(pa, pb, eio(seg(t, ta, tb))); }
  return 1;
}
/** 家具：形状 + 下右 12 px 的纸色投影（50% 透明） */
export function drawItem(ctx: Ctx, it: PlanItem, theme: Theme = THEME) {
  const cut = (pts: Pt[], fill: string, seed: number, sh: string = PAL.paperDD) => shape(ctx, pts, { fill, line: 4.2, seed, grain: 0.3, shade: [{ pts: move(pts, 12, 12), color: sh, alpha: 0.5 }] });
  const acc = it.accent || PAL.mustard;
  if (it.shape === "sofa") {
    cut(kidney(it.x, it.y, it.s, it.rot || 0), it.color, 233);
    [-0.55, -0.18, 0.18, 0.55].forEach((f, i) => shape(ctx, ellipse(it.x + f * it.s * 1.35, it.y - it.s * 0.02 + Math.abs(f) * 10, it.s * 0.2, it.s * 0.14, 20), { fill: acc, line: 3, seed: 234 + i, grain: 0.25 }));
  } else if (it.shape === "boomerang") cut(boomerang(it.x, it.y, it.s, it.rot || 0), it.color, 232, PAL.brown);
  else if (it.shape === "chair") {
    cut(spline([[it.x - 64, it.y - 58], [it.x + 64, it.y - 64], [it.x + 72, it.y + 58], [it.x - 58, it.y + 66]], true, 6), it.color, 240);
    shape(ctx, spline([[it.x - 36, it.y - 30], [it.x + 40, it.y - 34], [it.x + 44, it.y + 32], [it.x - 30, it.y + 38]], true, 6), { fill: acc, line: 3, seed: 241, grain: 0.25 });
  } else if (it.shape === "plant") {
    star(ctx, it.x, it.y, it.s, { n: 9, inner: 0.35, fill: it.color, line: 3.5, rot: 0.2 });
    shape(ctx, ellipse(it.x, it.y, it.s * 0.33, it.s * 0.33, 16), { fill: PAL.brown, line: 3, seed: 243 });
  } else if (it.shape === "table") {
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + 0.785; shape(ctx, ellipse(it.x + Math.cos(a) * it.s * 1.35, it.y + Math.sin(a) * it.s * 1.35, it.s * 0.36, it.s * 0.36, 24), { fill: acc, line: 3.5, seed: 251 + i, grain: 0.3 }); }
    cut(ellipse(it.x, it.y, it.s, it.s, 56), it.color, 250);
    sparkle(ctx, it.x, it.y, it.s * 0.3, { fill: theme.accent });
  } else if (it.shape === "kidney") {
    cut(kidney(it.x, it.y, it.s, it.rot || 0), it.color, 261, shade(it.color, 0.25));
    if (it.accent) ink(ctx, kidney(it.x, it.y, it.s * 0.75, it.rot || 0), 3, { closed: true, color: it.accent, seed: 262, breaks: 0.4 });
  } else if (it.shape === "bed") {
    cut(ellipse(it.x, it.y, it.s, it.s * 0.6, 40), it.color, 263, shade(it.color, 0.25));
    for (let i = 0; i < 9; i++) { const a = i * 2.4, r = it.s * 0.55 * Math.sqrt((i + 0.5) / 9); star(ctx, it.x + Math.cos(a) * r, it.y + Math.sin(a) * r * 0.6, 14, { n: 5, inner: 0.45, fill: i % 2 ? PAL.white : acc, off: [0, 0] }); }
  } else cut(ellipse(it.x, it.y, it.s || 60, it.s || 60, 40), it.color || PAL.white, 260);
}
/**
 * 画平面图和画到 prog 的路线：区块色面（错位 6/4）、地毯、断续的粗墙线和门洞、强调色路线（错位 5/4）上叠细墨线、
 * 路线走过后弹出的星和点、家具、起点座。drawMover 在路线头部画移动的东西（传入位置和朝向）。返回路线头部。
 */
export function drawPlan(ctx: Ctx, P: Plan, prog: number, drawMover?: (x: number, y: number, ang: number) => void, theme: Theme = THEME) {
  const y0 = P.y0, y1 = P.y1, Z = P.zones, x0 = Z[0].x0, x1 = Z[Z.length - 1].x1;
  Z.forEach((z, i) => {
    plane(ctx, rrect(z.x0 + (i ? 4 : 0), y0, z.x1 - z.x0 - (i < Z.length - 1 ? 4 : 0), y1 - y0, 22), z.color, { off: [6, 4] });
    if (z.checks) {
      ctx.save(); ctx.beginPath(); ctx.rect(z.x0 + 10, y0 + 4, z.x1 - z.x0 - 14, y1 - y0 - 8); ctx.clip(); ctx.globalAlpha = 0.2; ctx.fillStyle = PAL.white;
      for (let a = 0; a < 40; a++) for (let b = 0; b < 40; b++) if ((a + b) % 2 === 0) ctx.fillRect(z.x0 + 10 + a * 44, y0 + 4 + b * 44, 44, 44);
      ctx.restore();
    }
  });
  if (P.rug) {
    shape(ctx, ellipse(P.rug.x, P.rug.y, P.rug.rx, P.rug.ry, 64), { fill: P.rug.color, line: 0, seed: 230, grain: 0.3, alpha: 0.8 });
    ink(ctx, ellipse(P.rug.x, P.rug.y, P.rug.rx - 34, P.rug.ry - 26, 64), 3, { closed: true, seed: 231, color: shade(P.rug.color, 0.35), breaks: 0.45 });
  }
  const door = (y0 + y1) / 2;
  ink(ctx, [[x0 - 10, y0 - 10], [x1 + 10, y0 - 10]], 7, { breaks: 0.18, seed: 201 });
  ink(ctx, [[x0 - 10, y1 + 10], [x1 + 10, y1 + 10]], 7, { breaks: 0.18, seed: 202 });
  ink(ctx, [[x0 - 10, y0 - 10], [x0 - 10, y1 + 10]], 7, { breaks: 0.15, seed: 203 });
  ink(ctx, [[x1 + 10, y0 - 10], [x1 + 10, y1 + 10]], 7, { breaks: 0.15, seed: 204 });
  Z.slice(1).forEach((z, i) => { ink(ctx, [[z.x0, y0 - 6], [z.x0, door - 150]], 6, { seed: 205 + i }); ink(ctx, [[z.x0, door + 150], [z.x0, y1 + 6]], 6, { seed: 207 + i }); });
  const R = buildRoute(P), cut = Math.min(prog, R.M.homeStart), drawn = subpath(R.pts, cut);
  ink(ctx, move(drawn, 5, 4), 9, { color: theme.accent, taper: false, wob: 0.1, seed: 210 });
  ink(ctx, drawn, 2.6, { color: theme.ink, taper: false, wob: 0.25, seed: 211, breaks: 0.05 });
  if (prog > R.M.homeStart) { const home = R.pts.slice(R.homeFrom); dashed(ctx, home, 4, 6, 14, 0, theme.ink, (prog - R.M.homeStart) / (1 - R.M.homeStart)); }
  for (const d of R.decor) {
    if (d.u > prog) continue;
    const k = back(clamp(((prog - d.u) * R.tot) / 120), 2.2);
    if (d.kind === "star") sparkle(ctx, d.x, d.y, 17 * k, { fill: theme.ink });
    else shape(ctx, ellipse(d.x, d.y, 8 * k, 8 * k, 12), { fill: PAL.mustard, line: 0, grain: 0.1, off: [2, 2] });
  }
  P.items.forEach((it) => drawItem(ctx, it, theme));
  ctx.save(); ctx.translate(P.dock[0], P.dock[1]);
  shape(ctx, rrect(-70, -36, 140, 40, 10), { fill: PAL.white, line: 4, seed: 220 });
  shape(ctx, rrect(-42, -28, 84, 16, 6), { fill: theme.product, line: 3, seed: 221 });
  ctx.restore();
  const h = pointAt(R.pts, Math.max(0.0008, prog));
  if (drawMover) drawMover(h.x, h.y, prog >= 0.999 ? -Math.PI / 2 : h.a);
  return h;
}
/** 区名：区块下方 54 px，字距 6，弹出 */
export function zoneLabel(ctx: Ctx, P: Plan, i: number, k: number, theme: Theme = THEME) {
  if (k <= 0) return;
  const z = P.zones[i];
  ctx.save(); ctx.translate((z.x0 + z.x1) / 2, P.y1 + 58); ctx.scale(k, k);
  text(ctx, z.name, 0, 0, { font: FONT.sans(26, 700), fill: theme.ink, track: 6, align: "center", maxW: z.x1 - z.x0 - 20 });
  ctx.restore();
}
