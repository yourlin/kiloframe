// 示范 D2：第一个部件慢讲（锁定 → 推近 → 外壳沿下管滑开、电芯发白 → 引线 → 数字滚到真值），
// 读完的卡缩进左侧芯片栏，甩镜跟着目标框跳到第二个部件（电机绕自己的轴拆开、转子定子反向转）。
import React from "react";
import {
  HoloCanvas, HoloFrame, CAMS, CamSpec, mixCam, toPx, drawStage, chrome, telemetry, targetBox, leader, specCard, chip,
  streaks, vignette, seg, eo, eio, lerp, sine,
} from "../../kit/hologram-hud";
import { ebike } from "../D1/ebike";
import { SPECS, HUE, ACCENT, TL_TEXT, railY } from "../D1/content";

const L1 = 0.15;          // 电池锁定
const L2 = 3.7;           // 电机锁定；甩镜在它前 0.45 秒开始
const WHIP0 = L2 - 0.45, WHIP1 = L2 + 0.05;

function camAt(t: number, ymax: number): CamSpec {
  const m = ebike();
  const bat = m.byId.battery.center || m.byId.battery.anchor, mot = m.byId.motor.center || m.byId.motor.anchor;
  const push = CAMS.push(bat, seg(t, L1 + 1.4, L2));
  // 推近 1.5 秒（缓入缓出），之后慢漂移
  let c = mixCam(CAMS.side(ymax), push, eio(seg(t, 0, 1.5)));
  // 甩镜：0.5 秒缓入缓出，跟着目标框到电机，然后绕电机轴环绕
  const orbit: CamSpec = { ...CAMS.orbit(mot, 0), yaw: lerp(0.35, 0.95, sine(seg(t, WHIP0, 6.0))) };
  if (t > WHIP0) c = mixCam(CAMS.push(bat, 1), orbit, eio(seg(t, WHIP0, WHIP1)));
  return c;
}
const whipK = (t: number) => (t > WHIP0 && t < WHIP1 ? Math.sin(Math.PI * seg(t, WHIP0, WHIP1)) : 0);

function draw(ctx: CanvasRenderingContext2D, f: HoloFrame) {
  const { t, frame, W, H, T, holo } = f, u = T.u;
  const model = ebike();
  const cam = toPx(camAt(t, model.ymax), W, H);
  // 拆开：电池 0.6→1.4 秒打开（一拍半），电机锁定后半拍打开；电池在甩镜前 0.5 秒合上
  const kBat = eo(seg(t, L1 + 0.6, L1 + 1.4)) * (1 - eio(seg(t, WHIP0 - 0.5, WHIP0)));
  const kMot = eo(seg(t, L2 + 0.25, L2 + 0.75));
  const explode: Record<string, number> = { battery: kBat, motor: kMot };
  const angle = { "motor-rotor": (t - L2) * 1.6 * kMot, "motor-stator": -(t - L2) * 0.9 * kMot };
  const focus = t < WHIP0 ? "battery" : "motor";
  drawStage(ctx, T, cam, t);
  const info = holo.draw(ctx, model, cam, { hue: T.hue, explode, angle, focus, dim: 0.13, scanOffset: frame });
  // ---- 第一个部件 ----
  const out1 = 1 - seg(t, WHIP0 - 0.4, WHIP0 - 0.05);
  const card = { x: W - 680 * u, y: 318 * u };
  if (out1 > 0) {
    targetBox(ctx, T, info.bbox.battery, seg(t, L1, L1 + 0.22), { alpha: out1, flash: t >= L1 && t < L1 + 0.12, tag: "TGT 01 · LOCK", pad: 22 });
    const lab = L1 + 1.2, r0 = L1 + 1.4, r1 = L1 + 2.4;
    const a = info.anchor.battery;
    leader(ctx, T, a, [lerp(a[0], card.x - 30 * u, 0.55), card.y], [card.x - 12 * u, card.y], seg(t, lab - 0.25, lab + 0.25),
      { alpha: out1, pulse: t > r1 ? seg(t, r1, r1 + 0.5) : 0 });
    specCard(ctx, T, card.x, card.y, SPECS[0], {
      reveal: seg(t, lab, lab + 0.4), roll: seg(t, r0, r1), detail: seg(t, r0, r0 + 0.6), frame, flash: t >= r1 && t < r1 + 0.1,
    }, { index: "01", alpha: out1, w: 470, big: 136 });
  }
  // 读过的卡缩成芯片，0.35 秒从 x 140 滑到 110，留到最后
  const inA = seg(t, WHIP0 - 0.25, WHIP0 + 0.1);
  if (inA > 0) chip(ctx, T, lerp(140, 110, eo(inA)) * u, railY(0, 3, u), SPECS[0], inA, { index: "01", w: 360 });
  // ---- 第二个部件 ----
  if (t > L2 - 0.05) {
    targetBox(ctx, T, info.bbox.motor, seg(t, L2, L2 + 0.22), { flash: t >= L2 && t < L2 + 0.12, tag: "TGT 02 · LOCK", pad: 22 });
    const lab = L2 + 1.0, r0 = L2 + 1.25, r1 = L2 + 1.75;
    const a = info.anchor.motor;
    leader(ctx, T, a, [lerp(a[0], card.x - 30 * u, 0.55), card.y], [card.x - 12 * u, card.y], seg(t, lab - 0.25, lab + 0.25),
      { pulse: t > r1 ? seg(t, r1, r1 + 0.5) : 0 });
    specCard(ctx, T, card.x, card.y, SPECS[1], {
      reveal: seg(t, lab, lab + 0.4), roll: seg(t, r0, r1), detail: seg(t, r0, r0 + 0.6), frame, flash: t >= r1 && t < r1 + 0.1,
    }, { index: "02", w: 470, big: 136 });
  }
  const status = t < WHIP0 + 0.25 ? "TARGET 1/3  ·  BATTERY" : "TARGET 2/3  ·  MOTOR";
  chrome(ctx, T, { tl: TL_TEXT, tr: status, px: -cam.yaw * 200, ...telemetry(cam, frame) });
  streaks(ctx, T, whipK(t), 1);
  vignette(ctx, T, 0.5);
}

const D2: React.FC = () => <HoloCanvas hue={HUE} accent={ACCENT} draw={draw} blur={whipK} />;
export default D2;
