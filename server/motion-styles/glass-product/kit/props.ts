// 道具：虚构的玻璃产品（平台自己的原创造型）和通用的爆炸视图工具。单位 mm。
// 新产品：照这里的写法换几何体，材质（materials.ts）和影棚（studio.ts）不变。造型永远是虚构的，不仿真实产品的轮廓。
import * as THREE from "three";
import { frosted, glass, guideMat, GuideMaterial, metal, pcbMat, silicone, brushedTex } from "./materials";
import { GP } from "./theme";

// —— 几何工具 ——
/** 旋转体：轮廓点 [半径, 高度] 绕 Y 轴 */
export const lathe = (pts: [number, number][], seg = 128) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
/** 平滑轮廓：少量控制点 → Catmull-Rom 细分 */
export const smoothProfile = (pts: [number, number][], n = 96): [number, number][] =>
  new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getSpacedPoints(n).map((v) => [Math.max(0, v.x), v.y]);
/** 椭圆弧上的点（a0→a1，n 段） */
export const ellArc = (rx: number, ry: number, a0: number, a1: number, n: number, sgn = 1): [number, number][] => {
  const o: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    o.push([rx * Math.cos(a), sgn * ry * Math.sin(a)]);
  }
  return o;
};
const noCull = (root: THREE.Object3D) => root.traverse((o) => { if ((o as THREE.Mesh).isMesh) o.frustumCulled = false; });

// —— 爆炸视图 ——
/** 一个可拆的零件：g 是它的组；y 装好时的位置；off 拆开时沿本地 Y 的位移（mm）；rot 拆开时的额外转角 */
export type ExplodePart = { g: THREE.Group; y: number; off: number; rot: [number, number, number] };
/** 拆开到 e（0 合拢 ～ 1 全开），spin：额外自转相位（秒 × 1.4 左右）。每个零件按序号带确定性倾斜 sin(i·1.7+.4)·0.32、cos(i·2.3+.9)·0.28 */
export const explodeParts = (parts: ExplodePart[], e: number, spin = 0) => {
  parts.forEach((p, i) => {
    p.g.position.y = p.y + p.off * e;
    const tx = Math.sin(i * 1.7 + 0.4) * 0.32, tz = Math.cos(i * 2.3 + 0.9) * 0.28;
    p.g.rotation.set((p.rot[0] + tx) * e, p.rot[1] * e + spin * p.off * 0.004 * e, (p.rot[2] + tz) * e);
  });
};
const Y = new THREE.Vector3(0, 1, 0);
/** 摆姿态：放在 pos，本地 +Y 指向 dir，再绕自身轴转 roll */
export const poseAlong = (obj: THREE.Object3D, pos: THREE.Vector3 | [number, number, number], dir: THREE.Vector3 | [number, number, number], roll = 0) => {
  const p = Array.isArray(pos) ? new THREE.Vector3(...pos) : pos;
  const d = Array.isArray(dir) ? new THREE.Vector3(...dir) : dir.clone();
  obj.position.copy(p);
  obj.quaternion.setFromUnitVectors(Y, d.normalize());
  obj.rotateY(roll);
};

