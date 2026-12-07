// 相机运动工具：相机用"环绕参数"描述（看向哪里、多远、方位角、仰角），全部按帧计算。
// 推拉 = 改 dist，环绕 = 改 az，升降 = 改 el，聚焦 = 用零件包围盒算 target 和 dist。
import * as THREE from "three";
import { z } from "zod";
import { EASE, EaseFn } from "./motion";

export const camSpecSchema = z.object({
  /** 看向的点（模型坐标，单位同模型，一般是米） */
  target: z.tuple([z.number(), z.number(), z.number()]),
  /** 相机到 target 的距离 */
  dist: z.number().positive(),
  /** 方位角（度）：0 = 从 +Z 正面看，正值向 +X 方向绕 */
  az: z.number(),
  /** 仰角（度）：正值从上往下看 */
  el: z.number(),
  /** 竖直视场角（度），默认 28 */
  fov: z.number().optional(),
  /** 画面里的水平偏移（-1~1，正值让主体往画面左边让，给右栏标注腾地方） */
  shiftX: z.number().optional(),
  /** 画面里的竖直偏移（-1~1，正值让主体往上让） */
  shiftY: z.number().optional(),
});
export type CamSpec = z.infer<typeof camSpecSchema>;

export const DEFAULT_FOV = 28;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** 两个相机之间插值（t 已缓动） */
export const mixCam = (a: CamSpec, b: CamSpec, t: number): CamSpec => ({
  target: [lerp(a.target[0], b.target[0], t), lerp(a.target[1], b.target[1], t), lerp(a.target[2], b.target[2], t)],
  // 距离按对数插值：推拉的速度感均匀
  dist: Math.exp(lerp(Math.log(a.dist), Math.log(b.dist), t)),
  az: lerp(a.az, b.az, t),
  el: lerp(a.el, b.el, t),
  fov: lerp(a.fov ?? DEFAULT_FOV, b.fov ?? DEFAULT_FOV, t),
  shiftX: lerp(a.shiftX ?? 0, b.shiftX ?? 0, t),
  shiftY: lerp(a.shiftY ?? 0, b.shiftY ?? 0, t),
});

/**
 * 相机关键帧轨道：keys = [[帧, CamSpec], ...]，段间三次缓入缓出（镜头内连续运动）。
 * 例：camTrack(T.f, [[0, A], [T.s(3), B], [T.s(5), C]])
 */
export const camTrack = (frame: number, keys: [number, CamSpec][], ease: EaseFn = EASE.inOut): CamSpec => {
  if (frame <= keys[0][0]) return keys[0][1];
  for (let i = 0; i < keys.length - 1; i++) {
    const [f0, c0] = keys[i];
    const [f1, c1] = keys[i + 1];
    if (frame <= f1) return mixCam(c0, c1, ease((frame - f0) / Math.max(1e-6, f1 - f0)));
  }
  return keys[keys.length - 1][1];
};

/** 推拉：dist 乘以 factor（<1 推近，>1 拉远） */
export const dolly = (c: CamSpec, factor: number): CamSpec => ({ ...c, dist: c.dist * factor });

/** 环绕：方位角加 deg 度，仰角加 elDeg 度 */
export const orbit = (c: CamSpec, deg: number, elDeg = 0): CamSpec => ({ ...c, az: c.az + deg, el: c.el + elDeg });

/**
 * 聚焦一个包围盒：返回看向盒子中心的相机，距离按"盒子投影到画面上的大小"反复算出来：
 * 盒子高度占画面高度 fill（默认 0.6，正好是页眉和字幕区之间的主体区），宽度不超过画面宽度的 fill×1.2。
 * box 用 rig.assembledBox / rig.explodedBox / partsBoxAt(rig, ids, explode) 得到。
 */
export const focusBox = (
  box: THREE.Box3,
  opts: { az: number; el: number; fov?: number; fill?: number; shiftX?: number; shiftY?: number; aspect?: number },
): CamSpec => {
  const fov = opts.fov ?? DEFAULT_FOV;
  const fill = opts.fill ?? 0.6;
  const aspect = opts.aspect ?? 16 / 9;
  const c = box.getCenter(new THREE.Vector3());
  const r = box.getBoundingSphere(new THREE.Sphere()).radius || 0.1;
  let dist = r / Math.tan(THREE.MathUtils.degToRad(fov / 2)) / fill;
  const spec: CamSpec = { target: [c.x, c.y, c.z], dist, az: opts.az, el: opts.el, fov };
  const tmp = new THREE.PerspectiveCamera();
  const v = new THREE.Vector3();
  for (let it = 0; it < 5; it++) {
    applyCamSpec(tmp, { ...spec, dist }, 1000 * aspect, 1000);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      v.set(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).project(tmp);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    const k = Math.max((y1 - y0) / 2 / fill, (x1 - x0) / 2 / Math.min(0.92, fill * 1.2));
    dist *= k;
  }
  return { ...spec, dist, shiftX: opts.shiftX, shiftY: opts.shiftY };
};

/** 把 CamSpec 写进一台透视相机（就地修改，返回同一台相机） */
export const applyCamSpec = (cam: THREE.PerspectiveCamera, c: CamSpec, width: number, height: number) => {
  const az = THREE.MathUtils.degToRad(c.az);
  const el = THREE.MathUtils.degToRad(c.el);
  const t = new THREE.Vector3(c.target[0], c.target[1], c.target[2]);
  cam.fov = c.fov ?? DEFAULT_FOV;
  cam.aspect = width / height;
  cam.near = Math.max(0.01, c.dist / 50);
  cam.far = c.dist * 20 + 10;
  cam.position.set(
    t.x + c.dist * Math.cos(el) * Math.sin(az),
    t.y + c.dist * Math.sin(el),
    t.z + c.dist * Math.cos(el) * Math.cos(az),
  );
  cam.up.set(0, 1, 0);
  cam.lookAt(t);
  // 画面偏移：用 setViewOffset 平移取景框，主体在画面里左右让位，但透视不变
  const sx = c.shiftX ?? 0;
  const sy = c.shiftY ?? 0;
  if (sx || sy) cam.setViewOffset(width, height, (sx * width) / 2, (-sy * height) / 2, width, height);
  else cam.clearViewOffset();
  cam.updateProjectionMatrix();
  cam.updateMatrixWorld(true);
  return cam;
};

/** 相机到 target 的"缩放"：用来让线宽按 缩放^0.65 变化（refDist 是线宽 = 基础值时的距离） */
export const camZoom = (c: CamSpec, refDist: number) => refDist / c.dist;
