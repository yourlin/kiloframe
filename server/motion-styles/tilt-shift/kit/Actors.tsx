// 会动的东西：车队（实例化）、车灯光轨、行人小人、通勤火车、屋顶霓虹招牌、云层、鸭子（近景演员示例）。
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { CURB, TownData } from "./town-data";
import { CarSample, carS, laneXZ, Sim } from "./traffic";
import { clamp, hash, lerp, mulberry } from "./lib";
import { PEOPLE, TS } from "./theme";
import { useStage } from "./Stage";

const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _o = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _s2 = new THREE.Vector3(), _c = new THREE.Color();
const Y = new THREE.Vector3(0, 1, 0);

/** 一辆要画的车。x,z 车身中心，yaw 朝向（0 = +x） */
export type CarPut = { x: number; z: number; yaw: number; type?: "car" | "taxi" | "bus" | "truck"; col: string; y?: number; hero?: boolean; brake?: boolean };

/** 模拟取样 → 车辆列表；near 只留镜头附近（[x, z, 半径]） */
export function carsFromSim(samples: CarSample[], near?: [number, number, number]): CarPut[] {
  const out: CarPut[] = [];
  for (const s of samples) {
    if (near && (Math.abs(s.x - near[0]) > near[2] || Math.abs(s.z - near[1]) > near[2])) continue;
    out.push({ x: s.x, z: s.z, yaw: s.yaw, type: s.car.type, col: s.car.col, hero: s.car.hero, brake: s.v < 0.6 });
  }
  return out;
}
/** 停车场里停着的车 */
export const parkedCars = (town: TownData): CarPut[] => town.parked.map((p) => ({ x: p.x, z: p.z, yaw: p.yaw, col: p.col, y: CURB }));

const tex = (w: number, h: number, draw: (d: Uint8Array) => void) => { const d = new Uint8Array(w * h * 4); draw(d); const t = new THREE.DataTexture(d, w, h); t.needsUpdate = true; t.colorSpace = THREE.SRGBColorSpace; return t; };
const blobTexture = () => tex(64, 64, (d) => { for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) { const r = Math.hypot(x - 31.5, y - 31.5) / 32; const a = r < 0.55 ? 0.75 - (r / 0.55) * 0.3 : Math.max(0, 0.45 * (1 - (r - 0.55) / 0.45)); const i = (y * 64 + x) * 4; d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = a * 255; } });

