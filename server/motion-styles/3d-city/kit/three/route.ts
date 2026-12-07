// 路线：从网格节点（街道坐标，单位是 City 的 pitch 格数）生成一条平滑曲线；几何和转弯列表给相机、HUD、路线发光管共用。
// 一切是坐标的确定函数：同样的 nodes 永远生成同样的曲线，没有 Math.random。
import * as THREE from "three";

const UP = new THREE.Vector3(0, 1, 0);
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export type Turn = { dist: number; dir: "left" | "right"; node: THREE.Vector3 };
export type RouteSpec = { curve: THREE.CatmullRomCurve3; length: number; turns: Turn[] };

export type BuildRouteOptions = {
  /** 街区格距（世界单位），和 generateCity 的 pitch 保持一致，默认 16 */
  pitch?: number;
  /** 车道相对街道中心线的偏移（世界单位），默认 pitch 的 4% */
  laneOffset?: number;
};
/**
 * 由网格节点 [i, j]（街道坐标，整数或半整数）生成一条沿街道走的平滑曲线：
 * 每段先在车道偏移线上走直线，转弯前后各留 13% 格距给 CatmullRom 自然转弯（不需要手动倒角）。
 */
export function buildRoute(nodesGrid: [number, number][], opts: BuildRouteOptions = {}): RouteSpec {
  const pitch = opts.pitch ?? 16;
  const laneOffset = opts.laneOffset ?? pitch * 0.14;
  const trim = pitch * 0.22;
  const nodes = nodesGrid.map(([i, j]) => new THREE.Vector3(i * pitch, 0, j * pitch));
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < nodes.length - 1; i++) {
    const a = nodes[i], b = nodes[i + 1];
    const d = b.clone().sub(a).normalize();
    const r = d.clone().cross(UP).normalize();
    const off = r.clone().multiplyScalar(laneOffset);
    const start = a.clone().add(off), end = b.clone().add(off);
    pts.push(i === 0 ? start.clone() : start.clone().add(d.clone().multiplyScalar(trim)));
    const len = a.distanceTo(b);
    const step = Math.max(pitch * 0.5, 8);
    for (let s = step; s < len - step; s += step) pts.push(start.clone().add(d.clone().multiplyScalar(s)));
    pts.push(i === nodes.length - 2 ? end.clone() : end.clone().sub(d.clone().multiplyScalar(trim)));
  }
  const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal", 0.5);
  curve.arcLengthDivisions = 4000;
  const length = curve.getLength();
  const turns: Turn[] = [];
  let cum = 0;
  for (let i = 1; i < nodes.length - 1; i++) {
    cum += nodes[i - 1].distanceTo(nodes[i]);
    const d0 = nodes[i].clone().sub(nodes[i - 1]).normalize();
    const d1 = nodes[i + 1].clone().sub(nodes[i]).normalize();
    const cross = d0.clone().cross(d1).y;
    turns.push({ dist: cum, dir: cross > 0 ? "left" : "right", node: nodes[i].clone() });
  }
  return { curve, length, turns };
}

export const headingAt = (route: RouteSpec, u: number) => {
  const tg = route.curve.getTangentAt(clamp01(u));
  return Math.atan2(tg.x, tg.z);
};
const angDiff = (a: number, b: number) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };

export type RouteState = { pos: THREE.Vector3; tangent: THREE.Vector3; right: THREE.Vector3; heading: number; curvature: number };
/** 曲线上 u∈[0,1] 处的位置、切线、右手向量、朝向（弧度）、曲率（左转为正） */
export function routeStateAt(route: RouteSpec, u: number): RouteState {
  const uu = clamp01(u);
  const pos = route.curve.getPointAt(uu);
  const tangent = route.curve.getTangentAt(uu);
  const right = tangent.clone().cross(UP).normalize();
  const heading = Math.atan2(tangent.x, tangent.z);
  const du = 8 / Math.max(1, route.length);
  const curvature = angDiff(headingAt(route, Math.max(0, uu - du)), headingAt(route, Math.min(1, uu + du)));
  return { pos, tangent, right, heading, curvature };
}
export function routePointAt(route: RouteSpec, u: number, out = new THREE.Vector3()) {
  return out.copy(route.curve.getPointAt(clamp01(u)));
}

// ---------- 软起步 / 软收尾的路程进度 ----------
const rampShape = (t: number, w: number) => (t < 0 ? 0 : t > w ? 1 : 0.5 - 0.5 * Math.cos((Math.PI * t) / w));
const N_TABLE = 2048;
const profileCache = new Map<string, number[]>();
function buildProfile(easeIn: number, easeOut: number): number[] {
  const key = `${easeIn}:${easeOut}`;
  const cached = profileCache.get(key);
  if (cached) return cached;
  const v = (x: number) => {
    if (x <= 0 || x >= 1) return 0;
    const vin = 0.22 + 0.78 * rampShape(x, easeIn);
    const vout = 1 - rampShape(x - (1 - easeOut), easeOut);
    return vin * Math.max(0, vout);
  };
  const acc = [0];
  for (let i = 1; i <= N_TABLE; i++) { const x0 = (i - 1) / N_TABLE, x1 = i / N_TABLE; acc.push(acc[i - 1] + (0.5 * (v(x0) + v(x1))) / N_TABLE); }
  const total = acc[N_TABLE] || 1;
  const table = acc.map((a) => a / total);
  profileCache.set(key, table);
  return table;
}
/**
 * 把 0~1 的时间进度变成带软起步、软收尾的路程进度（车从静止加速、巡航、减速停下的手感），
 * 比单纯的缓动曲线更像真车：easeIn/easeOut 是起步 / 收尾各占的时间比例。<chaseCam> 内部默认用它算 u。
 */
export function drivingProgress(x: number, easeIn = 0.1, easeOut = 0.14): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const table = buildProfile(easeIn, easeOut);
  const f = x * N_TABLE, i = Math.floor(f), t = f - i;
  return table[i] * (1 - t) + table[Math.min(N_TABLE, i + 1)] * t;
}
/** 0~1 的归一化速度（和 drivingProgress 同一组 easeIn/easeOut），喂给车身姿态、尾焰、速度表 */
export function drivingSpeedN(x: number, easeIn = 0.1, easeOut = 0.14): number {
  if (x <= 0 || x >= 1) return 0;
  const d = 1 / N_TABLE;
  return clamp01((drivingProgress(Math.min(1, x + d), easeIn, easeOut) - drivingProgress(Math.max(0, x - d), easeIn, easeOut)) / (2 * d)) ;
}

// ---------- 共享的带状几何（路线发光管的地面版、尾焰轨迹都用它） ----------
/** 沿路线铺一条宽 width、离地 y 的带状几何；uv.x = 0~1 沿路线，uv.y = 0~1 横向；aDist 是沿路线的世界距离（米），给 shader 做流动动画 */
export function buildRouteRibbonGeometry(route: RouteSpec, width: number, y: number, segments = 500): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], dist: number[] = [], idx: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const p = route.curve.getPointAt(u);
    const tg = route.curve.getTangentAt(u);
    const r = tg.clone().cross(UP).normalize().multiplyScalar(width / 2);
    pos.push(p.x - r.x, y, p.z - r.z, p.x + r.x, y, p.z + r.z);
    uv.push(u, 0, u, 1);
    dist.push(u * route.length, u * route.length);
    if (i < segments) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("aDist", new THREE.Float32BufferAttribute(dist, 1));
  g.setIndex(idx);
  return g;
}
