// 相机 = 帧的函数：{position, target, fov}。镜头里按帧算出一个 CameraState 交给 <ProductShot camera>，
// 3D 层用它摆相机，DOM 层用同一组参数做纯数学投影（project3D），两层永远对得上。
import * as THREE from "three";
import { eio5, lerp } from "../motion";

export type V3 = [number, number, number];
export type CameraState = { position: V3; target: V3; fov: number };
/** 模型的摆放（和 <group position rotation scale> 一致），投影锚点时要带上 */
export type Transform = { position?: V3; rotation?: V3; scale?: number | V3 };

const D2R = Math.PI / 180;
/** 从目标点出发，距离 dist、方位角 azDeg（0 = 正前方 +z，正数往右绕）、仰角 elDeg 的机位 */
export const lookFrom = (target: V3, dist: number, azDeg: number, elDeg: number, fov = 30): CameraState => {
  const az = azDeg * D2R, el = elDeg * D2R;
  return { position: [target[0] + dist * Math.cos(el) * Math.sin(az), target[1] + dist * Math.sin(el), target[2] + dist * Math.cos(el) * Math.cos(az)], target, fov };
};

/** 英雄角度：3/4 前侧、略俯，fov 30。模型基座都在 y=0，默认看向 y=0.75（手机、盒子的中部） */
export const HERO: CameraState = lookFrom([0, 0.75, 0], 6.2, 32, 16, 30);
/** 俯拍平铺：几乎垂直向下 */
export const TOP: CameraState = lookFrom([0, 0, 0], 6.5, 0, 86, 30);
/** 推近局部：看着一个锚点（世界坐标），距离 2.2 */
export const DETAIL = (anchor: V3, dist = 2.2, azDeg = 25, elDeg = 10, fov = 28): CameraState => lookFrom(anchor, dist, azDeg, elDeg, fov);

export type OrbitOpts = { fps: number; deg0?: number; degPerSec?: number; elevDeg?: number; dist?: number; target?: V3; fov?: number };
/** 慢速环绕：从 deg0 起每秒转 degPerSec 度（一镜 15~30° 为宜） */
export const orbitCam = (frame: number, { fps, deg0 = 32, degPerSec = 3.5, elevDeg = 16, dist = 6.2, target = [0, 0.75, 0], fov = 30 }: OrbitOpts): CameraState =>
  lookFrom(target, dist, deg0 + (frame / fps) * degPerSec, elevDeg, fov);

const mixV = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** 相机关键帧（帧 → 机位），段间缓动（默认五次缓入缓出，起停稳） */
export const cameraKeys = (frame: number, keys: { frame: number; cam: CameraState }[], ease: (x: number) => number = eio5): CameraState => {
  if (frame <= keys[0].frame) return keys[0].cam;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (frame <= b.frame) {
      const t = ease((frame - a.frame) / Math.max(1, b.frame - a.frame));
      return { position: mixV(a.cam.position, b.cam.position, t), target: mixV(a.cam.target, b.cam.target, t), fov: lerp(a.cam.fov, b.cam.fov, t) };
    }
  }
  return keys[keys.length - 1].cam;
};

// ---------- 纯数学投影（DOM 层用，不碰 WebGL） ----------
const _cam = new THREE.PerspectiveCamera();
const _v = new THREE.Vector3(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _m = new THREE.Matrix4();

const applyCam = (cam: CameraState, aspect: number) => {
  _cam.fov = cam.fov; _cam.aspect = aspect; _cam.near = 0.1; _cam.far = 100;
  _cam.position.set(cam.position[0], cam.position[1], cam.position[2]);
  _cam.up.set(0, 1, 0);
  _cam.lookAt(cam.target[0], cam.target[1], cam.target[2]);
  _cam.updateMatrixWorld(true);
  _cam.updateProjectionMatrix();
};
/** 相机朝向的四元数 [x, y, z, w]（3D 层给 PerspectiveCamera 用） */
export const camQuat = (cam: CameraState): [number, number, number, number] => {
  applyCam(cam, 16 / 9);
  return [_cam.quaternion.x, _cam.quaternion.y, _cam.quaternion.z, _cam.quaternion.w];
};
/** 模型局部点 → 世界点（带 group 的 position / rotation / scale） */
export const worldOf = (point: V3, xf?: Transform): V3 => {
  _v.set(point[0], point[1], point[2]);
  if (xf) {
    const s = xf.scale ?? 1;
    typeof s === "number" ? _s.set(s, s, s) : _s.set(s[0], s[1], s[2]);
    const r = xf.rotation ?? [0, 0, 0], p = xf.position ?? [0, 0, 0];
    _e.set(r[0], r[1], r[2]); _q.setFromEuler(_e); _p.set(p[0], p[1], p[2]);
    _m.compose(_p, _q, _s);
    _v.applyMatrix4(_m);
  }
  return [_v.x, _v.y, _v.z];
};
/**
 * 3D 点 → 屏幕像素。point 是模型局部坐标，xf 是模型的摆放（不传就当世界坐标）。
 * visible：在相机前方且落在画面（外扩 10%）内；depth：到相机的距离（可用来按远近缩放标注）
 */
export function project3D(point: V3, cam: CameraState, W: number, H: number, xf?: Transform): { x: number; y: number; visible: boolean; depth: number } {
  applyCam(cam, W / H);
  const w = worldOf(point, xf);
  _v.set(w[0], w[1], w[2]);
  const depth = _v.distanceTo(_cam.position);
  _v.project(_cam);
  const visible = _v.z < 1 && Math.abs(_v.x) <= 1.1 && Math.abs(_v.y) <= 1.1;
  return { x: ((_v.x + 1) / 2) * W, y: ((1 - _v.y) / 2) * H, visible, depth };
}
