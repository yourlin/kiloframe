// 通用手法：从旧示范片的镜头里抽出来的几种招牌做法，拼新场面时直接用。
import { W, H, TAU, rgba, mix, rng, vgrad } from "./cel";
import { NEON, drawLoop } from "./bg";
import { speedLines, flare, rain, splashes } from "./fx";
import { seg } from "./timing";

const FONT = '"Noto Sans CJK SC"';

/**
 * 光带扫过（"动光不动画"）：在 celLayer 的回调里、画完赛璐璐之后调用，彩色光带只照在赛璐璐上（source-atop）。
 * lt 镜头内秒数；speed px/s；dir 1 = 从右往左扫（角色向右走时）
 */
export function lightBands(c: CanvasRenderingContext2D, lt: number, o: { cols?: string[]; speed?: number; width?: number; alpha?: number; gap?: number; slant?: number; dir?: 1 | -1 } = {}) {
  const cols = o.cols ?? ["#ff3fa4", "#35e7ff", "#ffd23f"], v = o.speed ?? 1300, hw = (o.width ?? 440) / 2, a = o.alpha ?? .28, gap = o.gap ?? 900, sl = o.slant ?? 0;
  const period = W + 1000;
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-atop";
  cols.forEach((col, k) => {
    const p = ((lt * v + k * gap) % (period + gap)) ;
    const x = (o.dir ?? 1) === 1 ? W + 400 - p : -400 + p;
    const gr = c.createLinearGradient(x - hw, 0, x + hw, 0);
    gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(.5, rgba(col, a)); gr.addColorStop(1, rgba(col, 0));
    c.fillStyle = gr; c.beginPath(); c.moveTo(x - hw, 0); c.lineTo(x + hw, 0); c.lineTo(x + hw - sl, H); c.lineTo(x - hw - sl, H); c.fill();
  });
  c.restore();
}

/** 把已经画好的赛璐璐整体涂成一种颜色（冲击帧的反色剪影、逆光剪影）。在 celLayer 回调最后调用 */
export function silhouette(c: CanvasRenderingContext2D, col: string) {
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalCompositeOperation = "source-in"; c.fillStyle = col; c.fillRect(0, 0, W, H); c.restore();
}

/** 冲击帧的背景：纯色底 + 放射速度线。dark = 深底红线（起跳），否则白底黑线（落地） */
export function impactBackdrop(g: CanvasRenderingContext2D, o: { dark?: boolean; cx?: number; cy?: number; seed?: number; col?: string } = {}) {
  const dark = o.dark ?? true;
  g.fillStyle = dark ? "#0a0410" : "#f4f0ff"; g.fillRect(0, 0, W, H);
  speedLines(g, 1, { type: "radial", cx: o.cx ?? W / 2, cy: o.cy ?? H * .46, n: dark ? 90 : 60, col: o.col ?? (dark ? "#ff2a3a" : "#0a0612"), a: dark ? .9 : .8, r0: dark ? 100 : 500, seed: o.seed ?? 61 });
}

/** 白闪：前 2 帧（24 fps 计）全白，之后留一层逐渐散去的白雾。dt = 闪光后的秒数 */
export function whiteFlash(g: CanvasRenderingContext2D, dt: number, col = "#fff8f0") {
  if (dt < 0) return;
  const a = dt < 2 / 24 ? 1 : Math.max(0, .42 - dt * .2);
  g.fillStyle = rgba(col, a); g.fillRect(0, 0, W, H);
}

