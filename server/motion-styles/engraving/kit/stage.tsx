// 舞台：一张 <canvas> 就是整张版画纸。每帧按 useCurrentFrame() 换算成秒 t，调用镜头给的 draw(ctx, v)。
// 世界坐标 = 纸面坐标：横屏 1920×1080，竖屏 1080×1920（和输出分辨率无关，v.k 是每个世界单位的像素数）。
// 相机是"纸上的放大镜"：camAt(t) → { cx, cy, z, rot }，applyCam(ctx, v, cam) 之后按世界坐标画。
import React, { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import * as B from "./burin";
import { drawSheet, paperTexture, engraveText, writeScript, wrapLines, roundelFrame, PAL, FONTS } from "./plate";
import * as Cu from "./copper";

export type Rect = [number, number, number, number];
export type Cam = { cx: number; cy: number; z: number; rot?: number };
export type View = {
  /** 画布像素 */ W: number; H: number;
  /** 纸面世界尺寸 */ sw: number; sh: number;
  /** 每个世界单位的像素数 */ k: number;
  portrait: boolean;
  /** 版痕（压印的斜边框）和双线边框，世界坐标 */ plate: Rect; border: Rect;
  /** 镜头内秒数、帧号、帧率 */ t: number; frame: number; fps: number;
};

/** 纸面规格：横屏 1920×1080，竖屏 1080×1920；版痕和边框照旧版 (70,44)–(1850,1036) / (100,72)–(1820,1008) */
export function sheetOf(width: number, height: number): Omit<View, "t" | "frame" | "fps"> {
  const portrait = height > width;
  const sw = portrait ? 1080 : 1920, sh = portrait ? 1920 : 1080;
  const plate: Rect = portrait ? [44, 70, 1036, 1850] : [70, 44, 1850, 1036];
  const border: Rect = portrait ? [72, 100, 1008, 1820] : [100, 72, 1820, 1008];
  return { W: width, H: height, sw, sh, k: width / sw, portrait, plate, border };
}
export const useSheet = () => {
  const { width, height } = useVideoConfig();
  return useMemo(() => sheetOf(width, height), [width, height]);
};

/** 回到"屏幕 = 纸面 1×"的坐标系 */
export function screen(ctx: CanvasRenderingContext2D, v: View) {
  ctx.setTransform(v.k, 0, 0, v.k, 0, 0);
}
/** 相机：纸面上 (cx, cy) 放到画面中心，放大 z 倍，转 rot 弧度。pre 是额外的前置矩阵（揭版时的镜像） */
export function applyCam(ctx: CanvasRenderingContext2D, v: View, c: Cam, pre: number[] | null = null) {
  screen(ctx, v);
  if (pre) ctx.transform(pre[0], pre[1], pre[2], pre[3], pre[4], pre[5]);
  ctx.translate(v.sw / 2, v.sh / 2); ctx.rotate(c.rot || 0); ctx.scale(c.z, c.z); ctx.translate(-c.cx, -c.cy);
}
/** 纸面点 → 屏幕（纸面 1× 坐标） */
export function screenOf(v: View, c: Cam, x: number, y: number): [number, number] {
  const cs = Math.cos(c.rot || 0), sn = Math.sin(c.rot || 0), dx = (x - c.cx) * c.z, dy = (y - c.cy) * c.z;
  return [v.sw / 2 + cs * dx - sn * dy, v.sh / 2 + sn * dx + cs * dy];
}
export const wide = (v: { sw: number; sh: number }): Cam => ({ cx: v.sw / 2, cy: v.sh / 2, z: 1, rot: 0 });

export type PlateCanvasProps = {
  /** 每帧调用：画整张画面（纸、墨线、上色、文字）。v.t 是镜头内秒数 */
  draw: (ctx: CanvasRenderingContext2D, v: View) => void;
};
/** 唯一的画布。draw 只能依赖 v.t（帧），不要在里面累加跨帧状态；重的几何（Ink、Wash）放进 useMemo 建一次 */
export const PlateCanvas: React.FC<PlateCanvasProps> = ({ draw }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  const base = useSheet();
  useLayoutEffect(() => {
    const cv = ref.current; if (!cv) return;
    const ctx = cv.getContext("2d"); if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over"; ctx.filter = "none";
    ctx.clearRect(0, 0, width, height);
    const v: View = { ...base, t: frame / fps, frame, fps };
    screen(ctx, v);
    draw(ctx, v);
  }, [frame, fps, width, height, base, draw]);
  return (
    <AbsoluteFill style={{ backgroundColor: PAL.paper }}>
      <canvas ref={ref} width={width} height={height} style={{ position: "absolute", left: 0, top: 0, width: "100%", height: "100%" }} />
    </AbsoluteFill>
  );
};

// ------------------------------------------------------------------ 缓动和时间
export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
/** t 在 [a, b] 里的进度 0～1 */
export const seg = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const EASE = {
  inOut: (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2),
  out: (x: number) => 1 - Math.pow(1 - x, 3),
  smooth: (x: number) => { const t = clamp01(x); return t * t * (3 - 2 * t); },
  linear: (x: number) => x,
};
/** 旧版时间网格：96 BPM，一拍 0.625 秒 */
export const BEAT = 0.625;

// ------------------------------------------------------------------ 相机轨道
export type CamKey = [number, Cam] | [number, Cam, (x: number) => number];
/**
 * 关键帧相机：[[秒, 相机, 缓动?] …]，缓动默认 EASE.inOut，属于"到达这一帧"的那段。
 * 缩放按对数插值；缩放变化大时平移按 1/z 线性走（拉远时画面像匀速后退，旧版的 log-zoom）。
 */
export function camPath(keys: CamKey[]) {
  const K = keys.slice().sort((a, b) => a[0] - b[0]);
  return (t: number): Cam => {
    if (t <= K[0][0]) return K[0][1];
    let i = 0; while (i < K.length - 1 && K[i + 1][0] <= t) i++;
    const ca = K[i][1], nx = K[i + 1]; if (!nx) return ca;
    const tb = nx[0], cb = nx[1], e = nx[2] || EASE.inOut, u = e(seg(t, K[i][0], tb));
    const za = Math.log(ca.z), zb = Math.log(cb.z), z = Math.exp(lerp(za, zb, u));
    const wa = 1 / ca.z, wb = 1 / cb.z, vv = Math.abs(wb - wa) > 1e-6 ? (1 / z - wa) / (wb - wa) : u;
    const k = Math.abs(za - zb) > 0.3 ? clamp01(vv) : u;
    return { cx: lerp(ca.cx, cb.cx, k), cy: lerp(ca.cy, cb.cy, k), z, rot: lerp(ca.rot || 0, cb.rot || 0, u) };
  };
}
/** 微呼吸推镜：静止画面上 ≤2% 的推近（上色时用） */
export const breathe = (c: Cam, t: number, t0: number, t1: number, amt = 0.02): Cam => ({ ...c, z: c.z * (1 + amt * Math.sin(Math.PI * seg(t, t0, t1))) });

// ------------------------------------------------------------------ 刻刀尖跟拍
/** 一组里第一条线在 t 秒时的刀尖位置和方向（相机跟拍、画刻刀用） */
export function tipOf(ink: B.Ink, group: string, t: number) {
  const s = ink.S.find((x: any) => x.g === group); if (!s) return { x: 0, y: 0, dx: 1, dy: 0, cut: 0 };
  const f = (s.n - 1) * clamp01((t - s.s0) / (s.s1 - s.s0)), j = Math.min(s.n - 2, Math.floor(f)), u = f - j, xy = s.xy;
  const x = xy[2 * j] + (xy[2 * j + 2] - xy[2 * j]) * u, y = xy[2 * j + 1] + (xy[2 * j + 3] - xy[2 * j + 1]) * u;
  const k0 = Math.max(0, j - 3), k1 = Math.min(s.n - 1, j + 4), dx = xy[2 * k1] - xy[2 * k0], dy = xy[2 * k1 + 1] - xy[2 * k0 + 1], L = Math.hypot(dx, dy) || 1;
  return { x, y, dx: dx / L, dy: dy / L, cut: s.len * (f / Math.max(1, s.n - 1)) };
}

// ------------------------------------------------------------------ 铜版特写
export type CopperOpts = {
  /** 已刻的线（画成凹槽）；只画到 tCut 秒 */
  ink: B.Ink; tCut: number;
  /** 描在铜上的底稿（淡淡的划痕），一般是轮廓组 */
  guide?: B.Ink | null;
  /** 刻刀：跟着哪一组的第一条线；lift 0～1 抬刀 */
  burin?: { group: string; lift?: number; swarf?: boolean } | null;
};
/** 铜版特写一整屏：抛光铜面、窗光反射、凹槽、刻刀和铜屑（旧版片头） */
export function drawCopperScene(ctx: CanvasRenderingContext2D, v: View, cam: Cam, o: CopperOpts) {
  applyCam(ctx, v, cam);
  Cu.drawCopper(ctx, [-600, -600, v.sw + 600, v.sh + 600]);
  Cu.copperLight(ctx, v.sw, v.sh, { ...cam, cx: cam.cx - v.sw / 2 + 960, cy: cam.cy - v.sh / 2 + 540 }, v.k);
  applyCam(ctx, v, cam);
  if (o.guide) {
    o.guide.draw(ctx, Infinity, { color: "rgba(255,226,196,0.4)", wScale: 0.3, dx: -0.25, dy: -0.25 });
    o.guide.draw(ctx, Infinity, { color: "rgba(60,24,8,0.25)", wScale: 0.2, dx: 0.2, dy: 0.2 });
  }
  Cu.drawGrooves(ctx, o.ink, o.tCut, { zoom: cam.z });
  if (o.burin) {
    const tp = tipOf(o.ink, o.burin.group, o.tCut), sp = screenOf(v, cam, tp.x, tp.y), r = cam.rot || 0;
    const dv: [number, number] = [tp.dx * Math.cos(r) - tp.dy * Math.sin(r), tp.dx * Math.sin(r) + tp.dy * Math.cos(r)];
    ctx.save(); screen(ctx, v);
    if (o.burin.swarf !== false) Cu.drawSwarf(ctx, sp, dv, tp.cut * cam.z * 0.6 + 240, { s: 1.25 });
    Cu.drawBurin(ctx, sp, dv, { s: 1.1, lift: o.burin.lift || 0 });
    ctx.restore();
  }
}
/** 一条只含底稿的 Ink：把某几组线复制出来，全部视为已刻 */
export function guideOf(ink: B.Ink, groups: string[]) {
  const g = new B.Ink(); g.S = ink.S.filter((x: any) => groups.includes(x.g)).map((x: any) => ({ ...x, s0: -20, s1: -19 })); return g.build();
}

// ------------------------------------------------------------------ 揭版（转场）
/**
 * 印好的纸从铜版上揭开：u 0→1，折线沿 dir 扫过画面。折线后面是印好的纸（paper），前面还是铜版（copper），
 * 卷起的纸背透出镜像的墨线（paperInk，接收一个镜像矩阵）。三个回调各自画整屏。
 */
export function drawPeel(ctx: CanvasRenderingContext2D, v: View, u: number, cb: {
  copper: () => void; paper: () => void; paperInk: (pre: number[]) => void;
}, dir: [number, number] = [0.8, 0.6]) {
  const W = v.sw, H = v.sh, span = Math.hypot(W, H) * 1.22, uu = EASE.smooth(u) * 0.7 + clamp01(u) * 0.3;
  const off = lerp(-span / 2 - 260, span / 2 + 260, uu);
  const c = [W / 2 - dir[0] * off, H / 2 - dir[1] * off], n = [-dir[1], dir[0]], fw = 380;
  const band = (d0: number, d1: number) => {
    const A = [c[0] + dir[0] * d0, c[1] + dir[1] * d0], Bp = [c[0] + dir[0] * d1, c[1] + dir[1] * d1];
    ctx.beginPath(); ctx.moveTo(A[0] + n[0] * 4000, A[1] + n[1] * 4000); ctx.lineTo(A[0] - n[0] * 4000, A[1] - n[1] * 4000);
    ctx.lineTo(Bp[0] - n[0] * 4000, Bp[1] - n[1] * 4000); ctx.lineTo(Bp[0] + n[0] * 4000, Bp[1] + n[1] * 4000); ctx.closePath();
  };
  cb.copper();
  ctx.save(); screen(ctx, v); band(0, 5000); ctx.clip(); cb.paper(); ctx.restore();
  ctx.save(); screen(ctx, v); band(-fw * 0.9, -fw * 2.2); ctx.clip();
  const sg = ctx.createLinearGradient(c[0] - dir[0] * fw * 0.9, c[1] - dir[1] * fw * 0.9, c[0] - dir[0] * fw * 2.2, c[1] - dir[1] * fw * 2.2);
  sg.addColorStop(0, "rgba(30,10,2,0.6)"); sg.addColorStop(1, "rgba(30,10,2,0)"); ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H); ctx.restore();
  ctx.save(); screen(ctx, v); band(0, -fw); ctx.clip();
  ctx.fillStyle = "#efe6d0"; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = "multiply"; ctx.drawImage(paperTexture(W, H), 0, 0, W, H); ctx.globalCompositeOperation = "source-over";
  const dx = dir[0], dy = dir[1], cd = c[0] * dx + c[1] * dy, M = [1 - 2 * dx * dx, -2 * dx * dy, -2 * dx * dy, 1 - 2 * dy * dy, 2 * cd * dx, 2 * cd * dy];
  ctx.globalAlpha = 0.28; ctx.filter = `blur(${0.8 * v.k}px)`;
  cb.paperInk(M);
  ctx.filter = "none"; ctx.globalAlpha = 1; screen(ctx, v);
  const fg = ctx.createLinearGradient(c[0], c[1], c[0] - dir[0] * fw, c[1] - dir[1] * fw);
  fg.addColorStop(0, "rgba(70,52,28,0.55)"); fg.addColorStop(0.06, "rgba(120,96,60,0.2)"); fg.addColorStop(0.22, "rgba(255,252,242,0.55)");
  fg.addColorStop(0.5, "rgba(255,255,255,0.05)"); fg.addColorStop(0.85, "rgba(120,96,60,0.25)"); fg.addColorStop(1, "rgba(80,60,34,0.45)");
  ctx.fillStyle = fg; ctx.fillRect(0, 0, W, H);
  ctx.restore();
  ctx.save(); screen(ctx, v); ctx.strokeStyle = "rgba(80,60,34,0.5)"; ctx.lineWidth = 1.4; band(-fw, -fw - 0.01); ctx.stroke(); ctx.restore();
}

