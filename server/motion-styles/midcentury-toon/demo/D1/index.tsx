// 示范 D1（宣传类开场 → 第一步）：芥末黄放射光芒上，纸箱像幕布一样打开，产品跳出来，点题字从左往右写出；
// 编号徽章盖在产品上，镜头穿过徽章进入第一步：蓝灰色面上讲解员跪着把充电座推到墙边，右上圆形放大框里是手的特写。
import React from "react";
import {
  ToonCanvas, Ctx, ToonFrame, PAL, THEME, Theme, Pt, beatGrid, cam, w2s, bg, floor, wall, callout, medallionStamp, tag, stepHeader,
  irisThrough, pill, sunburst, sparkleRing, impactLines, drawPresenter, drawRobot, drawDock, drawHand, kneelPose, blinkAt,
  shape, plane, ink, ellipse, rect, rrect, xform, spline, text, scriptText, fit, sparkle, FONT, clamp, lerp, seg, ss, eo, eio, back, twos, tint, shade,
} from "../../kit/midcentury-toon";

const { BEAT } = beatGrid(132);
const TH: Theme = { ...THEME, product: PAL.teal, productD: PAL.tealD, accent: PAL.coral };
const HOOK = PAL.mustard, STEP1 = PAL.blue;
const robotCols = { product: TH.product, productD: TH.productD };
const CUT = 9.5 * BEAT; // 进第一步的切点（≈4.32 秒）