/** 车队：车身（清漆）、深色车窗、车轮、车底接触阴影、尾灯/刹车灯、前灯（夜里亮；hero 车白天也亮日行灯） */
export const Fleet: React.FC<{ cars: CarPut[]; max?: number }> = ({ cars, max = 3000 }) => {
  const { night } = useStage();
  const F = useMemo(() => {
    const std = (c: string, r = 0.35, cc = 0.6) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, clearcoat: cc, clearcoatRoughness: 0.15 });
    const body = new THREE.InstancedMesh(new RoundedBoxGeometry(4.3, 0.95, 1.8, 2, 0.28).translate(0, 0.72, 0), std("#ffffff"), max);
    const cab = new THREE.InstancedMesh(new RoundedBoxGeometry(2.3, 0.72, 1.62, 2, 0.22).translate(-0.25, 1.42, 0), new THREE.MeshPhysicalMaterial({ color: "#1c232c", roughness: 0.15, clearcoat: 1 }), max);
    const roof = new THREE.InstancedMesh(new RoundedBoxGeometry(1.9, 0.1, 1.4, 1, 0.04).translate(-0.3, 1.8, 0), std("#ffffff"), max);
    const busSide = std("#ffffff"); busSide.map = tex(64, 16, (d) => { for (let y = 0; y < 16; y++) for (let x = 0; x < 64; x++) { const i = (y * 64 + x) * 4; const win = y > 3 && y < 10 && x % 8 > 1; const v = win ? 28 : y > 12 ? 220 : 255; d[i] = d[i + 1] = d[i + 2] = v; d[i + 3] = 255; } });
    const busTop = std("#ffffff");
    const bus = new THREE.InstancedMesh(new THREE.BoxGeometry(11, 2.6, 2.5).translate(0, 1.6, 0), [busTop, busTop, busTop, busTop, busSide, busSide], 200);
    const van = new THREE.InstancedMesh(new THREE.BoxGeometry(5.2, 2.7, 2.3).translate(-1, 1.7, 0), std("#f2f2ee", 0.6, 0.1), 200);
    const vcab = new THREE.InstancedMesh(new RoundedBoxGeometry(2, 1.9, 2.2, 2, 0.25).translate(2.6, 1.25, 0), std("#ffffff"), 200);
    const lampF = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.1, 1.5).translate(2.02, 1.12, 0), new THREE.MeshBasicMaterial({ color: "#ffffff" }), max);
    const lampR = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.18, 1.5).translate(-2.16, 0.85, 0), new THREE.MeshBasicMaterial({ color: "#ffffff" }), max);
    const wheel = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.34, 0.34, 0.24, 12).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#1c1c1e", roughness: 0.8 }), max * 4);
    const blob = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false }), max + 400);
    blob.renderOrder = 2;
    const all = [body, cab, roof, bus, van, vcab, lampF, lampR, wheel, blob];
    for (const o of all) { o.count = 0; o.castShadow = o !== lampF && o !== lampR && o !== blob; o.receiveShadow = o !== blob; o.frustumCulled = false; }
    const g = new THREE.Group(); g.add(...all);
    return { g, body, cab, roof, bus, van, vcab, lampF, lampR, wheel, blob, all };
  }, [max]);
  useEffect(() => () => F.all.forEach((o) => o.geometry.dispose()), [F]);
  let nC = 0, nB = 0, nV = 0, nW = 0, nS = 0;
  const white = new THREE.Color("#f4f4f0"), cBrake = new THREE.Color(3.2, 0.18, 0.1);
  const shadowAt = (sx: number, sz: number) => { if (nS >= max + 400) return; _s2.set(sx, 1, sz); _o.set(_p.x, _p.y + 0.035, _p.z); _m2.compose(_o, _q, _s2); F.blob.setMatrixAt(nS++, _m2); };
  for (const c of cars) {
    _q.setFromAxisAngle(Y, c.yaw); _p.set(c.x, c.y ?? 0, c.z); _m.compose(_p, _q, _s); _c.set(c.col);
    if (c.type === "bus") { if (nB < 200) { F.bus.setMatrixAt(nB, _m); F.bus.setColorAt(nB, _c); nB++; shadowAt(12.4, 3.4); } continue; }
    if (c.type === "truck") { if (nV < 200) { F.van.setMatrixAt(nV, _m); F.vcab.setMatrixAt(nV, _m); F.vcab.setColorAt(nV, _c); nV++; shadowAt(8.6, 3.2); } continue; }
    if (nC >= max) continue;
    F.body.setMatrixAt(nC, _m); F.body.setColorAt(nC, _c); F.cab.setMatrixAt(nC, _m); F.roof.setMatrixAt(nC, _m); F.roof.setColorAt(nC, c.hero ? white : _c);
    shadowAt(5.0, 2.5);
    for (const [wx, wz] of [[1.38, 0.8], [1.38, -0.8], [-1.38, 0.8], [-1.38, -0.8]]) { _o.set(wx, 0.34, wz).applyQuaternion(_q).add(_p); _m2.compose(_o, _q, _s); F.wheel.setMatrixAt(nW++, _m2); }
    F.lampR.setColorAt(nC, c.brake ? cBrake : new THREE.Color(0.35, 0.03, 0.03).lerp(cBrake, night * 0.6));
    F.lampR.setMatrixAt(nC, _m);
    F.lampF.setColorAt(nC, c.hero ? new THREE.Color(2.6, 2.5, 2.2) : new THREE.Color(3.2, 2.9, 2.3).multiplyScalar(night));
    if (!c.hero && night < 0.03) _m.makeScale(0, 0, 0);
    F.lampF.setMatrixAt(nC, _m);
    nC++;
  }
  F.body.count = F.cab.count = F.roof.count = F.lampF.count = F.lampR.count = nC; F.bus.count = nB; F.van.count = F.vcab.count = nV; F.wheel.count = nW; F.blob.count = nS;
  for (const o of F.all) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; }
  return <primitive object={F.g} />;
};