// ------------------------------------------------------------------ 纸面、暗角、衬纸
/** 纸 + 版色 + 版痕斜边（在相机坐标系里画，随相机放大） */
export const sheet = (ctx: CanvasRenderingContext2D, v: View, tone = 1) => drawSheet(ctx, { W: v.sw, H: v.sh, plate: v.plate, tone });
/** 印刷品的暖色暗角（屏幕坐标，最后画） */
export function printVignette(ctx: CanvasRenderingContext2D, v: View, amt = 0.2) {
  screen(ctx, v);
  const r = Math.min(v.sw, v.sh), vg = ctx.createRadialGradient(v.sw / 2, v.sh / 2, r * 0.55, v.sw / 2, v.sh / 2, r * 1.15 * Math.max(1, Math.max(v.sw, v.sh) / r / 1.6));
  vg.addColorStop(0, "rgba(255,255,255,0)"); vg.addColorStop(1, `rgba(120,86,46,${amt})`);
  ctx.globalCompositeOperation = "multiply"; ctx.fillStyle = vg; ctx.fillRect(0, 0, v.sw, v.sh); ctx.globalCompositeOperation = "source-over";
}
/** 衬纸（tissue guard）从上落下盖住版面，上面刻几行字。p 0→1 落下的进度，tt 是落下后的秒数（刻字用） */
export function drawTissue(ctx: CanvasRenderingContext2D, v: View, p: number, lines: { text: string; size?: number; italic?: boolean; track?: number; weight?: number; dy?: number }[] = [], tt = 0) {
  if (p <= 0) return;
  const W = v.sw, H = v.sh, y = lerp(-H - 40, 0, EASE.out(p));
  ctx.save(); screen(ctx, v); ctx.translate(0, y);
  ctx.fillStyle = "rgba(246,241,229,0.9)"; ctx.fillRect(0, 0, W, H + 40);
  ctx.globalCompositeOperation = "multiply"; ctx.globalAlpha = 0.25; ctx.drawImage(paperTexture(W, H), 0, 0, W, H); ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  const g = ctx.createLinearGradient(0, H - 40, 0, H + 40); g.addColorStop(0, "rgba(120,100,70,0)"); g.addColorStop(1, "rgba(120,100,70,0.25)"); ctx.fillStyle = g; ctx.fillRect(0, H - 40, W, 80);
  let yy = H * 0.39;
  lines.forEach((l, i) => {
    const size = l.size || 24; yy += l.dy ?? size * 1.6;
    engraveText(ctx, l.text, W / 2, yy, { size, italic: l.italic, weight: l.weight ?? (l.italic ? 400 : 600), track: l.track ?? 0.14, p: seg(tt, 0.3 + i * 0.08, 0.8 + i * 0.08) });
  });
  ctx.restore();
}