// —— 透镜舱（Lens Pod）：无柄透镜形玻璃耳机 / 小型声学件，直径 20 mm ——
// 本地 +Y = 正面玻璃穹顶，-Y = 背面磨砂壳和软质头。零件自上而下：穹顶、螺旋光纹、导光圈、振膜、钛腰线、磁铁、电路板、电池、磨砂背壳、软头
export type LensPod = {
  root: THREE.Group;
  body: THREE.Group;
  parts: ExplodePart[];
  /** 环形导光圈（wrap） */
  ring: GuideMaterial;
  /** 6 条螺旋光纹（从中心流到边缘） */
  spiral: GuideMaterial;
  /** 内部点光（光纹亮起时照亮金属） */
  glow: THREE.PointLight;
};
export const makeLensPod = (side: 1 | -1 = 1, accent: readonly [string, string] = [GP.accentA, GP.accentB]): LensPod => {
  const root = new THREE.Group(), body = new THREE.Group();
  root.add(body);
  const parts: ExplodePart[] = [];
  const add = (obj: THREE.Object3D, y: number, off: number, rot: [number, number, number] = [0, 0, 0]) => {
    const g = new THREE.Group();
    g.add(obj);
    g.position.y = y;
    body.add(g);
    parts.push({ g, y, off, rot });
    return g;
  };
  add(new THREE.Mesh(lathe([[10, 0], ...ellArc(10, 5.2, 0, Math.PI / 2, 48).slice(1)]), glass({ thickness: 4.5 })), 0, 40, [0, 0.35, 0.05]);
  const spiral = new THREE.Group(), spMat = guideMat(false, accent);
  for (let k = 0; k < 6; k++) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 60; i++) {
      const u = i / 60, r = 1.6 + u * 5.6, a = (k * Math.PI) / 3 + u * 2.2 * side;
      pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(u * Math.PI) * 0.25, Math.sin(a) * r));
    }
    spiral.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.13, 8), spMat));
  }
  const hub = new THREE.Mesh(new THREE.SphereGeometry(1.2, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), metal("#e6e9ec", 0.05));
  hub.scale.y = 0.5;
  spiral.add(hub);
  add(spiral, 2.9, 31, [0, -0.5, 0]);
  const ringMat = guideMat(true, accent);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(7.5, 0.8, 32, 160), ringMat);
  ring.rotation.x = Math.PI / 2;
  add(ring, 1.5, 23, [0.15, 0, 0.1]);
  const drv = new THREE.Group();
  const rip: [number, number][] = [];
  for (let i = 0; i <= 60; i++) { const r = 5.8 * (1 - i / 60); rip.push([r, 0.12 * Math.sin(i * 0.9) * (1 - i / 60) + (i > 44 ? (i - 44) * 0.045 : 0)]); }
  drv.add(new THREE.Mesh(lathe(rip), metal(GP.champagne, 0.22, { roughnessMap: brushedTex(), side: THREE.DoubleSide })));
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(6.1, 5.4, 1.2, 96, 1, true), metal("#9aa0a6", 0.3, { side: THREE.DoubleSide }));
  basket.position.y = -0.6;
  drv.add(basket);
  add(drv, 0.9, 15, [0, 0.8, 0]);
  const band = new THREE.Mesh(new THREE.TorusGeometry(10, 0.42, 24, 180), metal(GP.titanium, 0.16));
  band.rotation.x = Math.PI / 2;
  band.scale.z = 0.75;
  add(band, 0, 7);
  add(new THREE.Mesh(new THREE.CylinderGeometry(2.8, 2.8, 1.5, 64), metal(GP.chrome, 0.14)), -0.7, 0);
  const pcb = new THREE.Group();
  pcb.add(new THREE.Mesh(new THREE.CylinderGeometry(6.9, 6.9, 0.5, 96), pcbMat()));
  let s = 5;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const chipM = new THREE.MeshPhysicalMaterial({ color: "#0b0c0e", roughness: 0.35 }), capM = metal("#b88b4a", 0.3);
  for (let i = 0; i < 16; i++) {
    const a = R() * 6.28, r = 1.5 + R() * 4.2, big = i < 3;
    const c = new THREE.Mesh(new THREE.BoxGeometry(big ? 2.2 : 0.6 + R() * 0.6, big ? 0.5 : 0.35, big ? 2.2 : 0.35 + R() * 0.3), big ? chipM : capM);
    c.position.set(Math.cos(a) * r, 0.4, Math.sin(a) * r);
    c.rotation.y = R() * 3;
    pcb.add(c);
  }
  add(pcb, -2, -8, [0, -0.7, 0.05]);
  add(new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 2.2, 96), metal(GP.steel, 0.28, { roughnessMap: brushedTex() })), -3.4, -15, [0, 0.4, 0]);
  const rear: [number, number][] = [[0, -9.6], [2.3, -9.6], [2.75, -9.2], [2.8, -6.8], [3.1, -5.9], [3.9, -5.15], ...ellArc(10, 5.2, Math.asin(0.97), 0, 40, -1).slice(1)];
  const back = new THREE.Mesh(lathe(smoothProfile(rear, 120)), frosted());
  const grill = new THREE.Mesh(new THREE.CircleGeometry(2.1, 48), metal("#8d9399", 0.4));
  grill.rotation.x = Math.PI / 2;
  grill.position.y = -9.62;
  back.add(grill);
  add(back, 0, -24, [0, -0.3, 0]);
  const tipP: [number, number][] = [[2.85, -7.2], [3.05, -7.6], [4.6, -8.6], [5.5, -10.2], [5.4, -11.6], [4.7, -12.6], [3.2, -12.9], [2.3, -12.7], [2.2, -12.2], [2.5, -12.0], [2.7, -8]];
  add(new THREE.Mesh(lathe(smoothProfile(tipP, 80)), silicone()), 0, -34, [0, 0.5, 0]);
  const glow = new THREE.PointLight(new THREE.Color(accent[0]), 0, 40, 2);
  glow.position.y = 1.5;
  body.add(glow);
  noCull(root);
  return { root, body, parts, ring: ringMat, spiral: spMat, glow };
};