/** 一条光轨：pts 从旧到新的 [x, z]；kind head 暖白前灯 / tail 红尾灯；I 亮度（夜里 2～3）；w 宽（米） */
export type Ribbon = { pts: [number, number][]; kind: "head" | "tail"; I: number; w?: number; y?: number };

/** 模拟车流的长曝光光轨：每辆车从 clock - shutter 到 clock 拉一条前灯带和一条尾灯带 */
export function simTrails(S: Sim, clock: number, shutter: number, I: number, w = 0.9, near?: [number, number, number]): Ribbon[] {
  const out: Ribbon[] = [];
  if (I <= 0.02) return out;
  for (const c of S.cars) {
    const s = carS(S, c, clock); if (s === null) continue;
    const s0 = carS(S, c, clock - shutter) ?? s; if (s - s0 < 0.5) continue;
    const L = S.lanes[c.lane], a = laneXZ(L, s0), b = laneXZ(L, s);
    if (near && (Math.abs(b[0] - near[0]) > near[2] || Math.abs(b[1] - near[1]) > near[2])) continue;
    out.push({ pts: [a, b], kind: "head", I, w });
    out.push({ pts: [laneXZ(L, s0 - c.len), laneXZ(L, s - c.len)], kind: "tail", I: I * 1.2, w: w * 0.9 });
  }
  return out;
}

