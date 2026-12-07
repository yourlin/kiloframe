// 示范 D3：重组（拉远、摇到平视、整体压暗）→ 点亮成实心全息（3 帧故障闪烁、线宽冲高、光波上行、光柱升起、转台 360°）
// → 落版：产品名回到左上，芯片栏连回零件的热点标记，右栏重量 / 价格 / 行动号召。
import React from "react";
import {
  HoloCanvas, HoloFrame, CAMS, mixCam, toPx, drawStage, chrome, telemetry, titleBlock, chip, marker, beam, plate, glitch,
  vignette, monoText, rollText, fitFont, FONT, seg, eo, eio, sine, lerp, clamp, BEAT,
} from "../../kit/hologram-hud";
import { ebike } from "../D1/ebike";
import { PRODUCT, SPECS, HUE, ACCENT, TL_TEXT, railY } from "../D1/content";

const H0 = 2.0;          // 点亮
const H1 = H0 + 2.4;     // 转台一圈结束
const LK = H1;           // 落版开始
const FOOT = [{ label: "Weight", value: "17.4", unit: "kg" }, { label: "From", value: "1,990", unit: "EUR" }];

function draw(ctx: CanvasRenderingContext2D, f: HoloFrame) {
  const { t, frame, W, H, T, holo } = f, u = T.u;
  const model = ebike(), Y = model.ymax / 1.02;
  // 相机：从远景拉到平视 → 点亮时转台 + 往上摇 0→13° + 微推 → 落版几乎静止的慢推
  const eye = CAMS.eye(model.ymax), sheet = CAMS.sheet(model.ymax);
  const start = { ...CAMS.sheet(model.ymax), yaw: 0.3, pitch: 0.1, cx: 0.42 };
  let c = mixCam(start, eye, eio(seg(t, 0, 1.4)));
  if (t >= H0) { const k = sine(seg(t, H0, H1)); c = { ...eye, pitch: lerp(0, 0.22, k), dist: lerp(3.05, 2.8, k), cx: lerp(0.6, 0.585, k) }; }
  if (t >= LK) c = mixCam({ ...eye, pitch: 0.22, dist: 2.8, cx: 0.585 }, { ...sheet, dist: lerp(3.5, 3.4, seg(t, LK, 7)) }, eio(seg(t, LK, LK + 1.5)));
  const cam = toPx(c, W, H);
  // 状态：压暗 → 点亮
  let gain = t < H0 ? lerp(1, 0.32, eio(seg(t, H0 - 0.6, H0 - 0.45))) : 1 + 0.5 * Math.exp(-(t - H0) * 3);
  const solid = eo(seg(t, H0, H0 + 0.35));
  const spin = t >= H0 && t < H1 ? eio(seg(t, H0, H1)) * Math.PI * 2 : 0;
  const glitchAmt = t >= H0 && t < H0 + 0.13 ? 1 - (t - H0) / 0.13 : 0;
  const wave = t >= H0 && t < H0 + 1.4 ? { y: lerp(-0.1, 1.35, eio(seg(t, H0, H0 + 1.3))) * Y, w: 0.07 } : null;
  const flash: Record<string, number> = {};
  SPECS.forEach((s, j) => { const tt = LK + 0.5 + j * BEAT / 2; flash[s.part] = t >= tt && t < tt + 0.16 ? 1 : 0; });
  drawStage(ctx, T, cam, t, { spin, padAlpha: t < H0 ? gain : 1 });
  // 转台时投影要跟着转：用引擎同样的旋转包一层
  const proj = (x: number, y: number, z: number, o: Float32Array | number[]) => {
    const cs = Math.cos(spin), sn = Math.sin(spin);
    return info0.project(x * cs + z * sn, y, -x * sn + z * cs, o);
  };
  const info0 = holo.draw(ctx, model, cam, {
    hue: T.hue, solid, spin, gain, wave, flash, scanOffset: frame,
    lineWidth: 1.3 * u * (1 + (t >= H0 ? 0.5 * Math.exp(-(t - H0) * 1.2) + 0.12 * solid : 0)),
  });
  // 光柱在主体下面更好看：这里叠加画（加色），透明度跟着点亮
  if (solid > 0) beam(ctx, T, proj, solid, t, { y1: 1.25 * Y });
  // 侧栏芯片（三条参数一直在），重组时跟着压暗
  SPECS.forEach((s, j) => chip(ctx, T, 110 * u, railY(j, 3, u), s, t < H0 ? Math.max(0.5, gain) : 1, { index: String(j + 1).padStart(2, "0"), w: 360 }));
  // 落版
  if (t >= LK) {
    const tb = seg(t, LK + 0.25, LK + 0.9);
    titleBlock(ctx, T, 110 * u, 262 * u, PRODUCT, { roll: seg(t, LK + 0.25, LK + 0.75), sub: 1, tag: 1, frame }, tb);
    SPECS.forEach((s, j) => {
      const tt = LK + 0.5 + j * BEAT / 2, lp = seg(t, tt, tt + 0.2);
      marker(ctx, T, info0.anchor[s.part], String(j + 1).padStart(2, "0"), lp, t > tt ? seg(t, tt, tt + 0.6) : 0, model.byId[s.part].tagDir ?? 1);
    });
    footer(ctx, f, t);
  }
  const status = t < H0 - 0.5 ? "RECOMPILING" : t < LK ? "HOLO SOLID  ·  360°" : "SPEC SHEET  ·  READY";
  chrome(ctx, T, { tl: TL_TEXT, tr: status, px: -cam.yaw * 200, alpha: t < H0 ? Math.max(0.35, gain) : 1, ...telemetry(cam, frame, 1.16 * Y) });
  vignette(ctx, T, 0.5);
  glitch(ctx, T, glitchAmt, frame * 7.3);
}

