// 装饰艺术组件库 · 针孔相机：一点、两点透视的真透视（卡桑德尔的陡角度），推拉摇移改变的是透视，而不是缩放平面。
// 世界坐标：x 向右，y 向上，z 向前（米）。相机在 (x,y,z) 看向 +z，可加 yaw（左右转）、pitch（抬头为正）、roll。
import { Pt } from "./geom";

export type Cam = {
  /** 世界点 → [屏幕 x, 屏幕 y, 深度] */
  P: (X: number, Y: number, Z: number) => [number, number, number];
  /** 某个世界点处每米多少像素（给站在那里的物体定大小） */
  scaleAt: (X: number, Y: number, Z: number) => number;
  f: number;
};

export function makeCam({ x = 0, y = 1.4, z = 0, f = 1000, yaw = 0, pitch = 0, roll = 0, W = 1920, H = 1080, ox = null as number | null, oy = null as number | null } = {}): Cam {
  const cy_ = Math.cos(yaw),
    sy_ = Math.sin(yaw),
    cp = Math.cos(pitch),
    sp = Math.sin(pitch),
    cr = Math.cos(roll),
    sr = Math.sin(roll);
  const OX = ox ?? W / 2,
    OY = oy ?? H / 2;
  const view = (X: number, Y: number, Z: number): [number, number, number] => {
    const dx = X - x,
      dy = Y - y,
      dz = Z - z;
    const ax = dx * cy_ - dz * sy_,
      az = dx * sy_ + dz * cy_;
    const by = dy * cp - az * sp,
      bz = dy * sp + az * cp;
    return [ax, by, bz];
  };
  const P = (X: number, Y: number, Z: number): [number, number, number] => {
    const [a, b, c] = view(X, Y, Z);
    const zz = Math.max(c, 0.05);
    const u = (a * f) / zz,
      v = (-b * f) / zz;
    return [OX + u * cr - v * sr, OY + u * sr + v * cr, zz];
  };
  const scaleAt = (X: number, Y: number, Z: number) => f / Math.max(view(X, Y, Z)[2], 0.05);
  return { P, scaleAt, f };
}

/** 世界里的一串点 → 屏幕点列 */
export const project = (cam: Cam, pts: [number, number, number][]): Pt[] => pts.map(([X, Y, Z]) => {
  const p = cam.P(X, Y, Z);
  return [p[0], p[1]];
});

/**
 * 把本地 w×h 的平面卡片贴到 3D 四边形上（给左上 TL、右上 TR、左下 BL 三个角），返回 SVG transform 字符串（仿射近似，适合字牌、门、牌匾这类小卡片）。
 */
export function cardTransform(cam: Cam, TL: [number, number, number], TR: [number, number, number], BL: [number, number, number], w: number, h: number) {
  const a = cam.P(...TL),
    b = cam.P(...TR),
    c = cam.P(...BL);
  return `matrix(${(b[0] - a[0]) / w} ${(b[1] - a[1]) / w} ${(c[0] - a[0]) / h} ${(c[1] - a[1]) / h} ${a[0]} ${a[1]})`;
}