/** 光轨（加法混合，尾部渐隐）。长曝光：黄昏、黎明、夜里车灯在路上画线 */
export const Trails: React.FC<{ ribbons: Ribbon[]; max?: number }> = ({ ribbons, max = 1600 }) => {
  const K = 14;
  const T = useMemo(() => {
    const nv = max * K * 2, pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx: number[] = [];
    for (let r = 0; r < max; r++) for (let k = 0; k < K - 1; k++) { const a = (r * K + k) * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(col, 3)); g.setIndex(idx);
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    mesh.frustumCulled = false; mesh.renderOrder = 5;
    return { g, mesh, pos, col };
  }, [max]);
  useEffect(() => () => T.g.dispose(), [T]);
  const HEAD = [1.0, 0.86, 0.62], TAIL = [1.0, 0.08, 0.04];
  let n = 0;
  for (const r of ribbons) {
    if (n >= max || r.pts.length < 2) continue;
    const C = r.kind === "head" ? HEAD : TAIL, m = r.pts.length, w = r.w ?? 0.9, y = r.y ?? 0.75;
    for (let k = 0; k < K; k++) {
      const t = k / (K - 1), fi = t * (m - 1), i0 = Math.min(Math.floor(fi), m - 2), u = fi - i0;
      const P0 = r.pts[i0], P1 = r.pts[i0 + 1];
      const x = lerp(P0[0], P1[0], u), z = lerp(P0[1], P1[1], u);
      let dx = P1[0] - P0[0], dz = P1[1] - P0[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
      const a = (n * K + k) * 2, f = Math.pow(t, 1.6) * r.I;
      T.pos.set([x - (dz * w) / 2, y, z + (dx * w) / 2, x + (dz * w) / 2, y, z - (dx * w) / 2], a * 3);
      T.col.set([C[0] * f, C[1] * f, C[2] * f, C[0] * f, C[1] * f, C[2] * f], a * 3);
    }
    n++;
  }
  T.g.setDrawRange(0, n * (K - 1) * 6);
  T.g.attributes.position.needsUpdate = true; T.g.attributes.color.needsUpdate = true;
  T.mesh.visible = n > 0;
  return <primitive object={T.mesh} />;
};

/** 一个小人：x, z, 颜色, 身高倍数, 脚下高度 */
export type Person = [number, number, string, number, number];

/** 人行道上绕街区走的人（near = [x, z, 半径]，只算镜头附近） */
export function sidewalkPeople(town: TownData, clock: number, near: [number, number, number], density = 1): Person[] {
  const out: Person[] = [];
  town.blocks.forEach((b, bi) => {
    if (b.kind === "rail" || Math.abs(b.cx - near[0]) > near[2] + 60 || Math.abs(b.cz - near[1]) > near[2] + 60) return;
    const per = 2 * (b.x1 - b.x0 + (b.z1 - b.z0)), n = Math.round((per / (b.kind === "park" ? 30 : 16)) * density);
    const R = mulberry(bi * 97 + 13);
    for (let i = 0; i < n; i++) {
      const ins = 0.9 + R() * 2.2, p0 = R() * per, v = (1.1 + R() * 0.5) * (R() < 0.5 ? 1 : -1), col = PEOPLE[Math.floor(R() * PEOPLE.length)], h = 0.9 + R() * 0.2;
      const x0 = b.x0 + ins, x1 = b.x1 - ins, z0 = b.z0 + ins, z1 = b.z1 - ins, w = x1 - x0, hh = z1 - z0, P = 2 * (w + hh);
      let d = (((p0 + v * clock) % P) + P) % P; let x: number, z: number;
      if (d < w) { x = x0 + d; z = z0; } else if ((d -= w) < hh) { x = x1; z = z0 + d; } else if ((d -= hh) < w) { x = x1 - d; z = z1; } else { d -= w; x = x0; z = z1 - d; }
      out.push([x, z, col, h, CURB]);
    }
  });
  return out;
}

/** 路口人群：红灯时在路角聚集，绿灯一放行就成群过街（相位和红绿灯一致）。X, Z 是路口；C 周期，base = 这个路口南北绿灯开始的时钟 */
export function crowdPeople(town: TownData, X: number, Z: number, clock: number, C: number, base: number, dens = 1): Person[] {
  const out: Person[] = [];
  const hx = town.avW(X) / 2, hz = town.stW(Z) / 2;
  const k0 = Math.floor((clock - base) / C);
  const XW: ["x" | "z", number, number, number, number][] = [
    ["x", Z - hz - 2.4, X - hx - 1.6, X + hx + 1.6, 0.5], ["x", Z + hz + 2.4, X - hx - 1.6, X + hx + 1.6, 0.5],
    ["z", X - hx - 2.4, Z - hz - 1.6, Z + hz + 1.6, 0], ["z", X + hx + 2.4, Z - hz - 1.6, Z + hz + 1.6, 0],
  ];
  XW.forEach((cw, ci) => {
    for (let k = k0 - 1; k <= k0 + 1; k++) {
      const g0 = base + k * C + cw[4] * C, n = Math.floor((5 + hash(k * 13.1 + ci * 7.7 + X) * 7) * dens);
      for (let i = 0; i < n; i++) {
        const h1 = hash(k * 31.7 + ci * 11.3 + i * 5.9 + X * 0.1 + Z), h2 = hash(h1 * 91.1 + i), h3 = hash(h2 * 17.3 + 3.1);
        const side = h1 < 0.5 ? 0 : 1, arrive = g0 - C * 0.5 * h2, go = g0 + 0.6 + h3 * 3.5, v = 1.25 + h2 * 0.45, L = cw[3] - cw[2];
        if (clock < arrive) continue;
        const lat = (h3 - 0.5) * 2.4, wait = side ? cw[3] + 0.8 + h1 * 1.2 : cw[2] - 0.8 - h2 * 1.2;
        let a: number;
        if (clock < go) a = wait;
        else { const d = (clock - go) * v; if (d > L + 14) continue; a = side ? cw[3] - d : cw[2] + d; }
        const x = cw[0] === "x" ? a : cw[1] + lat, z = cw[0] === "x" ? cw[1] + lat : a;
        const onRoad = cw[0] === "x" ? Math.abs(a - X) < hx : Math.abs(a - Z) < hz;
        out.push([x, z, PEOPLE[Math.floor(h2 * PEOPLE.length)], 0.9 + h3 * 0.2, onRoad ? 0 : CURB]);
      }
    }
  });
  return out;
}

/** 行人小人：0.5 m 左右的彩色胶囊（模型火车小人） */
export const People: React.FC<{ people: Person[]; max?: number; scale?: number }> = ({ people, max = 6000, scale = 1 }) => {
  const mesh = useMemo(() => {
    const m = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.24, 0.95, 2, 6).translate(0, 0.72, 0), new THREE.MeshStandardMaterial({ roughness: 0.8 }), max);
    m.castShadow = true; m.frustumCulled = false; m.count = 0; return m;
  }, [max]);
  useEffect(() => () => mesh.geometry.dispose(), [mesh]);
  let n = 0;
  for (const [x, z, c, h, y] of people) {
    if (n >= max) break;
    _q.identity(); _p.set(x, y, z); _s2.set(scale, h * scale, scale); _m.compose(_p, _q, _s2); mesh.setMatrixAt(n, _m); mesh.setColorAt(n, _c.set(c)); n++;
  }
  mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return <primitive object={mesh} />;
};

