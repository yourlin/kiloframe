// 角色共用部件：派饼眼、眉、嘴、白手套、大圆头鞋、橡皮管四肢、蒸汽、速度线、烟团、星星、汗滴，以及走/跑的腿位。
// 坐标都是当前矩阵下的局部坐标，y 向下为正。尺寸按"杯子高约 280"的角色写。
import { P } from "./theme";
import { TAU, clamp } from "./lib";
import { Toon, Pt, arc, ell, noodle, quad, ribbon, spline } from "./toon";

const D2R = Math.PI / 180;

export type EyeType = "open" | "wide" | "happy" | "squeeze" | "shut";
export type EyeOpts = {
  type?: EyeType;
  /** 视线 −1..1 */
  lx?: number; ly?: number;
  /** 上眼皮 0..1（0 睁开，1 闭上），lidTilt 眼皮倾斜 */
  lid?: number; lidTilt?: number;
  /** 眼皮颜色 = 身体颜色 */
  lidCol?: string;
  /** squeeze 叉眼的方向 ±1 */
  side?: number;
  /** 线宽倍数，默认 .85 */
  lwk?: number;
};
/** 派饼眼：白眼眶 + 大黑瞳孔（≈ 64% × 74%），朝右上切掉一块楔形 */
export function pieEye(T: Toon, cx: number, cy: number, rx: number, ry: number, o: EyeOpts = {}) {
  const type = o.type || "open", lw = T.lw * (o.lwk ?? 0.85);
  if (type === "happy") { T.line(arc(cx, cy + ry * 0.35, rx * 0.95, ry * 0.55, Math.PI * 1.08, Math.PI * 1.92, 14), lw * 1.25); return; }
  if (type === "shut") { T.line(arc(cx, cy - ry * 0.15, rx * 0.95, ry * 0.4, Math.PI * 0.1, Math.PI * 0.9, 12), lw * 1.2); return; }
  if (type === "squeeze") { const s = o.side ?? 1; T.line([[cx - rx * s, cy - ry * 0.6], [cx + rx * 0.8 * s, cy], [cx - rx * s, cy + ry * 0.6]], lw * 1.35); return; }
  const big = type === "wide" ? 1.18 : 1, eR = rx * big, eY = ry * big;
  const lx = clamp(o.lx ?? 0, -1, 1), ly = clamp(o.ly ?? 0, -1, 1);
  const pr = type === "wide" ? 0.42 : 0.64, pry = type === "wide" ? 0.48 : 0.74;
  const pcx = cx + lx * eR * (1 - pr) * 0.95, pcy = cy + ly * eY * (1 - pry) * 0.9 + eY * 0.05;
  const lid = o.lid ?? 0, tilt = o.lidTilt ?? 0;
  T.shape(ell(cx, cy, eR, eY, 40), {
    fill: P.white, lw, shade: () => {
      const w0 = -100 * D2R, w1 = -40 * D2R, prx = eR * pr, pr2 = eY * pry, pts: Pt[] = [];
      const apx = pcx + Math.cos((w0 + w1) / 2) * prx * 0.16, apy = pcy + Math.sin((w0 + w1) / 2) * pr2 * 0.16;
      for (let i = 0; i <= 28; i++) { const a = w1 + (i / 28) * (TAU - (w1 - w0)); pts.push([pcx + Math.cos(a) * prx, pcy + Math.sin(a) * pr2]); }
      pts.push([apx, apy]);
      T.fillLocal(pts, P.ink);
      if (lid) { const yl = cy - eY + lid * 2 * eY; T.fillLocal([[cx - eR * 1.2, cy - eY * 1.3], [cx + eR * 1.2, cy - eY * 1.3], [cx + eR * 1.2, yl + tilt * eR], [cx - eR * 1.2, yl - tilt * eR]], o.lidCol || P.white); }
    },
  });
  if (lid) {
    const yl = cy - eY + lid * 2 * eY, hw = Math.sqrt(Math.max(0, 1 - Math.pow((yl - cy) / eY, 2))) * eR;
    if (hw > 2) T.line([[cx - hw, yl - tilt * hw], [cx + hw, yl + tilt * hw]], lw * 1.05);
  }
}