// ---------------------------------------------------------------- 开场：纸箱开幕
function drawHook(ctx: Ctx, f: ToonFrame, u: number): Pt {
  const { W, H } = f, BX = 1040, FY = 820, BW = 440, BH = 320;
  bg(ctx, HOOK);
  ctx.save();
  const c = { cx: 1010, cy: 560, z: lerp(1.0, 1.07, ss(u / CUT)) };
  cam(ctx, W, H, c);
  plane(ctx, rect(-600, FY - 4, W + 1200, 900), tint(HOOK, 0.35), { grain: 0.3 });
  ink(ctx, [[120, FY - 4], [1820, FY - 6]], 4, { breaks: 0.35, seed: 5 });
  // 第 3 拍：放射光芒 + 纸色圆盘回弹出来
  const sb = back(seg(u, 3 * BEAT - 0.05, 3 * BEAT + 0.32), 1.6);
  if (sb > 0) {
    sunburst(ctx, BX, FY - 170, 1500 * clamp(sb), HOOK, u);
    const r = 330 * sb;
    shape(ctx, ellipse(BX, FY - 170, r, r, 80), { fill: TH.paper, line: 0, grain: 0.15, off: [0, 0] });
    ink(ctx, ellipse(BX, FY - 170, r + 22, r + 22, 80), 4, { closed: true, seed: 9, breaks: 0.4 });
    sparkleRing(ctx, BX, FY - 170, r, seg(u, 3 * BEAT + 0.1, 3 * BEAT + 0.6), u, TH);
  }
  const bw = 1 - eio(seg(u, 3 * BEAT - 0.18, 3 * BEAT));
  if (bw > 0.01) shape(ctx, [[BX - BW / 2, FY - BH * bw], [BX + BW / 2, FY - BH * bw], [BX + BW / 2, FY], [BX - BW / 2, FY]], { fill: PAL.kraftD, line: 4, seed: 20, grain: 0.35 });
  shape(ctx, [[BX - BW / 2 - 6, FY - 26], [BX + BW / 2 + 6, FY - 26], [BX + BW / 2, FY + 6], [BX - BW / 2, FY + 6]], { fill: PAL.kraft, line: 4, seed: 21, grain: 0.35, shade: [{ pts: rect(BX + BW / 2 - 70, FY - 30, 80, 40), color: PAL.kraftD }] });
  // 第 4 拍：产品跳一下落地
  const hop = Math.sin(Math.PI * seg(u, 4 * BEAT - 0.02, 4 * BEAT + 0.34)) * 34;
  const land = seg(u, 4 * BEAT + 0.34, 4 * BEAT + 0.5);
  drawRobot(ctx, BX, FY - 26 - hop, { s: 1.42, light: u > 4 * BEAT ? 1 : 0, brush: twos(u) * 5, colors: robotCols });
  if (land > 0 && land < 1) for (let i = 0; i < 2; i++) sparkle(ctx, BX + (i ? 230 : -230), FY - 60, 30 * Math.sin(land * Math.PI), { fill: PAL.white });
  const fl = Math.sin(u * 9) * Math.exp(-u * 2.5) * 0.12;
  if (bw > 0.01) {
    const top = FY - BH * bw;
    shape(ctx, xform([[0, 0], [-BW / 2, 0], [-BW / 2 - 40, -110], [-20, -130]], BX - 2, top, -0.25 + fl), { fill: PAL.kraftL, line: 3.5, seed: 22, grain: 0.3 });
    shape(ctx, xform([[0, 0], [BW / 2, 0], [BW / 2 + 40, -110], [20, -130]], BX + 2, top, 0.25 - fl), { fill: PAL.kraftL, line: 3.5, seed: 23, grain: 0.3 });
  }
  // 箱门像幕布一样向两边打开（回弹）
  const door = (side: number, th: number) => {
    const xh = BX + (side * BW) / 2, w = BW / 2, co = Math.cos(th), sn = Math.sin(th);
    const xe = xh - side * w * co, dh = BH * 0.08 * sn, outer = co > 0;
    const pts: Pt[] = [[xh, FY - BH], [xe, FY - BH - dh], [xe, FY + dh * 0.6], [xh, FY]];
    shape(ctx, pts, { fill: outer ? PAL.kraft : PAL.kraftL, line: 4, seed: 30 + side, grain: 0.35 });
    if (outer && co > 0.15) {
      ctx.save(); ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.clip();
      ctx.translate(xh, 0); ctx.scale(co, 1); ctx.translate(-xh, 0);
      shape(ctx, ellipse(BX, FY - BH / 2, 120, 120, 48), { fill: TH.accent, line: 4, seed: 33, grain: 0.3 });
      text(ctx, "小圆", BX, FY - BH / 2 + 30, { font: FONT.slab(84), fill: PAL.white, align: "center", maxW: 200 });
      ctx.restore();
    } else if (!outer) {
      for (let k = 1; k < 5; k++) { const xx = lerp(xh, xe, k / 5); ink(ctx, [[xx, FY - BH + 26 - (dh * k) / 5], [xx, FY - 20 + (dh * 0.6 * k) / 5]], 2.2, { seed: 34 + side * 7 + k, color: PAL.kraftD, breaks: 0.3 }); }
    }
  };
  door(-1, lerp(0.42, Math.PI * 0.8, back(seg(u, 0, BEAT), 1.3)));
  door(1, lerp(0.2, Math.PI * 0.8, back(seg(u, BEAT * 0.4, 2 * BEAT), 1.3)));
  // 讲解员：伸手（预备）→ 一张中间画 → 第 4 拍"噔噔"张开双臂 → 胳膊落定（跟随）
  const tu = twos(u);
  const pose = tu >= 4 * BEAT + 1.3
    ? { armB: { a1: 1.95, a2: 1.72 }, armF: { a1: -0.35, a2: -0.15 }, face: "happy" as const }
    : tu >= 4 * BEAT - 1 / 12
      ? { armB: { a1: -2.25, a2: -2.05 }, armF: { a1: -0.9, a2: -1.1 }, face: "happy" as const }
      : tu >= 4 * BEAT - 3 / 12
        ? { armB: { a1: 2.95, a2: -2.7 }, armF: { a1: 0.05, a2: -0.45 }, face: "wow" as const }
        : { armB: { a1: 2.5, a2: 2.9 }, armF: { a1: 2.2, a2: 2.75 }, face: "wow" as const };
  drawPresenter(ctx, { x: 1560, y: FY + 4, s: 1.04, dir: -1, view: "q", blink: blinkAt(u, [3.3]), handB: "open", handF: "open", ...pose });
  ctx.restore();
  // 字：第一层产品名（点题字写出），第二层标题（回弹），第三层墨色胶囊
  scriptText(ctx, "认识小圆。", 130, 310, 172, { fill: TH.ink, maxW: 760, u: seg(u, 4 * BEAT, 4 * BEAT + 0.55) });
  const k2 = back(seg(u, 5 * BEAT, 5 * BEAT + 0.3)), k3 = back(seg(u, 6 * BEAT, 6 * BEAT + 0.3));
  if (k2 > 0) {
    const ft = fit(ctx, "你的新扫地机器人", (p) => FONT.slab(p), 66, 720, 2, 44);
    ctx.save(); ctx.translate(140, 410); ctx.scale(k2, k2);
    ft.lines.forEach((l, i) => text(ctx, l, 0, i * ft.px * 1.1, { font: ft.font, fill: TH.ink, plate: TH.accent, off: [5, 4] }));
    ctx.restore();
    if (k3 > 0) { ctx.save(); ctx.globalAlpha = clamp(k3); pill(ctx, "三步装好", 140, 410 + ft.lines.length * ft.px * 1.1 + 22, 32, TH); ctx.restore(); }
  }
  const fp = w2s(BX, FY - 26 - 56 * 1.42 - 20, c, W, H);
  medallionStamp(ctx, u, CUT - BEAT, fp[0], fp[1], 1, STEP1, 104, TH);
  return fp;
}