export const TRAIN = { carL: 18, gap: 0.6 };
/** 通勤电车：奶白车身 + 青绿下裙 + 粉红腰线 + 深色车窗带 + 灰蓝车顶。head = 车头前端 x，z = 轨道（town.rail.z） */
export const Train: React.FC<{ head: number; z: number; cars?: number; dir?: 1 | -1 }> = ({ head, z, cars = 4, dir = 1 }) => {
  const G = useMemo(() => {
    const side = tex(128, 32, (d) => {
      for (let y = 0; y < 32; y++) for (let x = 0; x < 128; x++) {
        const i = (y * 128 + x) * 4, yy = 31 - y; let c = [243, 243, 239];
        if (yy < 12) c = [0x1d, 0x8a, 0x86];
        else if (yy < 14) c = [0xe8, 0x6a, 0x8a];
        else if (yy > 16 && yy < 26 && x % 8 !== 0) c = [0x26, 0x30, 0x3a];
        if (yy > 29) c = [0xe8, 0x6a, 0x8a];
        d[i] = c[0]; d[i + 1] = c[1]; d[i + 2] = c[2]; d[i + 3] = 255;
      }
    });
    const sideM = new THREE.MeshPhysicalMaterial({ map: side, roughness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 });
    const roofM = new THREE.MeshStandardMaterial({ color: "#7f8fa3", roughness: 0.55 });
    const endM = new THREE.MeshPhysicalMaterial({ color: "#f3f3ef", roughness: 0.35, clearcoat: 0.5 });
    const group = new THREE.Group(), list: THREE.Group[] = [];
    for (let i = 0; i < 8; i++) {
      const g = new THREE.Group();
      const b = new THREE.Mesh(new THREE.BoxGeometry(TRAIN.carL, 3.4, 3), [endM, endM, roofM, roofM, sideM, sideM]); b.position.y = 2.35;
      const roof = new THREE.Mesh(new RoundedBoxGeometry(TRAIN.carL - 0.4, 0.5, 2.7, 2, 0.2), roofM); roof.position.y = 4.1;
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(TRAIN.carL - 1, 0.6, 2.6), new THREE.MeshStandardMaterial({ color: "#3a3f45", roughness: 0.7 })); skirt.position.y = 0.6;
      for (const ax of [-5.5, 5.5]) { const ac = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.45, 1.6), roofM); ac.position.set(ax, 4.5, 0); g.add(ac); }
      g.add(b, roof, skirt);
      g.traverse((m) => { const mm = m as THREE.Mesh; if (mm.isMesh) { mm.castShadow = true; mm.receiveShadow = true; } });
      group.add(g); list.push(g);
    }
    return { group, list };
  }, []);
  G.list.forEach((g, i) => {
    g.visible = i < cars;
    g.position.set(head - dir * (TRAIN.carL / 2 + i * (TRAIN.carL + TRAIN.gap)), 0.55, z);
    g.rotation.y = dir > 0 ? 0 : Math.PI;
  });
  return <primitive object={G.group} />;
};