export type BrowType = "up" | "sad" | "angry" | "flat";
/** 眉：side = −1 左眼 / +1 右眼；inner（靠鼻梁的一端）决定情绪：sad 内端高，angry 内端低 */
export function brow(T: Toon, cx: number, cy: number, w: number, type: BrowType, side = 1) {
  const s = side, lw = T.lw * 1.15, ix = cx - s * w * 0.5, ox = cx + s * w * 0.5;
  if (type === "up") T.line(arc(cx, cy + w * 0.5, w * 0.55, w * 0.4, Math.PI * 1.15, Math.PI * 1.85, 10), lw);
  else if (type === "sad") T.line(quad([ix, cy - w * 0.36], [cx, cy - w * 0.14], [ox, cy + w * 0.06]), lw);
  else if (type === "angry") T.line(quad([ix, cy + w * 0.14], [cx, cy - w * 0.06], [ox, cy - w * 0.3]), lw);
  else T.line([[cx - w * 0.45, cy], [cx + w * 0.45, cy]], lw);
}

export type MouthType = "smile" | "grin" | "beam" | "open" | "o" | "frown" | "flat" | "wavy" | "pucker" | "bleh" | "yawn";
/** 嘴：smile 带脸颊小勾；grin/beam 露白牙；open 大 U；o 惊讶；wavy 害怕；pucker 苦；bleh 吐舌；yawn 哈欠 */
export function mouth(T: Toon, cx: number, cy: number, w: number, type: MouthType = "smile", o: { open?: number } = {}) {
  const lw = T.lw * 0.95, h = w * (o.open ?? 0.6);
  if (type === "smile") {
    T.line(quad([cx - w / 2, cy - w * 0.08], [cx, cy + w * 0.32], [cx + w / 2, cy - w * 0.08]), lw * 1.1);
    T.line(arc(cx - w / 2 - 2, cy - w * 0.08, w * 0.09, w * 0.09, Math.PI * 0.6, Math.PI * 1.4, 6), lw * 0.8);
    T.line(arc(cx + w / 2 + 2, cy - w * 0.08, w * 0.09, w * 0.09, -Math.PI * 0.4, Math.PI * 0.4, 6), lw * 0.8);
    return;
  }
  if (type === "frown") { T.line(quad([cx - w / 2, cy + w * 0.12], [cx, cy - w * 0.22], [cx + w / 2, cy + w * 0.12]), lw * 1.1); return; }
  if (type === "flat") { T.line([[cx - w * 0.4, cy], [cx + w * 0.4, cy + 2]], lw * 1.1); return; }
  if (type === "pucker") {
    T.line(spline([[cx - w * 0.28, cy], [cx - w * 0.14, cy - w * 0.1], [cx, cy + w * 0.06], [cx + w * 0.14, cy - w * 0.1], [cx + w * 0.28, cy]], false, 6), lw * 1.1);
    T.line(arc(cx - w * 0.42, cy - w * 0.02, w * 0.1, w * 0.16, Math.PI * 0.55, Math.PI * 1.45, 6), lw * 0.7);
    T.line(arc(cx + w * 0.42, cy - w * 0.02, w * 0.1, w * 0.16, -Math.PI * 0.45, Math.PI * 0.45, 6), lw * 0.7);
    return;
  }
  if (type === "wavy") {
    const top: Pt[] = [], bot: Pt[] = [];
    for (let i = 0; i <= 12; i++) { const k = i / 12, x = cx - w / 2 + k * w; top.push([x, cy - h * 0.25 + Math.sin(k * TAU * 2) * w * 0.05]); bot.push([x, cy + h * 0.35 + Math.sin(k * TAU * 2 + 1) * w * 0.05]); }
    T.shape([...top, ...bot.reverse()], { fill: P.ink, lw });
    return;
  }
  if (type === "o") { const r = w * 0.22; T.shape(ell(cx, cy + r * 0.2, r, r * 1.25 * (o.open ?? 1), 28), { fill: P.ink, lw, shade: () => T.fillLocal(ell(cx, cy + r * 1.25, r * 0.75, r * 0.55, 20), P.dmid) }); return; }
  if (type === "bleh") {
    mouth(T, cx, cy, w, "open", { open: 0.45 });
    T.shape(spline([[cx - w * 0.16, cy + w * 0.14], [cx - w * 0.2, cy + w * 0.42], [cx, cy + w * 0.58], [cx + w * 0.2, cy + w * 0.42], [cx + w * 0.16, cy + w * 0.14]], true, 6), { fill: P.dmid, lw: lw * 0.9 });
    T.line([[cx, cy + w * 0.2], [cx, cy + w * 0.42]], lw * 0.6);
    return;
  }
  if (type === "yawn") { const r = w * 0.3; T.shape(ell(cx, cy + r * 0.5, r, r * 1.5, 30), { fill: P.ink, lw, shade: () => T.fillLocal(ell(cx, cy + r * 1.6, r * 0.8, r * 0.6, 20), P.dmid) }); return; }
  const up = type === "beam" ? 0.1 : type === "grin" ? 0.04 : -0.02;
  const pts = [...quad([cx - w / 2, cy - w * up], [cx, cy + w * (up * 0.6)], [cx + w / 2, cy - w * up], 10), ...quad([cx + w / 2, cy - w * up], [cx, cy + h * 1.55], [cx - w / 2, cy - w * up], 14).slice(1)];
  T.shape(pts, {
    fill: P.ink, lw, shade: () => {
      T.fillLocal(ell(cx, cy + h * 0.95, w * 0.26, h * 0.42, 20), P.dmid);
      if (type === "grin" || type === "beam") T.fillLocal([[cx - w / 2, cy - w * up - 20], [cx + w / 2, cy - w * up - 20], [cx + w / 2, cy + h * 0.18], [cx - w / 2, cy + h * 0.18]], P.white);
    },
  });
  if (type === "grin" || type === "beam") {
    T.line(arc(cx - w / 2 - 3, cy - w * up, w * 0.08, w * 0.1, Math.PI * 0.5, Math.PI * 1.5, 6), lw * 0.8);
    T.line(arc(cx + w / 2 + 3, cy - w * up, w * 0.08, w * 0.1, -Math.PI * 0.5, Math.PI * 0.5, 6), lw * 0.8);
  }
}

