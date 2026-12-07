// 录屏软件式镜头：一镜到底，推近、慢漂、甩镜。镜头状态 = 画面中心对准的世界坐标 (x, y) 和放大倍数 z（z ≥ 1）。
import { EASE, EaseName, lerp } from "./motion";

export type Cam = { x: number; y: number; z: number };
export type CamMove = {
  /** 开始时刻（秒） */
  t0: number;
  /** 时长（秒）。在转场遮挡下换机位用 0.1 */
  d: number;
  /** 目标：[x, y, z] */
  to: [number, number, number];
  /** 缓动：慢推 inOut/smooth，甩镜 whip，默认 inOut */
  ease?: EaseName;
};

/**
 * 关键帧镜头轨道。moves 按 t0 排序；后一个从前一个当前值出发（可以重叠，连续不跳）。
 * 缩放在对数空间插值（推拉匀速感）。drift 是录屏自动跟随那种极轻的漂移（世界单位，默认 1.2 / 0.9）。
 */
export function camTrack(start: [number, number, number], moves: CamMove[], drift = 1) {
  const ms = [...moves].sort((a, b) => a.t0 - b.t0);
  return (t: number): Cam => {
    let x = start[0], y = start[1], lz = Math.log(Math.max(1, start[2]));
    for (const m of ms) {
      if (t <= m.t0) break;
      const p = EASE[m.ease ?? "inOut"]((t - m.t0) / m.d);
      x = lerp(x, m.to[0], p); y = lerp(y, m.to[1], p); lz = lerp(lz, Math.log(Math.max(1, m.to[2])), p);
    }
    return { x: x + Math.sin(t * 0.7) * 1.2 * drift, y: y + Math.sin(t * 0.53 + 1) * 0.9 * drift, z: Math.exp(lz) };
  };
}

/** 世界坐标 → 屏幕坐标（世界单位，HUD 用） */
export const toScreen = (p: { x: number; y: number }, c: Cam, W: number, H: number) => ({ x: (p.x - c.x) * c.z + W / 2, y: (p.y - c.y) * c.z + H / 2 });

/** 方向模糊：由镜头速度算出（每 1/24 秒的屏幕位移），慢推保持清晰，只有甩镜才拖影。返回 [横, 纵] 的高斯半径 */
export function camBlur(cam: (t: number) => Cam, t: number, strength = 1): [number, number] {
  const a = cam(t), b = cam(t - 1 / 24);
  const vx = (a.x - b.x) * a.z, vy = (a.y - b.y) * a.z;
  const f = (v: number) => Math.min(36, Math.max(0, Math.abs(v) - 30) * 0.3) * strength;
  return [f(vx), f(vy)];
}