// ------------------------------------------------------------------ 放大圆框（roundel）
export type RoundelSpec = {
  /** 部位：纸面坐标和半径（圆框从这里刻出来） */ from: { x: number; y: number; r: number };
  /** 落位：页边的槽位，半径一般 120 */ to: { x: number; y: number; r: number };
  /** 秒：刻圆、磨平、飞行 */ ring: [number, number]; burn: [number, number]; travel: [number, number];
  /** 飞行中段抬起的高度（纸面 px），默认 30 */ lift?: number;
};
export type RoundelState = { x: number; y: number; r: number; ring: number; burn: number; travel: number };
/** 圆框此刻的位置：缓动弧线飞行，中段抬起，半径按对数增长 */
export function roundelAt(s: RoundelSpec, t: number): RoundelState | null {
  if (t < s.ring[0]) return null;
  const u = EASE.inOut(seg(t, s.travel[0], s.travel[1]));
  return {
    x: lerp(s.from.x, s.to.x, u), y: lerp(s.from.y, s.to.y, u) - Math.sin(u * Math.PI) * (s.lift ?? 30),
    r: Math.exp(lerp(Math.log(s.from.r), Math.log(s.to.r), u)), ring: seg(t, s.ring[0], s.ring[1]), burn: seg(t, s.burn[0], s.burn[1]), travel: u,
  };
}
/**
 * 画圆框：圆内先磨平（纸色盖住底下的线），再画 content（按半径 500 的局部坐标写，自动缩放进来），最后刻双线圆。
 * content(ctx, k)：k 是局部单位到纸面的缩放，线宽补偿用。
 */