/** 画一行字到贴图（用系统字体 Noto Sans CJK SC） */
function textTexture(text: string, color: string, px = 128, weight = 800) {
  const c = document.createElement("canvas");
  const ctx = c.getContext("2d")!;
  ctx.font = `${weight} ${px}px ${TS.font}`;
  const w = Math.ceil(ctx.measureText(text).width + px * 0.4);
  c.width = w; c.height = Math.ceil(px * 1.4);
  ctx.font = `${weight} ${px}px ${TS.font}`;
  ctx.fillStyle = color; ctx.textBaseline = "middle"; ctx.textAlign = "center";
  ctx.fillText(text, w / 2, c.height / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { t, aspect: w / c.height };
}

/**
 * 屋顶霓虹招牌：棕色广告牌 + 两行霓虹字，字母逐个点亮（lit = 已亮字数，可以是小数做闪烁）。
 * 放在一栋面对宽马路的楼顶，position 是招牌底边中点，rotY 朝向（0 = 字面朝 +z）。字高 h 米。
 */
export const NeonSign: React.FC<{ lines: [string, string?]; lit: number; position: [number, number, number]; rotY?: number; h?: number; colors?: [string, string] }> = ({ lines, lit, position, rotY = 0, h = 3.2, colors = ["#ff6fae", "#3fe0ff"] }) => {
  const S = useMemo(() => {
    const group = new THREE.Group();
    const letters: { m: THREE.Mesh; mat: THREE.MeshBasicMaterial; col: THREE.Color }[] = [];
    const rows = lines.filter(Boolean) as string[];
    const sizes = rows.map((_, r) => (r === 0 ? h : h * 0.72));
    let maxW = 0;
    const laid = rows.map((row, r) => {
      const chars = Array.from(row), cw: { ch: string; w: number; t: THREE.Texture | null }[] = [];
      let W = 0;
      for (const ch of chars) {
        if (ch === " ") { cw.push({ ch, w: sizes[r] * 0.45, t: null }); W += sizes[r] * 0.45; continue; }
        const { t, aspect } = textTexture(ch, "#ffffff");
        const w = sizes[r] * 1.4 * aspect * 0.78; cw.push({ ch, w, t }); W += w * 0.82;
      }
      maxW = Math.max(maxW, W); return { cw, W };
    });
    const boardH = sizes.reduce((a, b) => a + b * 1.25, 0) + h * 0.5;
    const board = new THREE.Mesh(new THREE.BoxGeometry(maxW + h, boardH, 0.4), new THREE.MeshStandardMaterial({ color: "#3a2a24", roughness: 0.8 }));
    board.position.set(0, boardH / 2 + 1.2, -0.25); board.castShadow = true; group.add(board);
    for (const lx of [-maxW / 3, maxW / 3]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.4, 0.3), new THREE.MeshStandardMaterial({ color: "#3a3e42" })); leg.position.set(lx, 0.7, -0.4); group.add(leg); }
    let y = 1.2 + boardH - h * 0.25;
    laid.forEach(({ cw, W }, r) => {
      const sh = sizes[r]; y -= sh * 0.62;
      let x = -W / 2;
      for (const c of cw) {
        if (c.t) {
          const mat = new THREE.MeshBasicMaterial({ map: c.t, transparent: true, depthWrite: false, toneMapped: false, fog: false });
          const m = new THREE.Mesh(new THREE.PlaneGeometry(c.w, sh * 1.4), mat);
          m.position.set(x + c.w * 0.41, y, 0.01); group.add(m);
          letters.push({ m, mat, col: new THREE.Color(colors[r % 2]) });
          x += c.w * 0.82;
        } else x += c.w;
      }
      y -= sh * 0.63;
    });
    return { group, letters };
  }, [lines.join("|"), h, colors.join("|")]);
  S.group.position.set(...position); S.group.rotation.y = rotY;
  S.letters.forEach((l, i) => {
    const on = clamp(lit - i);
    l.mat.color.copy(l.col).multiplyScalar(on > 0 ? 0.25 + 2.0 * on : 0.12);
    l.mat.opacity = on > 0 ? 1 : 0.5;
  });
  return <primitive object={S.group} />;
};

