// 放大镜：画中画，用第二个相机放大零件；一圈刻度 + ZOOM 读数 + 两条连到零件小圈的切线。
import { Holo, HoloCam, HoloDrawOpts, HoloInfo, WireModel } from "./holo";
import { Theme, FONT } from "./theme";
import { background } from "./hud";
import { TAU } from "./ease";

/**
 * drawLoupe(ctx, T, holo2, model, {...})：holo2 是第二个 Holo（不要和主画面共用一个）。
 * open 0~1（0.45 秒缓出打开），at 零件在主画面上的锚点，cx/cy/R 放大镜圆心和半径（像素，R 默认 225u），
 * cam 放大镜里的相机（cx/cy 用放大镜圆心），draw 主画面用的同一套姿态（explode、angle、focus…）。
 * 返回放大镜里的 HoloInfo（info.bbox 可以在镜里锁目标框）
 */
export function drawLoupe(ctx: CanvasRenderingContext2D, T: Theme, holo2: Holo, model: WireModel, o: {
  open: number; at: number[]; cx: number; cy: number; R?: number; cam: HoloCam; draw?: HoloDrawOpts; t: number; zoom?: number;
}): HoloInfo | null {
  const u = T.u, open = o.open;
  if (open <= 0.01) return null;
  const R = (o.R ?? 225 * u) * open, { cx, cy } = o, a = o.at;
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = T.line(0.6 * open); ctx.lineWidth = 1.2 * u;
  ctx.beginPath(); ctx.arc(a[0], a[1], 46 * u, 0, TAU); ctx.stroke();
  const ang = Math.atan2(cy - a[1], cx - a[0]), perp = ang + Math.PI / 2;
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(a[0] + Math.cos(perp) * 46 * u * s, a[1] + Math.sin(perp) * 46 * u * s);
    ctx.lineTo(cx + Math.cos(perp) * R * s, cy + Math.sin(perp) * R * s); ctx.stroke();
  }
  ctx.restore();
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.clip();
  ctx.fillStyle = "rgba(2,10,14,0.92)"; ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  background(ctx, T, { px: o.t * 20, py: 0, cx, cy, alpha: 1.4 });
  const info = holo2.draw(ctx, model, o.cam, { lineWidth: 1.5 * u, dim: 0.12, ...(o.draw || {}) });
  ctx.restore();
  ctx.save(); ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = T.line(0.9 * open); ctx.lineWidth = 2 * u;
  ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
  ctx.strokeStyle = T.dim(0.6 * open); ctx.lineWidth = u;
  ctx.beginPath();
  for (let i = 0; i < 90; i++) {
    const th = (i / 90) * TAU + o.t * 0.2, r2 = R + (i % 15 ? 7 : 16) * u;
    ctx.moveTo(cx + Math.cos(th) * (R + 3 * u), cy + Math.sin(th) * (R + 3 * u)); ctx.lineTo(cx + Math.cos(th) * r2, cy + Math.sin(th) * r2);
  }
  ctx.stroke();
  ctx.font = `${20 * u}px ${FONT.mono}`; ctx.fillStyle = T.line(0.85 * open); ctx.textAlign = "left"; ctx.textBaseline = "alphabetic";
  ctx.fillText(`ZOOM ×${(o.zoom ?? 4.3).toFixed(1)}`, cx - R + 10 * u, cy - R - 12 * u);
  ctx.restore();
  return info;
}