// —— 鹅卵石盒（Pebble Case）：磨砂玻璃底座 + 透明玻璃翻盖（铰链在后缘）+ 两个镀铬托环 + 台面边缘导光 ——
export const PEBBLE = { rx: 33, rz: 27, hb: 15, hl: 17 } as const;
export type PebbleCase = {
  root: THREE.Group;
  /** 翻盖铰链组：rotation.x = -角度（rad），开到 1.72 ≈ 99°，立在盒子后面被背光打成一圈光环 */
  lid: THREE.Group;
  hinge: THREE.Mesh;
  /** 底座里的冷白发光盘（被磨砂玻璃模糊成"充电"柔光）0～1 */
  setGlow: (I: number) => void;
  /** 台面边缘导光（环形） */
  edge: GuideMaterial;
  /** 两个托槽中心（盒子本地坐标） */
  cradles: THREE.Vector3[];
  /** 盒底高度（放地面用） */
  floorY: number;
};
export const LID_OPEN = 1.72;
export const makePebbleCase = (): PebbleCase => {
  const root = new THREE.Group();
  const { rx, rz, hb, hl } = PEBBLE;
  const baseP: [number, number][] = [[0, -hb], [rx * 0.55, -hb], ...ellArc(rx, hb, -Math.acos(0.62), 0, 40).slice(1)];
  const base = new THREE.Mesh(lathe(baseP, 160), frosted({ thickness: 14, roughness: 0.42, transmission: 0.9 }));
  base.scale.z = rz / rx;
  root.add(base);
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, rx - 0.6, rz - 0.6, 0, Math.PI * 2, false, 0);
  for (const x of [-15.5, 15.5]) { const h = new THREE.Path(); h.absarc(x, 0, 10.6, 0, Math.PI * 2, true); shape.holes.push(h); }
  const deck = new THREE.Mesh(new THREE.ShapeGeometry(shape, 96), new THREE.MeshPhysicalMaterial({ color: "#16181b", roughness: 0.38, metalness: 0.6, clearcoat: 0.4, clearcoatRoughness: 0.25, side: THREE.DoubleSide }));
  deck.rotation.x = -Math.PI / 2;
  deck.position.y = -0.05;
  root.add(deck);
  for (const x of [-15.5, 15.5]) {
    const t = new THREE.Mesh(new THREE.TorusGeometry(10.7, 0.35, 16, 128), metal("#dfe2e6", 0.08));
    t.rotation.x = Math.PI / 2;
    t.position.set(x, 0, 0);
    root.add(t);
  }
  const edgeMat = guideMat(true, ["#cdefff", "#e2d8ff"]);
  const ep: THREE.Vector3[] = [];
  for (let i = 0; i < 200; i++) { const a = (i / 200) * Math.PI * 2; ep.push(new THREE.Vector3(Math.cos(a) * (rx - 2.2), 0.1, Math.sin(a) * (rz - 2.2))); }
  root.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ep, true), 400, 0.22, 8, true), edgeMat));
  const lidPivot = new THREE.Group();
  lidPivot.position.set(0, 0, -rz);
  root.add(lidPivot);
  const lid = new THREE.Mesh(lathe(ellArc(rx, hl, 0, Math.PI / 2, 48), 160), glass({ thickness: 1.6, dispersion: 4 }));
  lid.scale.z = rz / rx;
  lid.position.z = rz;
  lidPivot.add(lid);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(rx, 0.45, 16, 200), metal("#d9dce0", 0.12));
  rim.rotation.x = Math.PI / 2;
  rim.scale.y = rz / rx;
  rim.position.set(0, 0.2, rz);
  lidPivot.add(rim);
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 18, 48), metal("#eceef0", 0.14));
  hinge.rotation.z = Math.PI / 2;
  hinge.position.set(0, 0.4, -rz + 0.6);
  root.add(hinge);
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(GP.coolWhite) });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(1, 96), glowMat);
  disc.rotation.x = -Math.PI / 2;
  disc.scale.set(rx * 0.62, rz * 0.62, 1);
  disc.position.y = -hb + 2.2;
  root.add(disc);
  const inner = new THREE.PointLight("#e2f4ff", 0, 60, 2);
  inner.position.set(0, -7, 0);
  root.add(inner);
  noCull(root);
  const setGlow = (I: number) => {
    glowMat.color.set(GP.coolWhite).multiplyScalar(I * 1.6);
    inner.intensity = I * 14;
    disc.visible = I > 0.001;
  };
  setGlow(0);
  return { root, lid: lidPivot, hinge, setGlow, edge: edgeMat, cradles: [new THREE.Vector3(-15.5, 1.2, 0), new THREE.Vector3(15.5, 1.2, 0)], floorY: -hb };
};