/** 多个形状的并集描边：先全部粗描、再全部填色，只剩外轮廓（手套、云朵） */
export function union(T: Toon, list: Pt[][], fill: string, lw = T.lw) {
  const ps = list.map((pts) => T.shape(pts, { stroke: false }));
  ps.forEach((p) => T.outline(p, lw * 2));
  T.g.setTransform(1, 0, 0, 1, 0, 0); T.g.fillStyle = fill;
  ps.forEach((p) => T.g.fill(p));
  return ps;
}

export type HandType = "open" | "wave" | "fist" | "point" | "grab" | "thumb";
/** 白手套：手腕在 (x,y)、手指朝 ang 方向；3 根胖手指 + 拇指、喇叭袖口带褶线、手背 3 道缝线。k 缩放，flip 镜像 */
export function glove(T: Toon, x: number, y: number, ang: number, type: HandType = "open", k = 1, o: { flip?: boolean; fill?: string } = {}) {
  T.push(); T.translate(x, y); T.rotate(ang); T.scale(k, k * (o.flip ? -1 : 1));
  const fw = 13.5, parts: Pt[][] = [];
  const finger = (a: number, len: number, w = fw, curl = 0) => {
    const b: Pt = [22 + Math.cos(a * D2R) * len, Math.sin(a * D2R) * len];
    const c: Pt = [22 + Math.cos(a * D2R) * len * 0.55 + Math.cos((a + 90) * D2R) * curl, Math.sin(a * D2R) * len * 0.55 + Math.sin((a + 90) * D2R) * curl];
    parts.push(ribbon(quad([22, 0], c, b, 8), w, w * 0.96));
  };
  if (type === "open" || type === "wave") { finger(-34, 30); finger(-4, 33); finger(27, 29); finger(-88, 22, fw * 1.05); }
  else if (type === "point") { finger(-6, 44, fw * 0.95); finger(-95, 18, fw * 1.05); }
  else if (type === "grab") { finger(-26, 24, fw, 9); finger(2, 26, fw, 9); finger(28, 22, fw, 9); finger(-88, 19, fw * 1.05); }
  else if (type === "thumb") finger(-90, 26, fw * 1.1);
  else finger(-90, 14, fw * 1.1);
  const palmR = type === "fist" || type === "point" || type === "thumb" ? 19 : 17;
  parts.push(ell(22, 0, palmR, palmR * 0.95, 26));
  const cuff = spline([[-6, -12], [4, -20], [11, -15], [11, 15], [4, 20], [-6, 12], [-8, 0]], true, 5);
  union(T, [...parts, cuff], o.fill ?? P.white);
  const lw = T.lw * 0.6;
  if (type === "open" || type === "wave" || type === "grab") for (const dy of [-6, 0, 6]) T.line([[14, dy * 1.1], [25, dy * 1.4]], lw, { boil: 0.5 });
  else { T.line(arc(30, 0, 9, 13, -1.2, 1.2, 8), lw); T.line([[31, -6], [38, -7]], lw); T.line([[31, 6], [38, 7]], lw); }
  T.line(quad([2, -16], [6, 0], [2, 16]), lw);
  T.pop();
}
/** 大圆头黑鞋：脚跟在 (x,y)，鞋尖朝 dir（±1），鞋尖一点白高光 */
export function shoe(T: Toon, x: number, y: number, dir = 1, k = 1, ang = 0) {
  T.push(); T.translate(x, y); T.rotate(ang); T.scale(dir * k, k);
  T.shape(spline([[-15, 0], [-17, -12], [-6, -19], [10, -21], [27, -18], [37, -8], [34, 3], [12, 5], [-8, 4]], true, 6), { fill: P.ink, lw: T.lw * 0.9 });
  T.shape(ell(22, -12, 7, 3.6, 12, 0), { fill: P.white, stroke: false, boil: 0.3 });
  T.pop();
}
/** 橡皮管四肢：等粗软管 a→b，一道平滑弯（bend），圆头。宽度约为角色高的 1/20 */
export function hose(T: Toon, a: Pt, b: Pt, bend: number, w: number, col: string = P.ink) {
  return T.shape(noodle(a, b, bend, w, w), { fill: col, lw: T.lw * 0.8 });
}
/** 沿任意路径的长胳膊（橡皮管拉长）：via 是中间点 */
export function longHose(T: Toon, pts: Pt[], w: number, col: string = P.ink) {
  return T.shape(ribbon(spline(pts, false, 10), w, w), { fill: col, lw: T.lw * 0.8 });
}

