// 示范 D2（讲解类·分步教程）：芥末黄色面上，讲解员举着手机，身体不动、只有手在点；
// 右上圆形放大框里是手机屏幕的特写（点"+"→ 选家里的 Wi-Fi → 打勾），信号环从手机飞到产品，
// 细节标签在动作拍点弹出，最后下一步的编号徽章盖在产品上。
import React from "react";
import {
  ToonCanvas, Ctx, ToonFrame, PAL, THEME, Theme, Pt, beatGrid, cam, w2s, bg, floor, callout, medallionStamp, tag, stepHeader,
  signalRings, tapRipple, drawPresenter, armJoints, drawRobot, drawHand, blinkAt, icon, shape, ink, ellipse, rrect, text,
  FONT, lerp, seg, ss, pop, tint, Pose,
} from "../../kit/midcentury-toon";

const { BEAT } = beatGrid(132);
const TH: Theme = { ...THEME, product: PAL.teal, productD: PAL.tealD, accent: PAL.coral };
const COL = PAL.mustard;
const b = (x: number) => x * BEAT;

function phoneClose(g: Ctx, u: number) {
  shape(g, rrect(-120, -210, 240, 440, 30), { fill: TH.ink, line: 0, seed: 850, grain: 0.1, off: [0, 0] });
  shape(g, rrect(-100, -180, 200, 360, 12), { fill: TH.paper, line: 0, seed: 851, grain: 0.1, off: [0, 0] });
  const page2 = u >= b(4.05), done = u >= b(8);
  text(g, "小圆", 0, -138, { font: FONT.slab(30), fill: TH.ink, align: "center" });
  if (!page2) {
    const k = u >= b(3.95) && u < b(4.25) ? 0.9 : 1;
    shape(g, ellipse(0, -10, 70 * k, 70 * k, 40), { fill: TH.accent, line: 4, seed: 852 });
    text(g, "+", 0, 14, { font: FONT.slab(80), fill: PAL.white, align: "center" });
  } else {
    const sel = u >= b(4.95);
    ["家里", "访客"].forEach((n, i) => {
      const y = -80 + i * 70, on = sel && i === 0;
      shape(g, rrect(-86, y, 172, 54, 10), { fill: on ? TH.product : PAL.white, line: 3, seed: 853 + i, grain: 0.1 });
      for (let j = 0; j < 3; j++) ink(g, ellipse(-58, y + 38, 6 + j * 7, 6 + j * 7, 10, -2.4, -0.74), 3, { seed: 860 + j, color: on ? PAL.white : TH.ink, taper: false });
      text(g, n, -30, y + 37, { font: FONT.sans(26), fill: on ? PAL.white : TH.ink });
    });
    if (done) { const k = pop(u, b(8)); g.save(); g.translate(0, 110); g.scale(k, k); icon(g, "check", 0, 0, 90, { main: TH.product }); g.restore(); }
  }
  // 手指：抬起（预备）→ 点下 → 弹开（跟随），两次点按落在第 4、5 拍
  const tapAt = [b(4), b(5)], target: Pt[] = [[0, -10], [0, -53]];
  const cur = u < b(4.5) ? 0 : 1, tt = tapAt[cur], tg = target[cur];
  const pre = ss(seg(u, tt - 0.45, tt - 0.12)), down = seg(u, tt - 0.12, tt), up = ss(seg(u, tt + 0.05, tt + 0.35));
  let fx = lerp(150, tg[0] + 20, pre), fy = lerp(150, tg[1] + 70, pre) - pre * 20 + down * 20 * (1 - up) + up * 60;
  if (u > b(8.5)) { fx = 180; fy = 200; }
  drawHand(g, fx + 40, fy + 40, -2.25, "point", 1, 2.4);
  tapRipple(g, tg, seg(u, tt, tt + 0.3), TH);
}

const draw = (ctx: Ctx, f: ToonFrame) => {
  const { W, H } = f, u = f.t;
  bg(ctx, COL);
  const FY = 900;
  const c = { cx: lerp(820, 900, ss(seg(u, 0, b(6)))) + ss(seg(u, b(6), b(9))) * 120, cy: 520, z: lerp(1.05, 1.18, ss(seg(u, 0, b(5)))) };
  ctx.save(); cam(ctx, W, H, c);
  floor(ctx, COL, FY);
  // 讲解员举着手机；另一只手跟着特写里的点按做同样的动作
  const tapPh = (u >= b(3.6) && u < b(4)) || (u >= b(4.6) && u < b(5)) ? 1 : 0;
  const pose: Pose = {
    x: 660, y: FY, s: 1.18, dir: 1, view: "q", face: u < b(8) ? "focus" : "happy", look: [6, 8], blink: blinkAt(u, [1.2]),
    armF: { a1: 1.05, a2: -0.72 }, armB: { a1: 0.95, a2: -0.2 - tapPh * 0.25 }, handF: "grip", handB: "point", prop: { kind: "phone", hand: "F", rot: -0.12 },
  };
  drawPresenter(ctx, pose);
  const J = armJoints(pose, "F"), ph: Pt = [660 + (J.ha[0] + 16) * 1.18, FY + (J.ha[1] - 30) * 1.18];
  // 产品在房间另一头；信号环在第 6、7、8 拍从手机飞过去，每到一次灯闪一下
  const PX = 1420, PY = FY + 6, arrive = [6, 7, 8].map(b);
  const lit = arrive.some((a) => u >= a + 0.3 && u < a + 0.48) || u >= b(8) + 0.5;
  drawRobot(ctx, PX, PY, { s: 0.95, light: lit ? 1 : 0, colors: { product: TH.product, productD: TH.productD } });
  arrive.forEach((a) => signalRings(ctx, ph, [PX, PY - 80], seg(u, a, a + 0.42), TH));
  ctx.restore();
  const CX = 1340, CY = 330, R = 250;
  callout(ctx, u, b(2), CX, CY, R, (g) => phoneClose(g, u), tint(COL, 0.5), w2s(ph[0], ph[1], c, W, H), TH);
  tag(ctx, u, b(5), "家里的 Wi-Fi · 2.4 GHz", CX, CY + R - 20, { align: "center", maxW: 520, theme: TH });
  const pipS = w2s(PX, PY - 80, c, W, H);
  medallionStamp(ctx, u, b(12), pipS[0], pipS[1], 3, PAL.avocado, 104, TH);
  stepHeader(ctx, u, 0, "连上手机 App", 2, { total: 3, theme: TH });
};

const D2: React.FC = () => <ToonCanvas draw={draw} />;
export default D2;
