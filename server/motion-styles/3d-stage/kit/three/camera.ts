// 相机：一切是时间的确定函数。CameraState 同时喂给 3D 画布（CameraRig）和 DOM 层（project3D），两边用完全相同的参数。
import * as THREE from "three";
import { eio, eo5, lerp, seg } from "../motion";

export type V3 = [number, number, number];
/** 相机状态：位置、看向的点、竖直视角（度） */
export type CameraState = { position: V3; target: V3; fov: number };
export const CAM_NEAR = 0.1;
export const CAM_FAR = 400;

export const lerpV3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const lerpCam = (a: CameraState, b: CameraState, t: number): CameraState => ({
  position: lerpV3(a.position, b.position, t),
  target: lerpV3(a.target, b.target, t),
  fov: lerp(a.fov, b.fov, t),
});

type Timed = { fps: number; start?: number; seconds?: number; ease?: (x: number) => number };
const prog = (frame: number, { fps, start = 0, seconds = 4, ease = eo5 }: Timed) => ease(seg(frame / fps, start, start + seconds));

/** 推轨：from → to（位置、目标、视角一起插值），默认五次缓出、4 秒 */
export const dollyCam = (frame: number, o: Timed & { from: CameraState; to: CameraState }): CameraState => lerpCam(o.from, o.to, prog(frame, o));

/** 升降：相机升高 rise，同时目标点下压 tilt（视线往下转），看出舞台的地面和反射 */
export const craneCam = (frame: number, o: Timed & { from: CameraState; rise: number; tilt?: number }): CameraState => {
  const p = prog(frame, o);
  const { position: P, target: T } = o.from;
  return { position: [P[0], P[1] + o.rise * p, P[2]], target: [T[0], T[1] - (o.tilt ?? o.rise * 0.4) * p, T[2]], fov: o.from.fov };
};

/** 绕舞台一点缓慢环绕：degPerSec 默认 3°/秒（一镜 6 秒转 18°，刚好看出面板的厚度和地面反射的移动） */
export const orbitCam = (
  frame: number,
  o: { fps: number; center: V3; radius: number; height: number; startDeg?: number; degPerSec?: number; fov?: number; lookHeight?: number },
): CameraState => {
  const a = ((o.startDeg ?? 0) + (frame / o.fps) * (o.degPerSec ?? 3)) * (Math.PI / 180);
  return {
    position: [o.center[0] + Math.sin(a) * o.radius, o.height, o.center[2] + Math.cos(a) * o.radius],
    target: [o.center[0], o.lookHeight ?? o.center[1], o.center[2]],
    fov: o.fov ?? 35,
  };
};

/** 多段相机关键帧（秒 → CameraState），段间缓动 */
export const cameraKeys = (frame: number, fps: number, k: [number, CameraState][], ease: (x: number) => number = eio): CameraState => {
  const t = frame / fps;
  if (t <= k[0][0]) return k[0][1];
  for (let i = 0; i < k.length - 1; i++) {
    const [t0, c0] = k[i], [t1, c1] = k[i + 1];
    if (t <= t1) return lerpCam(c0, c1, ease((t - t0) / Math.max(1e-9, t1 - t0)));
  }
  return k[k.length - 1][1];
};

// ---------- 投影（DOM 层用；和画布里的相机用同一组参数） ----------
const tmpCam = new THREE.PerspectiveCamera(35, 16 / 9, CAM_NEAR, CAM_FAR);
const tmpV = new THREE.Vector3();
const tmpT = new THREE.Vector3();
const tmpE = new THREE.Euler();
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3(1, 1, 1);

