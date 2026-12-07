// 示范 D1：扫描生长 → 产品名像数值一样滚入 → 预备目标框扫过三个系统 → 锁定第一个部件（电池）
import React from "react";
import {
  HoloCanvas, HoloFrame, CAMS, mixCam, toPx, drawStage, drawScanPlane, chrome, telemetry, titleBlock, targetBox,
  vignette, seg, eo, lerp, sine, clamp,
} from "../../kit/hologram-hud";
import { ebike } from "./ebike";
import { PRODUCT, SPECS, HUE, ACCENT, TL_TEXT } from "./content";

const LOCK = 4.8; // 第一次锁定（重拍上）

function draw(ctx: CanvasRenderingContext2D, f: HoloFrame) {
  const { t, frame, W, H, T, holo } = f, u = T.u;
  const model = ebike(), Y = model.ymax / 1.02;
  // 相机：高机位 3/4 慢环绕、往下摇到近平视，左边让给标题
  const cam = toPx(mixCam(CAMS.hook(model.ymax), CAMS.side(model.ymax), eo((t / 7) * 1.1)), W, H);
  // 扫描面 0~2.6 秒从台面升到顶（正弦缓入缓出），之后 0.35 秒淡出
  const scanY = lerp(0.2, 1.16, sine(seg(t, -0.35, 2.6))) * Y;
  const scan = t < 2.7 ? { y: scanY, band: 0.07 * Y } : null;
  const locked = t >= LOCK;
  drawStage(ctx, T, cam, t, { padAlpha: clamp(0.25 + t * 0.5) });
  const info = holo.draw(ctx, model, cam, {
    hue: T.hue, scan, scanOffset: frame, focus: locked ? "battery" : null, dim: lerp(1, 0.13, seg(t, LOCK - 0.1, LOCK + 0.2)),
  });
  if (scan) drawScanPlane(ctx, cam, W, H, scanY, { hue: T.hue, r: 1.0, rot: t * 0.3, alpha: 1 - seg(t, 2.35, 2.7) });
  // 标题：产品名 0.5 秒滚入 → 细线和型号 → 标语；锁定前收掉
  const tA = seg(t, 1.6, 2.1) * (1 - seg(t, LOCK - 0.5, LOCK - 0.1));
  titleBlock(ctx, T, 110 * u, 262 * u, PRODUCT, { roll: seg(t, 1.6, 2.1), sub: seg(t, 2.1, 2.5), tag: seg(t, 2.4, 2.8), frame }, tA);
  // 预备目标框：三个系统各闪一下（间隔半拍），"探测到 3 个系统"
  SPECS.forEach((s, j) => {
    const tt = 3.4 + j * 0.25;
    const k = seg(t, tt, tt + 0.12) * (1 - seg(t, LOCK - 0.35, LOCK - 0.05));
    targetBox(ctx, T, info.bbox[s.part], 0.35 * k, { alpha: 0.55 * k, lockK: 0.2 + 0.1 * Math.sin(t * 20 + j), pad: 10 });
  });
  // 锁定：0.22 秒缓出贴合，闪白 3 帧
  targetBox(ctx, T, info.bbox.battery, seg(t, LOCK, LOCK + 0.22), { flash: t >= LOCK && t < LOCK + 0.12, tag: "TGT 01 · LOCK", pad: 22 });
  const status = t < 2.6 ? `SCANNING  ${String(Math.round(clamp(t / 2.6) * 100)).padStart(3, "0")}%`
    : t < LOCK ? "SCAN COMPLETE  ·  3 SYSTEMS" : "TARGET 1/3  ·  BATTERY";
  chrome(ctx, T, { tl: TL_TEXT, tr: status, px: -cam.yaw * 200, ...telemetry(cam, frame, scan ? scanY : 1.16 * Y) });
  vignette(ctx, T, 0.5);
}

const D1: React.FC = () => <HoloCanvas hue={HUE} accent={ACCENT} draw={draw} />;
export default D1;