/** 云层：几十片低透明度白色云片，升起时镜头从中穿过。h 镜头高度；opacity 总体 0~1 */
export const Clouds: React.FC<{ camY: number; opacity?: number; drift?: number; seed?: number }> = ({ camY, opacity = 1, drift = 0, seed = 21 }) => {
  const C = useMemo(() => {
    const R0 = mulberry(9);
    const t = tex(128, 128, (d) => {
      const f = new Float32Array(128 * 128);
      for (let k = 0; k < 40; k++) { const px = 64 + (R0() - 0.5) * 70, py = 64 + (R0() - 0.5) * 40, r = 10 + R0() * 25; for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const q = Math.hypot(x - px, y - py) / r; if (q < 1) f[y * 128 + x] += 0.35 * (1 - q); } }
      for (let i = 0; i < 128 * 128; i++) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; d[i * 4 + 3] = Math.min(1, f[i]) * 255; }
    });
    const R = mulberry(seed), grp = new THREE.Group(), list: THREE.Mesh[] = [];
    for (let i = 0; i < 30; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0, fog: false, color: "#f4f6fa" }));
      const s = 160 + R() * 260; m.scale.set(s, 1, s * (0.6 + R() * 0.4));
      m.position.set((R() - 0.5) * 1300, 420 + R() * 520, (R() - 0.5) * 1000); m.rotation.y = R() * 6; m.renderOrder = 6;
      grp.add(m); list.push(m);
    }
    return { grp, list };
  }, [seed]);
  const vis = clamp((camY - 250) / 150) * opacity;
  for (const m of C.list) { const dy = camY - m.position.y; (m.material as THREE.MeshBasicMaterial).opacity = vis * (0.42 * clamp(1 - Math.abs(dy) / 220) + (dy > 0 ? 0.05 : 0)); }
  C.grp.visible = vis > 0; C.grp.position.x = drift;
  return <primitive object={C.grp} />;
};

