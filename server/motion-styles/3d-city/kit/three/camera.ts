// 相机：一切是时间的确定函数。CameraState 同时喂给 3D 画布和 DOM 层的投影，两边用完全相同的参数。
// 两套机位：chaseCam（追车：贴着路线后上方跟拍，看车看路看转弯）、birdCam（俯视：绕城市一点环绕 + 可对 POI 做短促 dolly）。
import * as THREE from "three";
import { clamp, eio, lerp, seg } from "../motion";
import type { RouteSpec } from "./route";
import { drivingProgress, drivingSpeedN, routeStateAt } from "./route";

export type V3 = [number, number, number];
/** 相机状态：位置、看向的点、竖直视角（度）、荷兰滚转（弧度，追车转弯时的侧倾，默认 0） */
export type CameraState = { position: V3; target: V3; fov: number; roll?: number };
export const CAM_NEAR = 0.1;
export const CAM_FAR = 2000;

export const lerpV3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const lerpCam = (a: CameraState, b: CameraState, t: number): CameraState => ({
  position: lerpV3(a.position, b.position, t),
  target: lerpV3(a.target, b.target, t),
  fov: lerp(a.fov, b.fov, t),
  roll: lerp(a.roll ?? 0, b.roll ?? 0, t),
});

// ---------- 把 CameraState 写进一个 three.js 相机（3D 画布和 DOM 投影共用） ----------
const tmpCam = new THREE.PerspectiveCamera(35, 16 / 9, CAM_NEAR, CAM_FAR);
const tmpT = new THREE.Vector3();
const tmpV = new THREE.Vector3();
const tmpFwd = new THREE.Vector3();
const tmpUp = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export function applyCamera(camera: THREE.PerspectiveCamera, cam: CameraState, aspect: number) {
  camera.position.set(cam.position[0], cam.position[1], cam.position[2]);
  tmpT.set(cam.target[0], cam.target[1], cam.target[2]);
  if (cam.roll) {
    tmpFwd.copy(tmpT).sub(camera.position).normalize();
    tmpUp.copy(UP).applyAxisAngle(tmpFwd, cam.roll);
    camera.up.copy(tmpUp);
  } else {
    camera.up.set(0, 1, 0);
  }
  camera.lookAt(tmpT);
  camera.fov = cam.fov;
  camera.aspect = aspect;
  camera.near = CAM_NEAR;
  camera.far = CAM_FAR;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

export type Projected = { x: number; y: number; depth: number; visible: boolean };
/** 世界点 → 屏幕像素。depth 是归一化深度（>1 在相机后面）；visible = 在相机前方且在画面内（留 10% 余量） */
export function project3D(point: V3, cam: CameraState, W: number, H: number): Projected {
  applyCamera(tmpCam, cam, W / H);
  tmpV.set(point[0], point[1], point[2]).project(tmpCam);
  const x = ((tmpV.x + 1) / 2) * W, y = ((1 - tmpV.y) / 2) * H;
  const visible = tmpV.z < 1 && x > -W * 0.1 && x < W * 1.1 && y > -H * 0.1 && y < H * 1.1;
  return { x, y, depth: tmpV.z, visible };
}
export const useProject = (cam: CameraState, W: number, H: number) => (p: V3) => project3D(p, cam, W, H);

/** 相机朝向四元数（Dust 一类始终面向镜头的面片用它billboard，不用每帧 new） */
export function cameraQuaternion(cam: CameraState, out: THREE.Quaternion): THREE.Quaternion {
  applyCamera(tmpCam, cam, 16 / 9);
  return out.copy(tmpCam.quaternion);
}

// ---------- 追车机位：贴着路线后上方跟拍 ----------
export type ChaseCamOptions = {
  fps: number;
  route: RouteSpec;
  /** 这一镜要跑过的路线区间（0~1），默认整条 */
  startU?: number;
  endU?: number;
  /** 这一镜的时长（秒），决定起步 / 收尾的缓出 */
  seconds: number;
  start?: number;
  /** 车后方多远、车上方多高、往前看多远（世界单位） */
  back?: number;
  height?: number;
  ahead?: number;
  fov?: number;
  /** 转弯侧倾系数（0 关闭） */
  lean?: number;
};
export type ChaseResult = CameraState & { u: number; carPos: V3; carHeading: number; carCurvature: number; carDistance: number; speedN: number };
/**
 * 追车：car 沿路线从 startU 走到 endU，camera 在车后方 back、上方 height，看向车前方 ahead 的点；
 * 起步 / 收尾用五次缓出（eo5）软起软停，转弯时车身侧倾、相机轻微跟着滚转。返回的 carPos/carHeading 直接喂给 <Vehicle>。
 */
export function chaseCam(frame: number, o: ChaseCamOptions): ChaseResult {
  const { fps, route, startU = 0, endU = 1, seconds, start = 0, back = 11, height = 5.5, ahead = 20, fov = 50, lean = 1 } = o;
  const t = frame / fps;
  const x = seg(t, start, start + seconds);
  const p = drivingProgress(x); // 软起步、巡航、软收尾——比单纯缓动更像真车
  const u = startU + (endU - startU) * p;
  const st = routeStateAt(route, u);
  // 相机位置采样曲线上更早的一点（而不是沿当前切线直线外推），过弯时跟着路面一起转，不会切到内侧的建筑里
  const backU = Math.max(0, u - back / Math.max(1, route.length));
  const camSt = routeStateAt(route, backU);
  const camPos: V3 = [camSt.pos.x, height, camSt.pos.z];
  const lookU = clamp(u + ahead / Math.max(1, route.length));
  const lookSt = routeStateAt(route, lookU);
  const target: V3 = [lookSt.pos.x, 0.9, lookSt.pos.z];
  const roll = clamp(-st.curvature * 0.3 * lean, -0.22, 0.22);
  return {
    position: camPos, target, fov, roll,
    u, carPos: [st.pos.x, 0, st.pos.z], carHeading: st.heading, carCurvature: st.curvature, carDistance: u * route.length, speedN: drivingSpeedN(x),
  };
}

// ---------- 俯视机位：绕城市一点环绕（+ 可对 POI 做短促 dolly） ----------
/** 1D Hermite 样条经过关键帧（端点不过冲，内部点用相邻两点的斜率），t 不在 keys 的 p 字段里按首尾值夹紧 */
function hermite(ks: [number, number][], t: number): number {
  if (t <= ks[0][0]) return ks[0][1];
  if (t >= ks[ks.length - 1][0]) return ks[ks.length - 1][1];
  let i = 0;
  while (ks[i + 1][0] < t) i++;
  const [t0, v0] = ks[i], [t1, v1] = ks[i + 1];
  const tangent = (k: number) => {
    if (k <= 0 || k >= ks.length - 1) return 0;
    return (ks[k + 1][1] - ks[k - 1][1]) / (ks[k + 1][0] - ks[k - 1][0]);
  };
  const m0 = tangent(i) * (t1 - t0), m1 = tangent(i + 1) * (t1 - t0);
  const s = (t - t0) / (t1 - t0), s2 = s * s, s3 = s2 * s;
  return (2 * s3 - 3 * s2 + 1) * v0 + (s3 - 2 * s2 + s) * m0 + (-2 * s3 + 3 * s2) * v1 + (s3 - s2) * m1;
}
export type OrbitKey = { /** 归一化时间 0~1（这一镜的进度，不是秒） */ p: number; az: number; el: number; dist: number; target: V3; fov?: number };
export type OrbitDolly = { frame: number; point: V3; strength?: number };
export type BirdCamOptions = { fps: number; keys: OrbitKey[]; start?: number; seconds: number; dollies?: OrbitDolly[] };
/**
 * 俯视环绕：az（方位角°）、el（俯仰角°）、dist（离目标点距离）、target 各自按 Hermite 样条插值，
 * 像绕城市沙盘转一圈的无人机。dollies：在给定帧附近短促把目标点和距离拉向一个点（POI 卡片弹出时用），
 * 其余时间自动淡出，不影响环绕的整体节奏。
 */
export function birdCam(frame: number, o: BirdCamOptions): CameraState {
  const { fps, keys: ks, start = 0, seconds, dollies = [] } = o;
  const t = frame / fps;
  const p = clamp(seg(t, start, start + seconds));
  const az = (hermite(ks.map((k) => [k.p, k.az]), p) * Math.PI) / 180;
  const el = (hermite(ks.map((k) => [k.p, k.el]), p) * Math.PI) / 180;
  let dist = hermite(ks.map((k) => [k.p, k.dist]), p);
  const fov = hermite(ks.map((k) => [k.p, k.fov ?? 32]), p);
  const target: V3 = [hermite(ks.map((k) => [k.p, k.target[0]]), p), hermite(ks.map((k) => [k.p, k.target[1]]), p), hermite(ks.map((k) => [k.p, k.target[2]]), p)];
  for (const d of dollies) {
    const bump = ssWindow(d.frame - 6, d.frame + 14, frame) * (1 - ssWindow(d.frame + 34, d.frame + 62, frame));
    if (bump <= 0) continue;
    const k = (d.strength ?? 0.4) * bump;
    target[0] += (d.point[0] - target[0]) * k;
    target[1] += (d.point[1] + 0.6 - target[1]) * k;
    target[2] += (d.point[2] - target[2]) * k;
    dist *= 1 - 0.16 * bump;
  }
  const position: V3 = [
    target[0] + dist * Math.cos(el) * Math.sin(az),
    target[1] + dist * Math.sin(el),
    target[2] + dist * Math.cos(el) * Math.cos(az),
  ];
  return { position, target, fov };
}
function ssWindow(a: number, b: number, x: number) { const s = clamp((x - a) / Math.max(1e-9, b - a)); return s * s * (3 - 2 * s); }

/** 多段相机关键帧（秒 → CameraState），段间缓动；用于固定机位之间的切换式运镜 */
export const cameraKeys = (frame: number, fps: number, k: [number, CameraState][], ease: (x: number) => number = eio): CameraState => {
  const t = frame / fps;
  if (t <= k[0][0]) return k[0][1];
  for (let i = 0; i < k.length - 1; i++) {
    const [t0, c0] = k[i], [t1, c1] = k[i + 1];
    if (t <= t1) return lerpCam(c0, c1, ease((t - t0) / Math.max(1e-9, t1 - t0)));
  }
  return k[k.length - 1][1];
};
