// 特效都是积木：火焰是半透明橙黄圆片每格抖动，烟是白色圆砖向外滚、变大。不用粒子系统、不用柔和渐变。
// 另有预先算好的刚体倒塌（collapse），任意跳帧结果都一样。
import React, { useMemo } from "react";
import * as THREE from "three";
import { roundGeo } from "./bricks";
import { BRICK, FLAME } from "./theme";
import { hash, Vec3 } from "./motion";

const flameMats = FLAME.map(
  (c) => new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 3.2, transparent: true, opacity: 0.9, roughness: 0.2 }),
);
const flameGeo = [new THREE.CylinderGeometry(0.5, 0.5, 0.4, 24), new THREE.CylinderGeometry(0.32, 0.32, 0.4, 24)];

export type BrickFlameProps = {
  /** 喷口位置（火焰向下喷） */
  nozzle: Vec3;
  /** 推力 0~1（0 熄灭；点火前闪烁用 0.2~0.5） */
  thrust: number;
  /** 时间（秒，用原始 t：火焰按 24fps 逐格抖动，不按 12fps 步进） */
  t: number;
  /** 圆片数量，默认 48 */
  count?: number;
  /** 火焰长度（推力 1 时），默认 5.5 */
  length?: number;
  /** 喷口半径，默认 1.8 */
  radius?: number;
  /** 方向：-1 向下（火箭）、1 向上（篝火、蜡烛） */
  dir?: 1 | -1;
  /** 带一盏橙色点光照亮周围（默认有） */
  light?: boolean;
};

export const BrickFlame: React.FC<BrickFlameProps> = ({ nozzle, thrust, t, count = 48, length = 5.5, radius = 1.8, dir = -1, light = true }) => {
  if (thrust <= 0.02) return null;
  const fr = Math.floor(t * 24);
  const items = Array.from({ length: count }, (_, i) => {
    const a0 = hash(i * 3.1) * Math.PI * 2, s = hash(i * 7.7), hh = hash(i * 1.9);
    const h = (hh * 0.8 + hash(fr * 13 + i) * 0.5) * length * thrust;
    const r = (radius - (h / (length * 0.76)) * (radius / 1.8)) * (0.4 + 0.6 * s) * Math.min(1, thrust * 2);
    const a = a0 + hash(fr + i * 3) * 0.8;
    const m = Math.max(0, Math.min(3, Math.floor((1 - h / (length * thrust + 0.01)) * 3.2 + hash(fr * 7 + i) * 0.8)));
    const sc = 0.7 + hash(fr * 5 + i) * 0.6;
    return { p: [nozzle[0] + Math.cos(a) * Math.max(0, r), nozzle[1] + dir * h, nozzle[2] + Math.sin(a) * Math.max(0, r)] as Vec3, m, sc, g: i % 3 ? 0 : 1 };
  });
  return (
    <group>
      {items.map((f, i) => (
        <mesh key={i} geometry={flameGeo[f.g]} material={flameMats[f.m]} position={f.p} scale={[f.sc, 1, f.sc]} />
      ))}
      {light ? <pointLight color="#ff8a3a" intensity={thrust * (600 + hash(fr) * 300)} distance={60} decay={2} position={[nozzle[0], nozzle[1] + dir * 2, nozzle[2]]} /> : null}
    </group>
  );
};

export type BrickSmokeProps = {
  /** 烟的中心（地面上） */
  center: Vec3;
  /** 距离开始冒烟过了几秒（< 0 不显示） */
  age: number;
  /** 圆砖数量，默认 46 */
  count?: number;
  /** 向外扩散多远，默认 6~16 */
  spread?: number;
  /** 颜色，默认白 */
  color?: string;
};