/** 近景演员示例：小鸭子（绒毛 sheen 材质，比真实大 20～30 %）。hop 0~1 是一次跳跃的进度：预备压缩 → 拉伸起跳 → 落地压缩 → 回稳 */
export const Duck: React.FC<{ x: number; z: number; yaw?: number; adult?: boolean; hop?: number; hopH?: number; walk?: number; y?: number }> = ({ x, z, yaw = 0, adult = false, hop = -1, hopH = 0.2, walk = 0, y = 0 }) => {
  const D = useMemo(() => {
    const L = adult ? 0.6 : 0.24, Wd = adult ? 0.34 : 0.17;
    const fuzz = (c: string, sh: string) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.92, sheen: 0.6, sheenRoughness: 0.55, sheenColor: new THREE.Color(sh) });
    const M = fuzz(adult ? "#f4f1ea" : "#f4cf45", adult ? "#ffffff" : "#fff2a8");
    const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
    const torso = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), M); torso.scale.set(L * 0.5, Wd * (adult ? 0.4 : 0.48), Wd * 0.5); torso.position.y = adult ? 0.16 : 0.085; body.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(Wd * (adult ? 0.3 : 0.42), 18, 14), M); head.position.set(L * 0.36, torso.position.y + L * (adult ? 0.42 : 0.36), 0); body.add(head);
    const bill = new THREE.Mesh(new THREE.SphereGeometry(Wd * (adult ? 0.17 : 0.2), 12, 8), new THREE.MeshStandardMaterial({ color: adult ? "#f08a1c" : "#f29a2a", roughness: 0.5 })); bill.scale.set(1.9, 0.45, 1.1); bill.position.set(Wd * (adult ? 0.38 : 0.5), -Wd * 0.03, 0); head.add(bill);
    for (const s of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(Wd * 0.055, 8, 6), new THREE.MeshStandardMaterial({ color: "#141414", roughness: 0.2 })); e.position.set(Wd * 0.14, Wd * 0.08, s * Wd * (adult ? 0.24 : 0.33)); head.add(e); }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(Wd * 0.2, Wd * 0.26, L * 0.32, 12), M); neck.position.set(L * 0.3, torso.position.y + L * 0.2, 0); neck.rotation.z = -0.25; body.add(neck);
    const feet: THREE.Mesh[] = [];
    for (const s of [-1, 1]) { const f = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), new THREE.MeshStandardMaterial({ color: "#f07e1a", roughness: 0.6 })); f.scale.set(Wd * 0.3, 0.012, Wd * 0.2); f.position.set(L * 0.05, 0.01, s * Wd * 0.2); g.add(f); feet.push(f); }
    g.traverse((m) => { const mm = m as THREE.Mesh; if (mm.isMesh) { mm.castShadow = true; mm.receiveShadow = true; } });
    // 脚下的接触阴影（贴地的软圆斑，跳起时变小变淡）
    const blob = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.4, Wd * 1.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.9 }));
    blob.renderOrder = 2;
    return { g, body, feet, blob };
  }, [adult]);
  // 跳：0~.3 预备压缩，.3~.7 起跳拉伸、抛物线，.7~.85 落地压缩，.85~1 回稳
  let sy = 1, hy = 0;
  if (hop >= 0 && hop <= 1) {
    if (hop < 0.3) sy = 1 - 0.28 * Math.sin((hop / 0.3) * Math.PI * 0.5);
    else if (hop < 0.7) { const u = (hop - 0.3) / 0.4; sy = 1.18 - 0.18 * u; hy = 4 * u * (1 - u) * hopH; }
    else if (hop < 0.85) sy = 1 - 0.22 * Math.sin(((hop - 0.7) / 0.15) * Math.PI);
    else sy = 1 + 0.05 * Math.sin(((hop - 0.85) / 0.15) * Math.PI);
  }
  D.g.position.set(x, y + hy, z); D.g.rotation.y = yaw;
  D.blob.position.set(x, y + 0.006, z); D.blob.rotation.y = yaw;
  const bs = 1 - Math.min(0.5, hy * 2); D.blob.scale.set(bs, 1, bs); (D.blob.material as THREE.MeshBasicMaterial).opacity = 0.9 * bs;
  D.body.scale.set(1 / Math.sqrt(sy), sy, 1 / Math.sqrt(sy));
  D.body.rotation.z = Math.sin(walk) * 0.12; // 摇摆步态
  D.feet[0].position.x = Math.sin(walk) * 0.03; D.feet[1].position.x = -Math.sin(walk) * 0.03;
  return <><primitive object={D.g} /><primitive object={D.blob} /></>;
};
