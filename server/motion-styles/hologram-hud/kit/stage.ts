// 舞台：背景（暗场 + 微光 + 跟着相机视差的点阵）+ 投影台，一次画好。以及取景框四角的遥测文字。
import type { HoloCam } from "./holo";
import { drawPad } from "./holo";
import { background } from "./hud";
import type { Theme } from "./theme";

/**
 * drawStage(ctx, T, cam, t, o)：cam 是像素相机（toPx 之后）。点阵按 yaw / pitch 视差（慢），
 * 投影台按 0.12 rad/s 自转、转台时跟着 spin 一起转。o.padAlpha 投影台透明度（片头从 0.25 起 0.5/s 升到 1）
 */
export function drawStage(ctx: CanvasRenderingContext2D, T: Theme, cam: HoloCam, t: number,
  o: { padAlpha?: number; spin?: number; dotAlpha?: number; padScale?: number } = {}) {
  const cx = cam.cx ?? T.W / 2, cy = cam.cy ?? T.H / 2;
  background(ctx, T, { px: -cam.yaw * 260 - (cx / T.u) * 0.2, py: cam.pitch * 300, cx, cy: cy + 40 * T.u, alpha: o.dotAlpha ?? 1 });
  drawPad(ctx, cam, T.W, T.H, { hue: T.hue, rot: t * 0.12 + (o.spin || 0), alpha: o.padAlpha ?? 1, scale: o.padScale });
}

/** 取景框底部两角的遥测：左 "HOLO.0123 · Y 1.16 M"，右 "偏航° · 俯仰° · 距离 M" */
export function telemetry(cam: HoloCam, frame: number, y = 1.16) {
  return {
    bl: `HOLO.${String(frame).padStart(4, "0")}  ·  Y ${y.toFixed(2)} M`,
    br: `${(cam.yaw * 57.3).toFixed(1)}°  ·  ${(cam.pitch * 57.3).toFixed(1)}°  ·  ${cam.dist.toFixed(2)} M`,
  };
}