/** 霓虹散景背景（插入镜头 / 特写的背景）：深紫渐变 + 带亮边的圆形光斑，随时间慢慢横移 */
export function bokeh(g: CanvasRenderingContext2D, e: CanvasRenderingContext2D, lt: number, o: { seed?: number; n?: number; cols?: string[]; top?: string; bottom?: string; drift?: number } = {}) {
  vgrad(g, 0, 0, W, H, [[0, o.top ?? "#120a26"], [1, o.bottom ?? "#2a1030"]]);
  const R = rng(o.seed ?? 77), cols = o.cols ?? ["#ff3fa4", "#35e7ff", "#ffd23f", "#b36bff", "#ff5a3c"];
  const n = o.n ?? 38, k = W / 1920;
  for (let i = 0; i < n; i++) {
    const x = R() * W, y = R() * H, r = (30 + R() * 90) * k, col = cols[i % cols.length];
    const dx = -lt * (10 + r * .2) * (o.drift ?? 1);
    for (const [ctx, a] of [[g, .18], [e, .25]] as [CanvasRenderingContext2D, number][]) {
      ctx.fillStyle = rgba(col, a); ctx.beginPath(); ctx.arc(x + dx, y, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = rgba(col, a * 1.4); ctx.lineWidth = 3; ctx.stroke();
    }
  }
}

/** 速度感背景：深色底 + 横向拉长、高速掠过的霓虹光条（胸像、特写的背景） */
export function neonStreaks(g: CanvasRenderingContext2D, e: CanvasRenderingContext2D, lt: number, o: { seed?: number; n?: number; cols?: string[]; dir?: 1 | -1 } = {}) {
  vgrad(g, 0, 0, W, H, [[0, "#0e0824"], [1, "#2a1034"]]);
  const R = rng(o.seed ?? 61), cols = o.cols ?? NEON;
  for (let i = 0; i < (o.n ?? 34); i++) {
    const y = R() * H, h = 6 + R() * 40, L = 400 + R() * 900, v = 2400 + R() * 2400, col = cols[i % cols.length];
    let x = ((R() * 4000 - lt * v) % 4400 + 4400) % 4400 - 1200;
    if (o.dir === -1) x = W - x - L;
    for (const [ctx, a] of [[g, .3], [e, .35]] as [CanvasRenderingContext2D, number][]) {
      const gr = ctx.createLinearGradient(x, 0, x + L, 0); gr.addColorStop(0, rgba(col, 0)); gr.addColorStop(.5, rgba(col, a)); gr.addColorStop(1, rgba(col, 0));
      ctx.fillStyle = gr; ctx.fillRect(x, y, L, h);
    }
  }
}

/** 塑料 / 玻璃上滑过的硬边高光（两条斜带：白 + 一条彩色细带）。在物件自己的坐标里调用，w×h 是物件范围，p 进度 0→1 */
export function shine(g: CanvasRenderingContext2D, w: number, h: number, p: number, col = "#ff8ad8") {
  g.save(); g.beginPath(); g.rect(0, 0, w, h); g.clip();
  const x = -w * .5 + p * w * 2.25, k = h / 256;
  g.fillStyle = rgba("#ffffff", .22); g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 70 * k, 0); g.lineTo(x - 30 * k, h); g.lineTo(x - 100 * k, h); g.fill();
  g.fillStyle = rgba(col, .28); g.beginPath(); g.moveTo(x + 90 * k, 0); g.lineTo(x + 110 * k, 0); g.lineTo(x + 10 * k, h); g.lineTo(x - 10 * k, h); g.fill();
  g.restore();
}

/** 透过光的闪烁上字：按 12 fps 的张数 0 → 熄、2 → .3、4 → .6、之后 1 */
export const flickerOn = (lt: number) => { const k = Math.floor(lt * 12); return k < 1 ? 0 : k === 2 ? .3 : k === 4 ? .6 : 1; };

export type ChromeTitleOpts = {
  /** 主标题（拉丁字母大写最像；中文也可以） */ text: string;
  /** 上方的假名 / 中文小标题（青色，透过光） */ kana?: string;
  /** 右下的红色年份 / 编号 */ year?: string;
  /** 宽字距的副标题 */ tagline?: string;
  /** 主标题字号（px，默认按宽度自动，最大 230 × 画面比例） */ size?: number;
  /** 主标题基线 y（默认 H × .435） */ cy?: number;
  /** 镜头内秒数；static = true 时不做闪烁、光扫、星芒 */ lt: number; static?: boolean;
};
/**
 * 铬金属片名（透过光）：粗斜体，天蓝 → 白色地平线 → 深紫 → 粉 → 金的渐变，深色粗描边 + 霓虹粉描边，
 * 发光层上同形状的粉色轮廓光；按 12 fps 闪两下点亮，0.15～1.2 s 一道白光扫过，1.1～1.6 s 字头一个星芒。
 */
