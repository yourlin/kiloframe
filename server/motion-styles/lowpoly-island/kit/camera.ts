// 相机：永远是正交等距。镜头参数只有目标点、方位角、俯角、视野大小（fh）和雾带。
// “远近”只靠 fh 变（纯正交缩放），投影永远不变：没有透视、没有视场角。
import * as THREE from "three";
import { EASE, EaseFn, lerp } from "./motion";

export type IsoCam = {
  /** 看向的点（世界坐标） */
  target: [number, number, number];
  /** 方位角（度）。默认 45 */
  az: number;
  /** 俯角（度）：30 建造、33–35 白天细节、20–25 夜晚（天空带更宽，能看到星星）、50 像地图 */
  el: number;
  /** 视野大小（世界单位，画面短边）：5–7 特写、12–16 全岛、几百 = 尺度揭示 */
  fh: number;
  /** 雾带：[起, 止]，单位是“视野高 × cot(俯角)”的比例。默认 [0.1, 0.52]；夜景低角度用 [0, 0.34] */
  hz?: [number, number];
};

export const DEG = Math.PI / 180;
export const isoCam = (o: Partial<IsoCam> = {}): IsoCam => ({ target: [0, 0.6, 0], az: 45, el: 30, fh: 14, hz: [0.1, 0.52], ...o });

/** 两个镜头插值：目标、角度线性，fh 按对数插值（缩放看起来匀速） */
export const mixCam = (a: IsoCam, b: IsoCam, u: number): IsoCam => ({
  target: [lerp(a.target[0], b.target[0], u), lerp(a.target[1], b.target[1], u), lerp(a.target[2], b.target[2], u)],
  az: lerp(a.az, b.az, u),
  el: lerp(a.el, b.el, u),
  fh: Math.exp(lerp(Math.log(a.fh), Math.log(b.fh), u)),
  hz: [lerp((a.hz ?? [0.1, 0.52])[0], (b.hz ?? [0.1, 0.52])[0], u), lerp((a.hz ?? [0.1, 0.52])[1], (b.hz ?? [0.1, 0.52])[1], u)],
});

/** 关键帧镜头：ks = [[秒, IsoCam], …]，段间默认三次缓入缓出 */
export const camKeys = (t: number, ks: [number, IsoCam][], ease: EaseFn = EASE.inOut): IsoCam => {
  if (t <= ks[0][0]) return ks[0][1];
  for (let i = 0; i < ks.length - 1; i++) {
    const [a, ca] = ks[i];
    const [b, cb] = ks[i + 1];
    if (t <= b) return mixCam(ca, cb, ease((t - a) / Math.max(1e-6, b - a)));
  }
  return ks[ks.length - 1][1];
};

/** 转台：方位角按 degPerSec 匀速转（旧版建造镜头约 9°/s，5 秒转 45°） */
export const turntable = (c: IsoCam, degPerSec: number, t: number): IsoCam => ({ ...c, az: c.az + degPerSec * t });

/** 画面里的实际视野：横屏 fh 是画面高，竖屏 fh 是画面宽（主体不会被裁掉） */
export const frustumH = (c: IsoCam, W: number, H: number) => (W >= H ? c.fh : (c.fh * H) / W);

/** 相机朝自己的方向（从目标指向相机），给朝向相机的光带用 */
export const camBack = (c: IsoCam) =>
  new THREE.Vector3(Math.cos(c.el * DEG) * Math.sin(c.az * DEG), Math.sin(c.el * DEG), Math.cos(c.el * DEG) * Math.cos(c.az * DEG));

/** 把镜头写进 three 的正交相机。返回相机到目标的距离（雾从这里算起） */
export const applyIso = (cam: THREE.OrthographicCamera, c: IsoCam, W: number, H: number) => {
  const fh = frustumH(c, W, H);
  const D = Math.max(300, fh * 3); // 相机要足够远：正交画面下缘的视线起点不能落到海面以下
  const b = camBack(c);
  cam.position.set(c.target[0] + b.x * D, c.target[1] + b.y * D, c.target[2] + b.z * D);
  cam.up.set(0, 1, 0);
  cam.lookAt(c.target[0], c.target[1], c.target[2]);
  const fw = (fh * W) / H;
  cam.left = -fw / 2;
  cam.right = fw / 2;
  cam.top = fh / 2;
  cam.bottom = -fh / 2;
  cam.zoom = 1;
  cam.near = 1;
  cam.far = D + fh * 5 + 800;
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  return { D, fh };
};

/** 世界点 → 画面像素（给 HTML 标注、标题对位用） */
export const projectIso = (c: IsoCam, p: [number, number, number], W: number, H: number): [number, number] => {
  const cam = new THREE.OrthographicCamera();
  applyIso(cam, c, W, H);
  const v = new THREE.Vector3(...p).project(cam);
  return [((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H];
};

/**
 * 构图：让世界点 p 出现在画面的 (sx, sy)（−1 左/下 … 1 右/上），返回改好目标点的镜头。
 * 目标点只在 p 所在的水平面上移动（目标高度 = p 的高度），所以雾带的位置不受影响。
 * 例：placeAt(isoCam({az: 28, el: 28, fh: 6}), [bx, 0.3, bz], 0.6, -0.75, W, H) → 浮标在右下角
 */
export const placeAt = (c: IsoCam, p: [number, number, number], sx: number, sy: number, W: number, H: number): IsoCam => {
  const fh = frustumH(c, W, H);
  const fw = (fh * W) / H;
  const a = c.az * DEG;
  const e = Math.max(5, c.el) * DEG;
  const R = [Math.cos(a), 0, -Math.sin(a)];
  const F = [-Math.sin(a), 0, -Math.cos(a)]; // 水平向里（离开相机）
  const up = (sy * fh) / 2 / Math.sin(e); // 地面上往里走 1 单位，画面上升 sin(俯角)
  const k = (i: number) => p[i] - R[i] * sx * (fw / 2) - F[i] * up;
  return { ...c, target: [k(0), p[1], k(2)] };
};