export function drawRoundel(ctx: CanvasRenderingContext2D, v: View, r: RoundelState, content: (ctx: CanvasRenderingContext2D, k: number) => void, { w = 2.0 } = {}) {
  ctx.save(); ctx.beginPath(); ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2); ctx.clip();
  ctx.globalAlpha = EASE.smooth(r.burn);
  ctx.fillStyle = PAL.paper; ctx.fillRect(r.x - r.r, r.y - r.r, r.r * 2, r.r * 2);
  ctx.globalCompositeOperation = "multiply"; ctx.drawImage(paperTexture(v.sw, v.sh), 0, 0, v.sw, v.sh);
  ctx.globalAlpha = 0.55 * EASE.smooth(r.burn); ctx.fillStyle = PAL.plateTone; ctx.fillRect(r.x - r.r, r.y - r.r, r.r * 2, r.r * 2);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  ctx.translate(r.x, r.y); const k = r.r / 500; ctx.scale(k, k);
  content(ctx, k);
  ctx.restore();
  roundelFrame(ctx, r.x, r.y, r.r, { p: r.ring, w });
}
/** 引线：部位上的小黑点 → (拐点) → 圆框边；根部一个斜体图号，numP 是它刻出的进度 */
export function drawLeader(ctx: CanvasRenderingContext2D, from: [number, number], r: RoundelState, { wp = null as [number, number] | null, num = "", numP = 1 } = {}) {
  if (r.travel <= 0) return;
  let w: [number, number] | null = null;
  if (wp) { const m = [(from[0] + r.x) / 2, (from[1] + r.y) / 2]; w = [lerp(m[0], wp[0], r.travel), lerp(m[1], wp[1], r.travel)]; }
  const aim = w || from, dx = aim[0] - r.x, dy = aim[1] - r.y, L = Math.hypot(dx, dy) || 1; if (L < r.r + 6) return;
  const end = [r.x + (dx / L) * r.r, r.y + (dy / L) * r.r];
  ctx.save(); ctx.strokeStyle = PAL.ink; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = 0.95;
  ctx.beginPath(); ctx.moveTo(from[0], from[1]); if (w) ctx.lineTo(w[0], w[1]); ctx.lineTo(end[0], end[1]); ctx.stroke();
  ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.arc(from[0], from[1], 1.7, 0, 7); ctx.fill(); ctx.restore();
  if (num) {
    const nxt = w || end, ddx = nxt[0] - from[0], ddy = nxt[1] - from[1], LL = Math.hypot(ddx, ddy) || 1;
    engraveText(ctx, num, from[0] + (ddx / LL) * 26 + (-ddy / LL) * 11, from[1] + (ddy / LL) * 26 + (ddx / LL) * 11 + 5, { size: 15, italic: true, p: numP });
  }
}
/** 圆框下的三行标注：罗马大写名称（逐字刻）、斜体学名、手写注释（一笔写出，定宽断行、不缩字） */
export function roundelLabel(ctx: CanvasRenderingContext2D, x: number, y: number, t: number, o: {
  name: string; latin?: string; note?: string; at: number; noteWidth?: number; noteSize?: number;
}) {
  if (t <= o.at) return;
  const a = o.at, ns = o.noteSize ?? 29;
  engraveText(ctx, o.name, x, y + 36, { size: 17, weight: 600, track: 0.14, p: seg(t, a, a + 0.6) });
  if (o.latin) engraveText(ctx, o.latin, x, y + 64, { size: 20, italic: true, weight: 400, p: seg(t, a + 0.3, a + 0.85) });
  if (o.note) {
    const lines = wrapLines(ctx, o.note, o.noteWidth ?? 380, { size: ns, font: FONTS.script });
    const np = seg(t, a + 0.6, a + 1.7);
    lines.forEach((ln: string, q: number) => writeScript(ctx, ln, x, y + 100 + q * ns * 1.12, { size: ns, p: clamp01(np * lines.length - q) }));
  }
}