export function chromeTitle(g: CanvasRenderingContext2D, e: CanvasRenderingContext2D, o: ChromeTitleOpts) {
  const k = Math.min(W / 1920, H / 1080), lt = o.lt;
  const flick = o.static ? 1 : flickerOn(lt);
  const cy = o.cy ?? H * .435;
  // 粗黑体横向放宽 8%，正体（旧版的宽体黑斜体几乎不斜）
  const SX = 1.08, SKEW = 0;
  let size = o.size ?? 230 * k;
  g.save(); g.font = `900 ${size}px ${FONT}`;
  let tw = g.measureText(o.text).width * SX;
  if (!o.size && tw > W * .86) { size *= (W * .86) / tw; tw = W * .86; }
  g.restore();
  const top = cy - size * .8;
  const wide = (ctx: CanvasRenderingContext2D, px: number, x: number, y: number, fn: (c: CanvasRenderingContext2D) => void) => {
    ctx.save(); ctx.translate(x, y); ctx.transform(SX, 0, SKEW, 1, 0, 0);
    ctx.font = `900 ${px}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "alphabetic"; ctx.lineJoin = "round";
    fn(ctx); ctx.restore();
  };
  wide(g, size, W / 2, cy, (c) => {
    const gr = c.createLinearGradient(0, -size * .8, 0, size * .05);
    gr.addColorStop(0, "#e8f6ff"); gr.addColorStop(.46, "#7fc8ff"); gr.addColorStop(.5, "#ffffff"); gr.addColorStop(.54, "#3a2a7a"); gr.addColorStop(.8, "#ff6aa0"); gr.addColorStop(1, "#ffd08a");
    c.strokeStyle = "#120830"; c.lineWidth = size * .113; c.strokeText(o.text, 0, 0);
    c.strokeStyle = "#ff3fa4"; c.lineWidth = size * .043; c.strokeText(o.text, 0, 0);
    c.fillStyle = gr; c.fillText(o.text, 0, 0);
  });
  wide(e, size, W / 2, cy, (c) => {
    c.strokeStyle = rgba("#ff3fa4", .9 * flick); c.lineWidth = size * .07; c.strokeText(o.text, 0, 0);
    c.fillStyle = rgba("#9fd8ff", .35 * flick); c.fillText(o.text, 0, 0);
  });
  if (o.kana) {
    const ks = size * .28;
    for (const [ctx, col] of [[g, "#35e7ff"], [e, rgba("#35e7ff", .7 * flick)]] as [CanvasRenderingContext2D, string][]) {
      ctx.save(); ctx.font = `900 ${ks}px ${FONT}`; ctx.textAlign = "center"; ctx.fillStyle = col; ctx.fillText(o.kana, W / 2, cy - size * 1.09); ctx.restore();
    }
  }
  if (o.year) {
    const ys = size * .65, yx = Math.min(W / 2 + size * 2.04, W - ys * 1.3), yy = cy + size * .74;
    wide(g, ys, yx, yy, (c) => { c.fillStyle = "#ff2a3a"; c.strokeStyle = "#1a0610"; c.lineWidth = ys * .093; c.strokeText(o.year, 0, 0); c.fillText(o.year, 0, 0); });
    wide(e, ys, yx, yy, (c) => { c.fillStyle = rgba("#ff2a3a", .8 * flick); c.fillText(o.year, 0, 0); });
  }
  if (o.tagline) {
    const ts = Math.max(22, size * .15);
    g.save(); g.textAlign = "center"; g.font = `700 ${ts}px ${FONT}`; g.fillStyle = rgba("#e8e0ff", .85); (g as any).letterSpacing = `${Math.round(ts * .35)}px`;
    g.fillText(o.tagline, W / 2 - (o.year ? size * .78 : 0), cy + size * .65); g.restore();
  }
  if (!o.static) {
    const sx = -300 + seg(lt, .15, 1.2) * (W + 680);
    e.save(); e.globalCompositeOperation = "lighter";
    const sg = e.createLinearGradient(sx - 120, 0, sx + 120, 0); sg.addColorStop(0, rgba("#ffffff", 0)); sg.addColorStop(.5, rgba("#ffffff", .75)); sg.addColorStop(1, rgba("#ffffff", 0));
    e.fillStyle = sg; e.fillRect(sx - 120, top - size * .07, 240, size * .96); e.restore();
    const ga = Math.sin(seg(lt, 1.1, 1.6) * Math.PI);
    if (ga > 0) flare(e, W / 2 - tw / 2 * .93, top + size * .13, .6 * ga * k, "#bfe6ff", { ghosts: false, streak: 700 });
  }
}

/** 片名卡的背景：深蓝夜空 + 细星 + 横向光条 + 地平线粉光 + 城市剪影（f12 = 12 fps 张号，让光条按张换） */
export function titleBackdrop(g: CanvasRenderingContext2D, f12n: number, o: { lines?: boolean } = {}) {
  vgrad(g, 0, 0, W, H, [[0, "#03021a"], [.55, "#0d0a36"], [1, "#2a0d3a"]]);
  const R = rng(91); for (let i = 0; i < 180 * W * H / 2073600; i++) { g.fillStyle = rgba("#ffffff", .2 + R() * .5); g.fillRect(R() * W, R() * H, 2, 2); }
  if (o.lines !== false) speedLines(g, f12n, { type: "h", n: 30, col: "#6a8aff", a: .35, hmax: 4, seed: 4 });
  vgrad(g, 0, H * .667, W, H * .333, [[0, rgba("#ff3fa4", 0)], [1, rgba("#ff3fa4", .35)]]);
  const R2 = rng(12); g.fillStyle = "#07041a";
  for (let x = 0; x < W;) { const w = 40 + R2() * 110, h = 60 + R2() * 220; g.fillRect(x, H - h, w, h); x += w; }
}

/** 线色 = 填色压暗：mix(填色, 深紫黑, .7)。赛璐璐不用纯黑线 */
export const lineOf = (fill: string, k = .7) => mix(fill, "#120a1e", k);

/**
 * 夜街背景（一行画完整个背景画）：夜空渐变 → 远景天际线 → 街面楼群（招牌、窗）→ 路肩 → 湿路面倒影 → 路面拖影 → 远层雨。
 * speed = 街面平移速度（px/s，0 = 固定机位）；horizon = 街面底边的 y（默认 H × .65）。楼群高 700 px，竖屏时同样贴在 horizon 上。
 */
export function nightStreet(S: { g: CanvasRenderingContext2D; e: CanvasRenderingContext2D; t: number; A: { street: any; sky: any; refl: any } }, o: { speed?: number; horizon?: number; rain?: boolean; offset?: number } = {}) {
  const { g, e, A, t } = S, v = o.speed ?? 900, hy = o.horizon ?? H * .65, off = o.offset ?? 0;
  const ST = A.street, SK = A.sky, RF = A.refl, fx = -t * v - off;
  vgrad(g, 0, 0, W, hy + 20, [[0, "#0a0924"], [.55, "#261452"], [1, "#6b2a70"]]);
  drawLoop(g, SK.c, SK.w, fx * .08, hy - SK.h); drawLoop(e, SK.e, SK.w, fx * .08, hy - SK.h);
  drawLoop(g, ST.c, ST.w, fx, hy - ST.h); drawLoop(e, ST.e, ST.w, fx, hy - ST.h);
  vgrad(g, 0, hy, W, 40, [[0, "#2a2240"], [1, "#1a1430"]]);
  g.fillStyle = "#4a3d66"; g.fillRect(0, hy + 38, W, 5);
  vgrad(g, 0, hy + 43, W, H - hy - 43, [[0, "#140d24"], [1, "#0b0716"]]);
  drawLoop(g, RF.c, RF.w, fx, hy + 43); drawLoop(e, RF.e, RF.w, fx, hy + 43);
  if (v > 0) speedLines(g, Math.floor(t * 12 + 1e-6), { type: "h", n: 26, col: "#8f7cc8", a: .25, hmax: 3, seed: 7 });
  if (o.rain !== false) rain(g, e, Math.floor(t * 12 + 1e-6), { n: 160, ang: -.55, len: [30, 70], a: .22, w: .8, seed: 1 });
}

/** 近景雨（在赛璐璐之后画）：粗而长的近层雨丝 + 地面水花（y0..y1） */
export function nearRain(S: { g: CanvasRenderingContext2D; e: CanvasRenderingContext2D; t: number }, o: { y0?: number; y1?: number; n?: number } = {}) {
  const fr = Math.floor(S.t * 12 + 1e-6);
  rain(S.g, S.e, fr, { n: o.n ?? 70, ang: -.6, len: [90, 180], a: .3, w: 2.2, seed: 2 });
  splashes(S.g, fr % 3, o.y0 ?? H * .7, o.y1 ?? H * .99, 26, "#bfb0ff");
}

/**
 * 霓虹招牌：灯管字 + 可选灯框，lt 秒起按字依次点亮（每字 flickerOn 闪两下，间隔 stagger 秒）。
 * vertical 竖排；box 加圆角灯框。画面层白芯色边，发光层同形色光
 */
export function neonSign(g: CanvasRenderingContext2D, e: CanvasRenderingContext2D, lt: number, o: { text: string; x: number; y: number; size: number; col: string; vertical?: boolean; box?: boolean; onAt?: number; stagger?: number }) {
  const chars = [...o.text], n = chars.length, gap = o.size * (o.vertical ? 1.05 : .78), st = o.stagger ?? .12;
  const lit = (k: number) => flickerOn(lt - (o.onAt ?? 0) - k * st);
  chars.forEach((ch, k) => {
    const a = lit(k), x = o.vertical ? o.x : o.x + (k - (n - 1) / 2) * gap, y = o.vertical ? o.y + (k - (n - 1) / 2) * gap : o.y;
    for (const [ctx, glow] of [[g, false], [e, true]] as [CanvasRenderingContext2D, boolean][]) {
      ctx.save(); ctx.font = `900 ${o.size}px ${FONT}`; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.lineJoin = "round";
      const base = a > 0 ? o.col : mix(o.col, "#120a1e", .75);
      ctx.globalAlpha = glow ? a : 1;
      if (!glow || a > 0) {
        ctx.strokeStyle = glow ? o.col : rgba(base, .9); ctx.lineWidth = o.size * (glow ? .2 : .16); ctx.strokeText(ch, x, y);
        ctx.strokeStyle = a > 0 ? mix(o.col, "#ffffff", glow ? .5 : .75) : base; ctx.lineWidth = o.size * (glow ? .06 : .05); ctx.strokeText(ch, x, y);
      }
      ctx.restore();
    }
  });
  if (o.box) {
    const a = lit(n), w = o.vertical ? o.size * 1.5 : gap * n + o.size * .7, h = o.vertical ? gap * n + o.size * .5 : o.size * 1.4;
    for (const [ctx, glow] of [[g, false], [e, true]] as [CanvasRenderingContext2D, boolean][]) {
      if (glow && a <= 0) continue;
      ctx.save(); ctx.globalAlpha = glow ? a : 1; ctx.beginPath(); ctx.roundRect(o.x - w / 2, o.y - h / 2, w, h, o.size * .15);
      ctx.strokeStyle = a > 0 ? o.col : mix(o.col, "#120a1e", .75); ctx.lineWidth = glow ? 8 : 6; ctx.stroke();
      ctx.strokeStyle = a > 0 ? mix(o.col, "#ffffff", .6) : mix(o.col, "#120a1e", .6); ctx.lineWidth = 2; ctx.stroke(); ctx.restore();
    }
  }
}

/** 镜头慢推 / 平移：在 draw 开头调用，给 g、e 同时设变换（之后画的背景、赛璐璐、光一起动）。zoom 从 from 到 to（按 S.u），pan 是 px */
export function camMove(S: { g: CanvasRenderingContext2D; e: CanvasRenderingContext2D; u: number }, o: { from?: number; to?: number; panX?: number; panY?: number; cx?: number; cy?: number } = {}) {
  const k = S.u, z = (o.from ?? 1) + ((o.to ?? 1.045) - (o.from ?? 1)) * k, cx = o.cx ?? W / 2, cy = o.cy ?? H / 2;
  for (const x of [S.g, S.e]) { x.translate(cx, cy); x.scale(z, z); x.translate(-cx + (o.panX ?? 0) * k, -cy + (o.panY ?? 0) * k); }
}