// —— 玻璃电芯（Glass Cell）：透明厚玻璃圆柱，里面一根盘绕的导光线圈 + 金属端盖，直径 24、高 60 mm ——
// 演示怎么换产品："充电 / 能量注入"一类的题材，光沿线圈从下往上爬。
export type GlassCell = { root: THREE.Group; parts: ExplodePart[]; coil: GuideMaterial; glow: THREE.PointLight };
export const makeGlassCell = (accent: readonly [string, string] = [GP.accentA, GP.accentB]): GlassCell => {
  const root = new THREE.Group();
  const parts: ExplodePart[] = [];
  const add = (obj: THREE.Object3D, y: number, off: number, rot: [number, number, number] = [0, 0, 0]) => {
    const g = new THREE.Group();
    g.add(obj);
    g.position.y = y;
    root.add(g);
    parts.push({ g, y, off, rot });
    return g;
  };
  const prof: [number, number][] = [[0, 30], [9, 30], [11.2, 29.2], [12, 27.5], [12, -27.5], [11.2, -29.2], [9, -30], [0, -30]];
  add(new THREE.Mesh(lathe(smoothProfile(prof, 80)), glass({ thickness: 6 })), 0, 0);
  const coil = guideMat(false, accent);
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 400; i++) { const u = i / 400, a = u * Math.PI * 2 * 9; pts.push(new THREE.Vector3(Math.cos(a) * 6.5, -24 + u * 48, Math.sin(a) * 6.5)); }
  add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 1200, 0.45, 10), coil), 0, 0);
  const core = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 50, 64), metal(GP.steel, 0.24, { roughnessMap: brushedTex() }));
  add(core, 0, 0);
  const cap = (y: number) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.CylinderGeometry(12.3, 12.3, 3, 96), metal(GP.titanium, 0.16));
    const r = new THREE.Mesh(new THREE.TorusGeometry(12.3, 0.35, 16, 160), metal(GP.chrome, 0.14));
    r.rotation.x = Math.PI / 2;
    r.position.y = y > 0 ? 1.5 : -1.5;
    g.add(m, r);
    return g;
  };
  add(cap(1), 31.5, 26, [0.1, 0.3, 0]);
  add(cap(-1), -31.5, -26, [-0.1, -0.3, 0]);
  const glow = new THREE.PointLight(new THREE.Color(accent[0]), 0, 60, 2);
  root.add(glow);
  noCull(root);
  return { root, parts, coil, glow };
};