/** 版面上的标题：罗马大写逐字刻出 + 下面一行斜体（学名、副题）。p0 是开始刻的秒 */
export function plateTitle(ctx: CanvasRenderingContext2D, v: View, t: number, title: string, sub = "", p0 = 0, y = 132) {
  engraveText(ctx, title, v.sw / 2, y, { size: v.portrait ? 44 : 50, weight: 600, track: 0.16, p: seg(t, p0, p0 + 0.9) });
  if (sub) engraveText(ctx, sub, v.sw / 2, y + 38, { size: 24, italic: true, weight: 400, p: seg(t, p0 + 0.45, p0 + 1.1) });
}

/**
 * 招牌一镜头的相机：推到部位后，跟着圆框离开部位、飞向槽位，最后放松到阅读取景 frame。
 * 在 [travel[0], travel[1] + settle] 之间用它，其余时间用 camPath。start 是推近后的相机中心，zStart 推近的倍数。
 */
export function rideWithRoundel(s: RoundelSpec, t: number, start: { x: number; y: number }, frame: Cam, zStart = 4.5, settle = 0.6): Cam {
  const a = s.travel, u = seg(t, a[0], a[1] + settle), r = roundelAt(s, Math.min(t, a[1]));
  if (!r) return { cx: start.x, cy: start.y, z: zStart };
  const z = Math.exp(lerp(Math.log(zStart), Math.log(frame.z), EASE.inOut(u))), w = Math.pow(EASE.smooth(u), 1.6), k0 = EASE.smooth(seg(t, a[0], a[0] + 0.5));
  const fx = lerp(start.x, r.x + (frame.cx - s.to.x) * 0.35, k0), fy = lerp(start.y, r.y + (frame.cy - s.to.y) * 0.35, k0);
  return { cx: lerp(fx, frame.cx, w), cy: lerp(fy, frame.cy, w), z, rot: lerp(0.01, frame.rot || 0, u) };
}

