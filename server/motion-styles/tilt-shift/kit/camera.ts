// 机位：一律用 { pos, look, up, fov } 描述，按帧算。高位斜俯（45～55° 俯角、110～200 m、27～30° 竖直视角）是常态。
import * as THREE from "three";
import { clamp, eio, lerp } from "./lib";

export type V3 = [number, number, number];
export type CamSpec = { pos: V3; look: V3; up?: V3; fov?: number; near?: number; far?: number };

const deg = Math.PI / 180;
/** 斜俯拍：看向 look，距离 dist 米，俯角 pitch 度（90 = 正上方），方位 az 度（0 = 从南往北看，90 = 从东往西看） */
export function oblique(look: V3, dist: number, pitch = 50, az = 0, fov = 29): CamSpec {
  const p = pitch * deg, a = az * deg;
  const h = Math.cos(p) * dist;
  return { pos: [look[0] + Math.sin(a) * h, look[1] + Math.sin(p) * dist, look[2] + Math.cos(a) * h], look, fov };
}
/** 正上方俯拍：高 h 米，yaw 度 = 画面上方朝向（0 = 北，缓慢旋转就让 yaw 随时间变） */
export function topDown(look: V3, h: number, yaw = 0, fov = 30): CamSpec {
  const y = yaw * deg;
  return { pos: [look[0], look[1] + h, look[2] + 0.01], look, up: [Math.sin(y), 0, -Math.cos(y)], fov };
}
const v = (a: V3) => new THREE.Vector3(...a);
/** 两个机位线性混合（u 自己加缓动） */
export function blendCam(a: CamSpec, b: CamSpec, u: number): CamSpec {
  const up = v(a.up ?? [0, 1, 0]).lerp(v(b.up ?? [0, 1, 0]), u).normalize();
  return {
    pos: v(a.pos).lerp(v(b.pos), u).toArray() as V3,
    look: v(a.look).lerp(v(b.look), u).toArray() as V3,
    up: up.toArray() as V3,
    fov: lerp(a.fov ?? 30, b.fov ?? 30, u),
  };
}
/**
 * 连续俯冲：从高处 a 一路降到演员高度 b。高度按对数插值（越低越慢），
 * 视线比身体先落到目标上（look 用更快的缓出）。u 0~1。
 */
export function diveCam(a: CamSpec, b: CamSpec, u: number): CamSpec {
  const e = eio(u), c = blendCam(a, b, e);
  c.pos[1] = Math.exp(lerp(Math.log(a.pos[1]), Math.log(b.pos[1]), e));
  c.look = v(a.look).lerp(v(b.look), 1 - Math.pow(1 - e, 2.5)).toArray() as V3;
  return c;
}
/** 垂直升起：高度对数增长（一开始就抬、最后减速停住）；画面上方从 b.up 渐变到北 */
export function riseCam(a: CamSpec, h1: number, u: number): CamSpec {
  const eh = 1 - Math.pow(1 - clamp(u), 2.2);
  const top = topDown(a.look, h1, 0, a.fov ?? 30);
  const c = blendCam(a, top, eio(u));
  c.pos[1] = Math.exp(lerp(Math.log(a.pos[1]), Math.log(h1), eh));
  return c;
}

/** 由 CamSpec 建 three 相机（aspect = 宽/高） */
export function toCamera(c: CamSpec, aspect: number, cam = new THREE.PerspectiveCamera()) {
  const low = c.pos[1] < 12;
  cam.fov = c.fov ?? 30; cam.aspect = aspect;
  cam.near = c.near ?? (low ? 0.08 : 1); cam.far = c.far ?? (low ? 4000 : 12000);
  cam.position.set(...c.pos); cam.up.set(...(c.up ?? [0, 1, 0]));
  cam.lookAt(...c.look);
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  return cam;
}
/** 世界点在画面上的竖直位置（0 = 底，1 = 顶）：清晰带跟随主体用 */
export function screenY(cam: THREE.PerspectiveCamera, p: V3) {
  const q = new THREE.Vector3(...p).project(cam);
  return (q.y + 1) / 2;
}