/** 烟：白色圆砖（大的 2×2、小的 1×1）从中心向外滚、慢慢长大，4.5 秒内陆续冒出 */
export const BrickSmoke: React.FC<BrickSmokeProps> = ({ center, age, count = 46, spread = 1, color = "white" }) => {
  const puffs = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        big: hash(i * 5.3) < 0.55,
        a: hash(i * 2.7) * Math.PI * 2,
        t0: hash(i * 9.1) * 4.5,
        sp: (6 + hash(i * 4.4) * 10) * spread,
      })),
    [count, spread],
  );
  return (
    <group>
      {puffs.map((s, i) => {
        const a = age - s.t0;
        if (a < 0) return null;
        const d = s.sp * (1 - Math.exp(-a * 1.2));
        const grow = Math.min(1.6, 0.35 + a * 0.9);
        return (
          <RoundSmoke
            key={i}
            big={s.big}
            color={color}
            position={[center[0] + Math.cos(s.a) * (2 + d), center[1] + a * 0.5 * (s.big ? 1 : 1.6), center[2] + Math.sin(s.a) * (2 + d) * 0.8]}
            rotY={s.a}
            scale={grow}
          />
        );
      })}
    </group>
  );
};
const RoundSmoke: React.FC<{ big: boolean; color: string; position: Vec3; rotY: number; scale: number }> = ({ big, color, position, rotY, scale }) => {
  return (
    <mesh geometry={roundGeo(big ? 1 : 0.5, big ? BRICK : BRICK * 0.66)} position={position} rotation={[0, rotY, 0]} scale={scale} castShadow>
      <meshPhysicalMaterial color={color === "white" ? "#f4f4f1" : color} roughness={0.3} clearcoat={0.8} clearcoatRoughness={0.1} />
    </mesh>
  );
};

// —— 刚体倒塌 ——
export type CollapseBody = { pos: Vec3; half: Vec3 };
export type CollapseOpts = {
  /** 每块的初始质心和半尺寸（世界坐标） */
  bodies: CollapseBody[];
  /** 倾倒的支点（底边上的一点） */
  pivot: Vec3;
  /** 倒向哪边：+1 朝 +x，-1 朝 -x */
  side?: 1 | -1;
  /** 地面高度 */
  ground?: number | ((x: number, z: number) => number);
  /** 重力（玩具尺度调低更好看），默认 420 */
  gravity?: number;
  /** 反弹，默认 0.28 */
  restitution?: number;
  seed?: number;
};
export type CollapseResult = {
  /** 倒塌开始后 lt 秒，第 k 块的位置（质心）和朝向 */
  at: (k: number, lt: number) => { pos: THREE.Vector3; quat: THREE.Quaternion };
  /** 最后静止的位置 */
  rest: (k: number) => { pos: THREE.Vector3; quat: THREE.Quaternion };
};

const collapseCache = new Map<string, CollapseResult>();
/**
 * 先整体绕底边倾倒（角度到 0.38 弧度），再散开成独立刚体：重力、地面弹跳、摩擦、躺平、互相推开。
 * 在 240Hz 上预先模拟 4 秒、每秒 24 个采样；同样的参数只算一次。
 */
