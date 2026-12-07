// 微距相机：关键帧 [秒, 位置 xyz, 目标 xyz, fov, 光圈, 对焦?]，单调三次插值。换一组关键帧 = 硬切。
import * as THREE from 'three';
import { track } from './motion';
import { BOOK } from './theme';

export type Vec3 = [number, number, number];
/** 一帧的相机。世界坐标（米）：书放在原点，书脊在 z=0，读者一侧 z=+0.30，桌面 y=0 */
export type CamSpec = {
  pos: Vec3;
  target: Vec3;
  /** 竖直视角（度），横屏 16:9 时的值；常用 30，反打 56 */
  fov: number;
  /** 光圈：CoC 像素 = aperture × (1/focus − 1/z) × 系数；1.8～4，越大越浅 */
  aperture: number;
  /** 对焦距离（米），不填 = 相机到目标的距离 */
  focus?: number;
};
/** [t 秒, px, py, pz, tx, ty, tz, fov, aperture, focus?] */
export type CamKey = number[];

/** 一组关键帧 → (秒) => CamSpec */
export function camTrack(keys: CamKey[]): (t: number) => CamSpec {
  const f = track(keys.map((k) => [k[0], [...k.slice(1, 9), k[9] || 0]] as [number, number[]]));
  return (t: number) => {
    const v = f(t);
    return { pos: [v[0], v[1], v[2]], target: [v[3], v[4], v[5]], fov: v[6], aperture: v[7], focus: v[8] > 0 ? v[8] : undefined };
  };
}

/** 多组关键帧（多个镜头），按时间选当前那一组：硬切 */
export function camCuts(shots: CamKey[][]): (t: number) => CamSpec {
  const S = shots.map((k) => ({ t0: k[0][0], f: camTrack(k) }));
  return (t: number) => {
    let s = S[0];
    for (const x of S) if (t >= x.t0) s = x;
    return s.f(t);
  };
}

/** 竖屏时自动放大视角，让横向至少看到横屏的 62%（横屏原样返回） */
export function fitFov(fov: number, w: number, h: number): number {
  const a = w / h;
  if (a >= 16 / 9 - 1e-3) return fov;
  const hHalf = Math.atan(Math.tan((fov * Math.PI) / 360) * (16 / 9));
  const want = Math.atan(Math.tan(hHalf) * (a >= 1 ? 1 : 0.62));
  const v = (Math.atan(Math.tan(want) / a) * 360) / Math.PI;
  return Math.min(80, Math.max(fov, v));
}

export function focusOf(c: CamSpec): number {
  return c.focus ?? Math.hypot(c.pos[0] - c.target[0], c.pos[1] - c.target[1], c.pos[2] - c.target[2]);
}

export function applyCam(cam: THREE.PerspectiveCamera, c: CamSpec, w: number, h: number) {
  cam.position.set(...c.pos);
  cam.fov = fitFov(c.fov, w, h);
  cam.aspect = w / h;
  cam.near = 0.004;
  cam.far = 30;
  cam.up.set(0, 1, 0);
  cam.lookAt(...c.target);
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  return cam;
}

const _cam = new THREE.PerspectiveCamera();
const _v = new THREE.Vector3();
/** 书页（stage）坐标 → 屏幕像素。stage：x 左右 −0.22～0.22，y 离页面高度，z 书脊 0 → 读者 0.30 */
export function projectStage(c: CamSpec, w: number, h: number, p: Vec3): [number, number] {
  return projectWorld(c, w, h, [p[0], p[1] + BOOK.PG, p[2]]);
}
/** 世界坐标 → 屏幕像素 */
export function projectWorld(c: CamSpec, w: number, h: number, p: Vec3): [number, number] {
  applyCam(_cam, c, w, h);
  _v.set(...p).project(_cam);
  return [((_v.x + 1) / 2) * w, ((1 - _v.y) / 2) * h];
}

/** 常用机位（书页尺度），给 camTrack 当起点改。aperture/focus 已按旧版取值 */
export const SHOTS = {
  /** 从人的高度俯看合着的书 */
  desk: [0.34, 0.3, 0.98, -0.04, 0.08, 0.18, 32, 3.0],
  /** 正面低机位看整本打开的书 */
  front: [0.0, 0.27, 0.78, 0.0, 0.1, 0.1, 30, 2.6],
  /** 四分之三俯视整个跨页（翻页时用） */
  spread: [0.0, 0.13, 0.6, 0.0, 0.08, 0.1, 30, 1.8],
  /** 和角色齐眼的微距（角色在 stage z≈0.13～0.15） */
  eye: [-0.05, 0.08, 0.46, -0.06, 0.06, 0.1, 30, 2.2],
  /** 推近脸部 */
  face: [0.045, 0.045, 0.28, 0.04, 0.04, 0.15, 30, 2.5],
};