// 右栏：重量 / 价格逐项滚入（间隔一拍），最后是强调色描边的行动号召
function footer(ctx: CanvasRenderingContext2D, f: HoloFrame, t: number) {
  const { T, W, frame } = f, u = T.u, x = W - 410 * u, w = 330 * u;
  plate(ctx, T, x - 20 * u, 540 * u, w + 40 * u, 360 * u, seg(t, LK + 0.8, LK + 1.1));
  ctx.save(); ctx.globalCompositeOperation = "lighter"; ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  FOOT.forEach((it, j) => {
    const tt = LK + 1.0 + j * BEAT, r = seg(t, tt, tt + 0.3), roll = seg(t, tt, tt + 0.5);
    if (r <= 0) return;
    const y = (560 + j * 150) * u;
    ctx.strokeStyle = T.line(0.8 * r); ctx.lineWidth = 1.4 * u; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w * eo(r), y); ctx.stroke();
    ctx.font = `${20 * u}px ${FONT.mono}`; ctx.fillStyle = T.dim(r); ctx.fillText(it.label.toUpperCase(), x, y + 30 * u);
    const bs = fitFont(ctx, it.value, 300, 92 * u, FONT.ui, w - 90 * u, 40 * u);
    const adv = ctx.measureText("0").width * 1.02;
    ctx.fillStyle = roll >= 1 ? T.acc(1) : T.line(0.8);
    const vw = monoText(ctx, rollText(it.value, roll, frame, 31 + j), x - 3 * u, y + 30 * u + bs * 0.86, adv);
    ctx.font = `500 ${Math.round(bs * 0.3)}px ${FONT.ui}`; ctx.fillStyle = roll >= 1 ? T.acc(0.9) : T.line(0.6);
    ctx.fillText(it.unit, x + vw + 8 * u, y + 30 * u + bs * 0.86);
  });
  const tt = LK + 2.0, r = seg(t, tt, tt + 0.35);
  if (r > 0) {
    const y = 860 * u, cta = "RESERVE NOW · SHIPS SPRING";
    ctx.letterSpacing = `${2 * u}px`;
    fitFont(ctx, cta, 600, 21 * u, FONT.ui, w - 30 * u, 14 * u);
    const tw = Math.min(w, ctx.measureText(cta).width + 30 * u);
    ctx.strokeStyle = T.acc(0.9 * r); ctx.lineWidth = 1.5 * u; ctx.strokeRect(x, y - 30 * u, tw * eo(r), 44 * u);
    ctx.fillStyle = T.acc(clamp(r * 2 - 1)); ctx.fillText(cta, x + 15 * u, y);
    ctx.letterSpacing = "0px";
  }
  ctx.restore();
}

const D3: React.FC = () => <HoloCanvas hue={HUE} accent={ACCENT} draw={draw} />;
export default D3;
