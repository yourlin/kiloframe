// 示范 D3（讲解类·结果呈现）：橄榄绿放射光芒上，一只大手从右上伸进来，抬腕（预备）→ 按下开始键 → 按住一圈 → 松开灯亮；
// 然后开始键张开成圆形转场，进入俯视平面图：镜头从 2.6 倍拉回全景并反向转正，清扫路线一区一拍地画出来，
// 拉远看像一块原子时代的印花布。
import React from "react";
import {
  ToonCanvas, Ctx, ToonFrame, PAL, THEME, Theme, Pt, Plan, beatGrid, cam, w2s, bg, tag, stepHeader, holdRing, drawRobot, robotButton, drawHand,
  icon, rays, ink, move, spline, text, fit, measure, shape, rrect, arrow, pointAt, irisThrough, buildRoute, routeProgress, drawPlan, zoneLabel,
  FONT, clamp, lerp, seg, ss, eio, pop, tint, twos,
} from "../../kit/midcentury-toon";

const { BEAT } = beatGrid(132);
const TH: Theme = { ...THEME, product: PAL.teal, productD: PAL.tealD, accent: PAL.coral };
const COL = PAL.avocado;
const T_PRESS = 1.8, T_REL = 2.7, CUT = 3.1; // 按下、松开、进平面图（秒）

const PLAN: Plan = {
  y0: 235, y1: 990, dock: [330, 990],
  zones: [
    { name: "客厅", x0: 170, x1: 1060, color: PAL.pink },
    { name: "走廊", x0: 1060, x1: 1280, color: PAL.paper },
    { name: "厨房", x0: 1280, x1: 1750, color: PAL.avocadoL, checks: true },
  ],
  rug: { x: 700, y: 700, rx: 280, ry: 170, color: PAL.blueL },
  items: [
    { shape: "sofa", x: 440, y: 440, s: 140, color: PAL.white, accent: PAL.plum },
    { shape: "boomerang", x: 760, y: 760, s: 100, rot: 0.15, color: PAL.brownL },
    { shape: "plant", x: 930, y: 330, s: 48, color: PAL.avocadoD },
    { shape: "table", x: 1515, y: 610, s: 74, color: PAL.white, accent: PAL.mustard },
  ],
};

function drawPress(ctx: Ctx, f: ToonFrame, u: number): Pt {
  const { W, H } = f;
  bg(ctx, COL);
  const c = { cx: 960, cy: lerp(480, 545, ss(seg(u, 0, 1.1))), z: 1 };
  ctx.save(); cam(ctx, W, H, c);
  rays(ctx, 960, 760, 28, 1400, tint(COL, 0.25), { rot: u * 0.05, alpha: 0.6 });
  const PX = 960, PY = 808, S = 2.3, btn = robotButton(PX, PY, S);
  const pressed = u >= T_PRESS && u < T_REL + 0.05;
  drawRobot(ctx, PX, PY, { s: S, light: u >= T_REL ? 1 : 0, press: pressed ? 1 : 0, colors: { product: TH.product, productD: TH.productD } });
  holdRing(ctx, btn, 120, 50, seg(u, T_PRESS, T_PRESS + 2 * BEAT), TH);
  // 手从右上伸进来、悬停、抬腕预备、按下、按住、松开回弹
  const enter = 1 - Math.pow(1 - seg(u, 0.3, 0.75), 3), hover = Math.sin(u * 5) * 6;
  const pre = ss(seg(u, 1.2, 1.6)), down = eio(seg(u, 1.65, T_PRESS)), rel = ss(seg(u, T_REL - 0.02, T_REL + 0.18));
  const fy = lerp(180, btn[1] - 140, enter) + (u < 1.2 ? hover : 0) - pre * 50 + down * 90 * (1 - rel) + rel * -70;
  const rk = seg(u, T_REL + 0.05, T_REL + 0.4), relB = Math.sin(Math.PI * rk) * Math.exp(-3 * rk);
  const wristA = Math.PI / 2 + 0.28 - pre * 0.45 + down * 0.45 * (1 - rel) - relB * 0.35;
  const Wr: Pt = [btn[0] + 12 + (1 - enter) * 420, fy - 60];
  const fa = -0.68 + pre * 0.08, el: Pt = [Wr[0] + Math.cos(fa) * 290, Wr[1] + Math.sin(fa) * 290];
  const sh: Pt = [el[0] + Math.cos(-0.1) * 1100, el[1] + Math.sin(-0.1) * 1100];
  const armP = spline([sh, [(sh[0] + el[0]) / 2, (sh[1] + el[1]) / 2], el, [(el[0] + Wr[0]) / 2, (el[1] + Wr[1]) / 2], Wr], false, 8);
  ink(ctx, armP, 72, { seed: 882, taper: false, wob: 0.04 });
  ink(ctx, move(armP, 5, 4), 56, { seed: 883, taper: false, color: PAL.coral, wob: 0.03 });
  ink(ctx, [[el[0] - 16, el[1] + 18], [el[0] + 10, el[1] + 4]], 4, { seed: 885, color: PAL.coralD });
  const cd = [Math.cos(fa), Math.sin(fa)], cn = [-cd[1], cd[0]], cc = [Wr[0] + cd[0] * 26, Wr[1] + cd[1] * 26];
  ink(ctx, [[cc[0] + cn[0] * 30, cc[1] + cn[1] * 30], [cc[0] - cn[0] * 30, cc[1] - cn[1] * 30]], 5, { seed: 884, color: PAL.coralD, taper: false });
  drawHand(ctx, Wr[0], Wr[1], wristA, "point", 1, 2.6);
  ctx.restore();
  const tg = tag(ctx, u, 0.9, "按住一秒", 80, 250, { maxW: 520, theme: TH });
  if (tg) { ctx.save(); ctx.globalAlpha = clamp(seg(u, 0.9, 1.04)); icon(ctx, "clock", tg.x + tg.w + 60, tg.y + tg.h / 2, 90, { main: TH.accent }); ctx.restore(); }
  stepHeader(ctx, u, 0, "按下开始", 3, { total: 3, theme: TH });
  return w2s(btn[0], btn[1], c, W, H);
}