export function collapse(o: CollapseOpts): CollapseResult {
  const key = JSON.stringify(o, (_k, v) => (typeof v === "function" ? "fn" : v));
  const hit = collapseCache.get(key);
  if (hit) return hit;
  const G = o.gravity ?? 420, REST = o.restitution ?? 0.28, side = o.side ?? 1;
  const groundY = typeof o.ground === "function" ? o.ground : () => (o.ground as number) ?? 0;
  let s = (o.seed ?? 23) * 9301 + 1;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const DT = 1 / 240, SIM_T = 4.0, SAMPLE = 24;
  const pivot = new THREE.Vector3(...o.pivot);
  const init = o.bodies.map((b) => new THREE.Vector3(...b.pos));
  const top = Math.max(...o.bodies.map((b) => b.pos[1] + b.half[1]));
  const Hc = (top - o.pivot[1]) / 2;
  const axis = new THREE.Vector3(0, 0, 1);
  let th = 0.07, om = 0;
  const tips: number[] = [];
  while (th < 0.38) {
    om += (G / (Hc * 1.6)) * Math.sin(th) * DT;
    th += om * DT;
    tips.push(th);
  }
  const tipDur = tips.length * DT;
  const rigid = (p0: THREE.Vector3, ang: number) => p0.clone().sub(pivot).applyAxisAngle(axis, -ang * side).add(pivot);
  const st = o.bodies.map((b, k) => {
    const p = rigid(init[k], th);
    const r = init[k].clone().sub(pivot).applyAxisAngle(axis, -th * side);
    const v = new THREE.Vector3(0, 0, -om * side).cross(r);
    v.x += (R() - 0.3) * 6 * side;
    v.z += (R() - 0.5) * 9;
    v.y += R() * 3;
    return {
      p,
      v,
      q: new THREE.Quaternion().setFromAxisAngle(axis, -th * side),
      w: new THREE.Vector3((R() - 0.5) * 6, (R() - 0.5) * 8, -om * side + (R() - 0.5) * 4),
      rest: false,
      half: new THREE.Vector3(...b.half),
    };
  });
  const corners = [-1, 1].flatMap((a) => [-1, 1].flatMap((b) => [-1, 1].map((c) => new THREE.Vector3(a, b, c))));
  const samples: number[][][] = [];
  const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
  for (let f = 0, n = Math.round(SIM_T / DT); f <= n; f++) {
    const tt = f * DT;
    if (f % (240 / SAMPLE) === 0) samples.push(st.map((b) => [b.p.x, b.p.y, b.p.z, b.q.x, b.q.y, b.q.z, b.q.w]));
    for (const b of st) {
      if (b.rest) continue;
      b.v.y -= G * DT;
      b.p.addScaledVector(b.v, DT);
      const wl = b.w.length();
      if (wl > 1e-5) {
        _q.setFromAxisAngle(_v.copy(b.w).divideScalar(wl), wl * DT);
        b.q.premultiply(_q);
      }
      let low = Infinity, lowC = new THREE.Vector3();
      for (const c of corners) {
        _v.set(c.x * b.half.x, c.y * b.half.y, c.z * b.half.z).applyQuaternion(b.q).add(b.p);
        if (_v.y < low) {
          low = _v.y;
          lowC = _v.clone();
        }
      }
      const gy = groundY(lowC.x, lowC.z);
      if (low < gy) {
        b.p.y += gy - low;
        if (b.v.y < 0) b.v.y *= -REST;
        b.v.x *= 0.72;
        b.v.z *= 0.72;
        b.w.multiplyScalar(0.6);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(b.q);
        const ax = [new THREE.Vector3(0, Math.sign(up.y) || 1, 0), new THREE.Vector3(Math.sign(up.x) || 1, 0, 0), new THREE.Vector3(0, 0, Math.sign(up.z) || 1)];
        const best = ax.reduce((a, c) => (Math.abs(up.dot(c)) > Math.abs(up.dot(a)) ? c : a));
        _q.setFromUnitVectors(up, best);
        b.q.premultiply(new THREE.Quaternion().slerp(_q, 0.06));
        if (b.v.length() < 2.5 && wl < 1.5 && tt > 0.6) {
          b.rest = true;
          b.v.set(0, 0, 0);
          b.w.set(0, 0, 0);
          _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0).applyQuaternion(b.q), best);
          b.q.premultiply(_q);
          let lo = Infinity;
          for (const c of corners) lo = Math.min(lo, _v.set(c.x * b.half.x, c.y * b.half.y, c.z * b.half.z).applyQuaternion(b.q).add(b.p).y);
          b.p.y += groundY(b.p.x, b.p.z) - lo;
        }
      }
    }
    for (let a = 0; a < st.length; a++)
      for (let c = a + 1; c < st.length; c++) {
        const A = st[a], B = st[c];
        const dx = B.p.x - A.p.x, dz = B.p.z - A.p.z, dy = Math.abs(B.p.y - A.p.y), d = Math.hypot(dx, dz);
        if (dy < 1.4 && d < 2.6 && d > 1e-4 && (!A.rest || !B.rest)) {
          const push = (2.6 - d) * 0.5, nx = dx / d, nz = dz / d;
          if (!A.rest) {
            A.p.x -= nx * push;
            A.p.z -= nz * push;
          }
          if (!B.rest) {
            B.p.x += nx * push;
            B.p.z += nz * push;
          }
        }
      }
  }
  const fromSample = (sm: number[]) => ({ pos: new THREE.Vector3(sm[0], sm[1], sm[2]), quat: new THREE.Quaternion(sm[3], sm[4], sm[5], sm[6]) });
  const res: CollapseResult = {
    at: (k, lt) => {
      if (lt <= 0) return { pos: init[k].clone(), quat: new THREE.Quaternion() };
      if (lt < tipDur) {
        const ang = tips[Math.min(tips.length - 1, Math.floor(lt / DT))];
        return { pos: rigid(init[k], ang), quat: new THREE.Quaternion().setFromAxisAngle(axis, -ang * side) };
      }
      return fromSample(samples[Math.min(samples.length - 1, Math.round((lt - tipDur) * SAMPLE))][k]);
    },
    rest: (k) => fromSample(samples[samples.length - 1][k]),
  };
  collapseCache.set(key, res);
  return res;
}

/** 质心 → 积木原点（底面中心）：积木组件的 position 是底面中心 */
export const centerToBase = (pos: THREE.Vector3, quat: THREE.Quaternion, h: number): Vec3 => {
  const p = pos.clone().sub(new THREE.Vector3(0, h / 2, 0).applyQuaternion(quat));
  return [p.x, p.y, p.z];
};