/** 把 CameraState 写进一个 PerspectiveCamera（CameraRig 和 project3D 共用，保证两边一致） */
export function applyCamera(camera: THREE.PerspectiveCamera, cam: CameraState, aspect: number) {
  camera.position.set(cam.position[0], cam.position[1], cam.position[2]);
  camera.up.set(0, 1, 0);
  tmpT.set(cam.target[0], cam.target[1], cam.target[2]);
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

/** 相机朝向四元数（尘埃面片朝向相机用） */
export function cameraQuaternion(cam: CameraState, out: THREE.Quaternion): THREE.Quaternion {
  applyCamera(tmpCam, cam, 16 / 9);
  return out.copy(tmpCam.quaternion);
}

// ---------- 面板：世界里一块矩形，四角可投影 ----------
/** 一块面板在世界里的摆放：中心位置、欧拉角（弧度）、宽高。GlassPanel 和 PanelContent 共用同一个对象 */
export type PanelSpec = { position: V3; rotation?: V3; size: [number, number] };

/** 面板四角世界坐标：左上、右上、右下、左下 */
export function panelCorners(p: PanelSpec): V3[] {
  const [w, h] = p.size;
  const r = p.rotation ?? [0, 0, 0];
  tmpM.compose(tmpT.set(p.position[0], p.position[1], p.position[2]), tmpQ.setFromEuler(tmpE.set(r[0], r[1], r[2])), tmpS);
  const local: [number, number][] = [[-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2], [-w / 2, -h / 2]];
  return local.map(([x, y]) => { tmpV.set(x, y, 0).applyMatrix4(tmpM); return [tmpV.x, tmpV.y, tmpV.z] as V3; });
}

/** 面板局部点（u, v ∈ 0~1，左上为原点）→ 世界坐标 */
export function panelPoint(p: PanelSpec, u: number, v: number, lift = 0): V3 {
  const [w, h] = p.size;
  const r = p.rotation ?? [0, 0, 0];
  tmpM.compose(tmpT.set(p.position[0], p.position[1], p.position[2]), tmpQ.setFromEuler(tmpE.set(r[0], r[1], r[2])), tmpS);
  tmpV.set((u - 0.5) * w, (0.5 - v) * h, lift).applyMatrix4(tmpM);
  return [tmpV.x, tmpV.y, tmpV.z];
}

/**
 * 把单位正方形 (0,0)(1,0)(1,1)(0,1) 映射到屏幕四边形 p0..p3 的透视变换，写成 CSS matrix3d。
 * DOM 内容盒先 scale(1/pw, 1/ph) 再套它，四角就精确贴在面板四角上。
 */
export function quadMatrix3d(q: [number, number][]): string {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3;
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
  let a: number, b: number, d: number, e: number, g = 0, h = 0;
  if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) {
    a = x1 - x0; b = x3 - x0; d = y1 - y0; e = y3 - y0;
  } else {
    const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
    g = (dx3 * dy2 - dx2 * dy3) / det;
    h = (dx1 * dy3 - dx3 * dy1) / det;
    a = x1 - x0 + g * x1; b = x3 - x0 + h * x3; d = y1 - y0 + g * y1; e = y3 - y0 + h * y3;
  }
  const f = (n: number) => (Math.abs(n) < 1e-9 ? 0 : +n.toFixed(6));
  return `matrix3d(${f(a)},${f(d)},0,${f(g)},${f(b)},${f(e)},0,${f(h)},0,0,1,0,${f(x0)},${f(y0)},0,1)`;
}

export type PanelProjection = { corners: [number, number][]; cx: number; cy: number; w: number; h: number; visible: boolean };
/** 面板四角、中心的屏幕投影，和贴合后的近似宽高（像素） */
export function projectPanel(p: PanelSpec, cam: CameraState, W: number, H: number): PanelProjection {
  const cs = panelCorners(p).map((c) => project3D(c, cam, W, H));
  const c = project3D(p.position, cam, W, H);
  const dist = (i: number, j: number) => Math.hypot(cs[i].x - cs[j].x, cs[i].y - cs[j].y);
  return {
    corners: cs.map((s) => [s.x, s.y] as [number, number]),
    cx: c.x, cy: c.y,
    w: (dist(0, 1) + dist(3, 2)) / 2, h: (dist(0, 3) + dist(1, 2)) / 2,
    visible: cs.every((s) => s.depth < 1) && c.visible,
  };
}