/**
 * 引线走线：部位 → 槽位圆框边，直线会压到 obstacles（翅膀、身体的多边形）时，找一个拐点绕开（离障碍 ≥ clearance）。
 * 返回拐点或 null（直线可行）。在 useMemo 里算一次。
 */
export function routeLeader(from: [number, number], slot: { x: number; y: number; r: number }, obstacles: number[][][], v: { sw: number; sh: number }, clearance = 34): [number, number] | null {
  const obs = obstacles.filter((p) => !B.inPoly([p], from[0], from[1]));
  const rim = (px: number, py: number): [number, number] => { const dx = px - slot.x, dy = py - slot.y, L = Math.hypot(dx, dy); return [slot.x + (dx / L) * slot.r, slot.y + (dy / L) * slot.r]; };
  const clear = (a0: number[], b0: number[]) => {
    const L = Math.hypot(b0[0] - a0[0], b0[1] - a0[1]);
    for (let q = 14; q < L; q += 8) {
      const x = a0[0] + ((b0[0] - a0[0]) * q) / L, y = a0[1] + ((b0[1] - a0[1]) * q) / L;
      for (let k = 0; k < 9; k++) { const rr = k ? clearance : 0, an = (k * Math.PI) / 4; if (B.inAny(obs, x + Math.cos(an) * rr, y + Math.sin(an) * rr)) return false; }
    }
    return true;
  };
  const len = (p: number[], q: number[]) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  if (clear(from, rim(from[0], from[1]))) return null;
  let best: { wp: [number, number]; L: number } | null = null;
  for (let gx = 140; gx <= v.sw - 140; gx += 40) for (let gy = 90; gy <= v.sh - 90; gy += 40) {
    const wp: [number, number] = [gx, gy], r1 = rim(gx, gy);
    if (Math.hypot(gx - slot.x, gy - slot.y) < slot.r + 20) continue;
    const L = len(from, wp) + len(wp, r1);
    if (best && L >= best.L) continue;
    if (!clear(from, wp) || !clear(wp, r1)) continue;
    best = { wp, L };
  }
  return best ? best.wp : null;
}
/** 让一个 Ink 的所有分组都视为早已刻完（成品图版） */
export function finished(ink: B.Ink) { for (const g of ink.groups()) ink.instant(g, -1); return ink.build(); }