export type SteamType = "lazy" | "bitter" | "up" | "heart" | "sad" | "blown" | "none";
/** 蒸汽（第二特征，承载情绪）：lazy 慵懒、bitter 锯齿、up 直冲（惊）、heart 卷成心、sad 耷拉、blown 被风吹 */
export function steam(T: Toon, x: number, y: number, type: SteamType = "lazy", t = 0, k = 1) {
  if (type === "none") return;
  const lw = T.lw * 0.8, col = type === "bitter" ? P.mid : P.white;
  if (type === "heart") {
    const hy = y - 95 * k, r = 26 * k;
    const L: Pt[] = [[x, y - 4 * k], [x - 8 * k, y - 30 * k], [x - 34 * k, hy + 34 * k], [x - 2 * r, hy], [x - r * 1.4, hy - r * 1.05], [x - r * 0.4, hy - r * 0.95], [x, hy - r * 0.35]];
    const R = L.map((p) => [2 * x - p[0], p[1]] as Pt);
    T.shape(ribbon(spline(L, false, 6), 12 * k, 8 * k), { fill: P.white, lw });
    T.shape(ribbon(spline(R, false, 6), 12 * k, 8 * k), { fill: P.white, lw });
    return;
  }
  for (const [dx, ph, sc] of [[-26, 0, 0.9], [2, 0.4, 1.1], [28, 0.8, 0.85]]) {
    const c: Pt[] = [];
    for (let i = 0; i <= 16; i++) {
      const v = i / 16, hgt = 110 * sc * k;
      let px = x + dx * k, py = y - v * hgt;
      if (type === "lazy") { px += Math.sin(v * 5 + t * 5 + ph * 7) * 10 * v * k; py += v * v * 30 * k; px += v * v * 22 * k * Math.sign(dx || 1); }
      if (type === "bitter") px += (i % 4 < 2 ? 1 : -1) * 13 * k * (0.5 + v);
      if (type === "blown") { px = x + dx * 0.4 * k - v * hgt * 1.1; py = y - v * 36 * k + Math.sin(v * 7 + t * 16 + ph * 5) * 7 * k * v + dx * 0.3 * k; }
      if (type === "up") { px += Math.sin(i * 2.7 + t * 30) * 2 * k; py -= v * 20 * k; }
      if (type === "sad") { const sd = dx > 5 ? 1 : dx < -5 ? -1 : 0; px = x + dx * 0.6 * k + sd * Math.sin(v * 2.2) * 46 * k * sc + (sd ? 0 : Math.sin(v * 4) * 6 * k); py = y - (sd ? Math.sin(v * 2.6) * 44 : v * 50) * k * sc; }
      c.push([px, py]);
    }
    const half = c.filter((_, i) => i % 2 === 0);
    const pts = type === "bitter" ? half : spline(half, false, 5);
    T.shape(ribbon(pts, (type === "bitter" ? 16 : 13) * k, (type === "bitter" ? 5 : 3) * k), { fill: col, lw });
  }
}