function drawPayoff(ctx: Ctx, f: ToonFrame, u: number) {
  const { W, H } = f, R = buildRoute(PLAN);
  const prog = routeProgress(R, u, { start: 0.05, perimEnd: 0.45, zoneTimes: [0.5, 1.15, 1.8], homeAt: 2.7, homeEnd: 3.3 });
  const h = pointAt(R.pts, Math.max(0.0008, prog));
  // 招牌镜头：从路线头部 2.6 倍拉回全景，同时 -0.1 弧度反向转正
  const zk = ss(seg(u, 0.1, 1.1));
  const c = { cx: lerp(h.x, 960, zk), cy: lerp(h.y, 590, zk), z: Math.exp(lerp(Math.log(2.6), 0, zk)), r: lerp(-0.1, 0, zk) };
  bg(ctx, TH.paper);
  ctx.save(); cam(ctx, W, H, c);
  drawPlan(ctx, PLAN, prog, (x, y, ang) => drawRobot(ctx, x, y, { view: "top", s: 0.44, ang, brush: twos(u) * 9, colors: { product: TH.product, productD: TH.productD } }), TH);
  [0.5, 1.15, 1.8].forEach((zt, i) => zoneLabel(ctx, PLAN, i, pop(u, zt + 0.5), TH));
  ctx.restore();
  // 墨色标题条 + 指向路线的说明书箭头
  const capA = ss(seg(u, 0.4, 0.8));
  if (capA > 0) {
    const ft = fit(ctx, "小圆边走边记下房间", (p) => FONT.sans(p), 38, 700, 1, 26);
    const bw = measure(ctx, ft.lines[0], ft.font) + 60, bh = 36 + ft.px * 1.2, bx = 70, by = 40;
    ctx.save(); ctx.globalAlpha = capA;
    shape(ctx, rrect(bx, by, bw, bh, 14), { fill: TH.ink, line: 0, off: [0, 0], grain: 0.1 });
    text(ctx, ft.lines[0], bx + 30, by + 18 + ft.px * 0.92, { font: ft.font, fill: TH.paper });
    const from: Pt = [bx + bw - 30, by + bh + 8], to: Pt = [from[0] + 200, from[1] + 70];
    arrow(ctx, from, to, { u: ss(seg(u, 0.6, 1.1)), bob: (u / BEAT) % 1, bend: -0.35, w: 5, head: 24, fill: TH.accent });
    ctx.restore();
  }
}
const draw = (ctx: Ctx, f: ToonFrame) => {
  const t = f.t;
  if (t < CUT) { drawPress(ctx, f, t); return; }
  // 按钮圆形转场：开始键张开成平面图（0.28 秒，圆从半径 40 长满画面）
  const k = eio(seg(t, CUT, CUT + 0.28));
  if (k >= 1) { drawPayoff(ctx, f, t - CUT); return; }
  irisThrough(ctx, f.W, f.H, k, [f.W / 2, f.H / 2], () => drawPress(ctx, f, CUT - 1e-3), () => drawPayoff(ctx, f, t - CUT), { r0: 40, theme: TH });
};

const D3: React.FC = () => <ToonCanvas draw={draw} />;
export default D3;
