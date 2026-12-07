// 相机工具：镜头参数按"比例"写（cx / cy 是画面宽高的 0~1），toPx 换成像素交给引擎。
import { lerp } from "./ease";
import type { HoloCam } from "./holo";

/** 比例相机：cx / cy 是 target 落在画面上的位置（0~1） */
export type CamSpec = { target: number[]; yaw: number; pitch: number; dist: number; cx: number; cy: number; roll?: number; fov?: number };

/** 两个相机之间插值；距离按对数插值，推拉速度均匀 */
export const mixCam = (A: CamSpec, B: CamSpec, w: number): CamSpec => ({
  target: A.target.map((x, i) => lerp(x, B.target[i], w)),
  yaw: lerp(A.yaw, B.yaw, w),
  pitch: lerp(A.pitch, B.pitch, w),
  dist: Math.exp(lerp(Math.log(A.dist), Math.log(B.dist), w)),
  cx: lerp(A.cx, B.cx, w),
  cy: lerp(A.cy, B.cy, w),
  roll: lerp(A.roll || 0, B.roll || 0, w),
  fov: lerp(A.fov ?? 0.6, B.fov ?? 0.6, w),
});

/** 比例 → 像素（fov 默认 0.6 弧度：窄视角，透视轻） */
export const toPx = (c: CamSpec, W: number, H: number): HoloCam => ({ ...c, cx: c.cx * W, cy: c.cy * H, fov: c.fov ?? 0.6 });

/** 模型高度 ymax 下的常用机位（模型先 normalizeModel 到默认尺寸）。都是起点，按内容改 */
export const CAMS = {
  /** 高机位 3/4，扫描面读成椭圆（片头扫描） */
  hook: (ymax = 1.02): CamSpec => ({ target: [0.05, 0.5 * ymax / 1.02, 0], yaw: 1.0, pitch: 0.24, dist: 2.7, cx: 0.56, cy: 0.54 }),
  /** 近平视 3/4，主体偏右，左边留给标题 */
  side: (ymax = 1.02): CamSpec => ({ target: [0, 0.52 * ymax / 1.02, 0], yaw: 0.42, pitch: 0.12, dist: 2.85, cx: 0.6, cy: 0.49 }),
  /** 平视侧面（重组、点亮前） */
  eye: (ymax = 1.02): CamSpec => ({ target: [0, 0.52 * ymax / 1.02, 0], yaw: 0.62, pitch: 0, dist: 3.05, cx: 0.6, cy: 0.49 }),
  /** 落版：稍远、几乎静止 */
  sheet: (ymax = 1.02): CamSpec => ({ target: [0, 0.52 * ymax / 1.02, 0], yaw: 0.62, pitch: 0.17, dist: 3.5, cx: 0.51, cy: 0.47 }),
  /** 推近某个零件（t 0~1 推完后的漂移） */
  push: (target: number[], t = 0): CamSpec => ({ target, yaw: lerp(0.66, 0.78, t), pitch: 0.2, dist: lerp(1.62, 1.5, t), cx: 0.37, cy: 0.5 }),
  /** 绕零件轴环绕（t 0~1） */
  orbit: (target: number[], t = 0): CamSpec => ({ target, yaw: lerp(-0.2, 0.8, 0.5 - 0.5 * Math.cos(Math.PI * t)), pitch: 0.14, dist: 1.35, cx: 0.48, cy: 0.5 }),
};