/** 速度线：在 (x,y) 左边向后拖 n 条（世界坐标；向左跑时先 scale(-1,1)） */
export function speedLines(T: Toon, x: number, y: number, n = 3, len = 90, gap = 26, col: string = P.light) {
  for (let i = 0; i < n; i++) T.line([[x - len - i * 14, y + i * gap], [x - 14 - i * 14, y + i * gap]], T.lw * 0.7, { line: col });
}
/** 烟团（散开、逐个变大，别排成一排——会读成思考泡泡） */
export function puff(T: Toon, x: number, y: number, r: number, col: string = P.light) { T.shape(ell(x, y, r, r * 0.8, 24), { fill: col, lw: T.lw * 0.6 }); }
/** 撞击星 */
export function star(T: Toon, x: number, y: number, r: number, rot = 0) {
  const pts: Pt[] = [];
  for (let i = 0; i < 8; i++) { const a = rot + (i / 8) * TAU, q = i % 2 ? r * 0.38 : r; pts.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); }
  T.shape(pts, { fill: P.white, lw: T.lw * 0.6 });
}
/** 汗滴 / 水滴 */
export function drop(T: Toon, x: number, y: number, r: number) { T.shape(spline([[x, y - r * 1.8], [x + r, y], [x, y + r], [x - r, y]], true, 5), { fill: P.white, lw: T.lw * 0.55 }); }
/** 随拍呼吸：b = 呼吸相位 −1..1，a = 幅度（默认 6%）。原点在物体底部中心 */
export function breathe(T: Toon, b: number, a = 0.06) { T.scale(1 - b * a * 0.6, 1 + b * a); }

export type Leg = { x: number; y: number; dir?: number; bend?: number; ang?: number };
/** 走路（一拍一步）：p = 步数相位（拍数）；返回双腿、身体起伏 bob、手臂摆 sw。悲伤走：L 34、bob 4 */
export function walkPose(p: number, o: { L?: number; lift?: number; bob?: number; swing?: number } = {}) {
  const L = o.L ?? 56, lift = o.lift ?? 22, bob = o.bob ?? 10, swing = o.swing ?? 26;
  const a = Math.PI * p, c = Math.cos(a), s = Math.sin(a);
  return {
    legL: { x: -6 + (c * L) / 2, y: -Math.max(0, s) * lift, dir: 1, bend: 6 } as Leg,
    legR: { x: 6 - (c * L) / 2, y: -Math.max(0, -s) * lift, dir: 1, bend: -6 } as Leg,
    bob: -(1 - Math.abs(c)) * bob, sw: c * swing,
  };
}
/** 跑（双脚绕圆抡成风车）：p = 步数相位；R 圆半径。配合前倾 lean ≈ −0.24 和速度线 */
export function runPose(p: number, R = 46) {
  const a = Math.PI * p;
  const leg = (b: number): Leg => ({ x: Math.cos(b) * R + 10, y: Math.min(0, -Math.sin(b) * R * 0.9), dir: 1, bend: -10, ang: -Math.sin(b) * 0.4 });
  return { legL: leg(a), legR: leg(a + Math.PI), bob: -Math.abs(Math.sin(a)) * 12 };
}