// ---------------------------------------------------------------- 第一步：把充电座推到墙边
function drawStep1(ctx: Ctx, f: ToonFrame, u: number) {
  const { W, H } = f, b = (x: number) => x * BEAT, col = STEP1;
  bg(ctx, col);
  const FY = 820, WX = 1345;
  // 推：预备（往回拉）1.6～2.4 拍，2.9～3.5 拍推到位，跟随（回弹 8 px）
  const pullK = ss(seg(u, b(1.6), b(2.4))), pushK = eo(seg(u, b(2.9), b(3.5))), rec = Math.sin(Math.PI * seg(u, b(3.5), b(3.9))) * 8;
  const dockX = 1180 - pullK * 24 + pushK * (WX - 64 - 1180 + 24) - rec;
  const c = { cx: lerp(960, 1120, ss(seg(u, 0, b(4)))), cy: 600, z: lerp(1.12, 1.26, ss(u / 4)) };
  ctx.save(); cam(ctx, W, H, c);
  floor(ctx, col, FY);
  wall(ctx, col, WX, FY, TH);
  const OX = WX + 90, OY = 660;
  shape(ctx, rrect(OX - 30, OY - 44, 60, 88, 10), { fill: TH.paper, line: 3.5, seed: 804 });
  ([[-9, -14], [9, -14], [-9, 14], [9, 14]] as Pt[]).forEach(([dx, dy]) => shape(ctx, rrect(OX + dx - 3, OY + dy - 8, 6, 16, 2), { fill: TH.ink, line: 0, off: [0, 0], grain: 0 }));
  ink(ctx, spline([[dockX + 50, FY - 20], [dockX + 100, FY - 4], [lerp(dockX + 110, OX - 30, 0.6), FY - 30], [dockX + 120, FY - 10]], false, 8), 5, { seed: 805, taper: false });
  drawDock(ctx, dockX, FY, 0.9, 0, { face: TH.product });
  const reach = dockX - 58, hy = FY - 92;
  const face = u >= b(3.5) ? "happy" : "neutral";
  drawPresenter(ctx, kneelPose(1040, FY, 1.0, [reach, hy], [reach - 18, hy + 22], face, { blink: blinkAt(u, [0.9]) }));
  ctx.restore();
  // 圆形放大框：手按在座子背面推过去（第 2 拍弹出）
  const CX = 1440, CY = 330, R = 250;
  callout(ctx, u, b(2), CX, CY, R, (g) => {
    const x = -120 - pullK * 30 + pushK * 150 - rec * 1.2;
    plane(g, rect(-400, 90, 800, 400), shade(col, 0.16), { grain: 0.3 });
    plane(g, rect(150, -400, 400, 490), tint(col, 0.25), { grain: 0.25 });
    ink(g, [[150, -400], [150, 90]], 5, { seed: 811 }); ink(g, [[-400, 90], [400, 90]], 4, { seed: 812 });
    drawDock(g, x, 90, 1.7, 0, { face: TH.product });
    drawHand(g, x - 150, 0, 0.1, "flat", 1, 2.3);
    drawHand(g, x - 160, 50, 0.05, "flat", 1, 2.3);
    impactLines(g, 174, -10, seg(u, b(3.45), b(3.9)));
  }, tint(col, 0.55), w2s(dockX, FY - 90, c, W, H), TH);
  tag(ctx, u, b(4.3), "两侧各留 50 厘米", CX, CY + R - 20, { align: "center", maxW: 520, theme: TH });
  stepHeader(ctx, u, 0, "放好充电座", 1, { total: 3, theme: TH });
}

const draw = (ctx: Ctx, f: ToonFrame) => {
  const t = f.t, k = eio(seg(t, CUT - BEAT * 0.5, CUT + BEAT * 0.4));
  if (k <= 0) { drawHook(ctx, f, t); return; }
  if (k >= 1) { drawStep1(ctx, f, t - CUT); return; }
  irisThrough(ctx, f.W, f.H, k, [f.W / 2, f.H / 2], () => drawHook(ctx, f, Math.min(t, CUT - 1e-3)),
    () => drawStep1(ctx, f, Math.max(t - CUT, 1e-3)), { num: 1, theme: TH });
};

const D1: React.FC = () => <ToonCanvas draw={draw} />;
export default D1;
