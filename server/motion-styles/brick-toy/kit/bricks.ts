// 积木几何与塑料材质（three.js）。几何和材质都有缓存，同一尺寸、同一颜色只建一次。
// 底部在 y=0，凸点朝上；w × d 是凸点数（x 方向 w，z 方向 d）。
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BEVEL, BRICK, PLATE, STUD_H, STUD_R, colorOf, BrickColor } from "./theme";
import { seeded } from "./motion";

// —— 塑料表面：细微划痕 + 指纹的粗糙度贴图（g 通道，基值 ~0.17，划痕到 ~0.65）——
function smudgeTex(seed: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d")!;
  const R = seeded(seed);
  x.fillStyle = "rgb(0,44,0)";
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18; i++) {
    const cx = R() * 512, cy = R() * 512, r0 = 20 + R() * 40, rot = R() * 3;
    x.strokeStyle = "rgba(0,120,0,.08)";
    x.lineWidth = 1.2;
    for (let r = 4; r < r0; r += 3) {
      x.beginPath();
      x.ellipse(cx, cy, r, r * 0.75, rot, 0, Math.PI * 2);
      x.stroke();
    }
  }
  for (let i = 0; i < 70; i++) {
    x.strokeStyle = `rgba(0,${(90 + R() * 80) | 0},0,${0.1 + R() * 0.2})`;
    x.lineWidth = 0.5 + R() * 0.8;
    const px = R() * 512, py = R() * 512, a = R() * Math.PI, l = 10 + R() * 60;
    x.beginPath();
    x.moveTo(px, py);
    x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l);
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
let SMUDGE: THREE.Texture[] | null = null;
const smudge = (i: number) => (SMUDGE ??= [1, 2, 3].map(smudgeTex))[i % 3];

export type PlasticOpts = {
  /** 半透明件（只给特效：火、光、水、玻璃） */
  trans?: boolean;
  /** 哑光（大底板用，避免反出一片彩色） */
  matte?: boolean;
  /** 自发光强度（火焰、灯、眼睛） */
  emissive?: number;
  /** 透明度（火焰圆片 0.9） */
  opacity?: number;
};

const matCache = new Map<string, THREE.Material>();
/** ABS 亮面塑料：清漆 0.85、清漆粗糙度 0.07、指纹划痕粗糙度贴图 */
export function plastic(color: BrickColor, o: PlasticOpts = {}): THREE.MeshPhysicalMaterial {
  const hex = colorOf(color);
  const key = hex + JSON.stringify(o);
  const hit = matCache.get(key);
  if (hit) return hit as THREE.MeshPhysicalMaterial;
  let m: THREE.MeshPhysicalMaterial;
  if (o.trans) {
    m = new THREE.MeshPhysicalMaterial({ color: hex, transmission: 0.92, thickness: 0.8, roughness: 0.06, ior: 1.52, clearcoat: 1 });
  } else if (o.matte) {
    m = new THREE.MeshPhysicalMaterial({ color: hex, roughness: 0.55, clearcoat: 0.12, clearcoatRoughness: 0.5 });
  } else {
    m = new THREE.MeshPhysicalMaterial({
      color: hex,
      roughness: 1,
      roughnessMap: smudge(matCache.size),
      clearcoat: 0.85,
      clearcoatRoughness: 0.07,
      specularIntensity: 0.9,
      envMapIntensity: 1.6,
    });
  }
  if (o.emissive) {
    m.emissive = new THREE.Color(hex);
    m.emissiveIntensity = o.emissive;
  }
  if (o.opacity !== undefined && o.opacity < 1) {
    m.transparent = true;
    m.opacity = o.opacity;
  }
  matCache.set(key, m);
  return m;
}

const clean = (g: THREE.BufferGeometry) => {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!["position", "normal", "uv"].includes(k)) n.deleteAttribute(k);
  return n;
};
function studs(w: number, d: number, y: number) {
  const gs: THREE.BufferGeometry[] = [];
  for (let i = 0; i < w; i++)
    for (let j = 0; j < d; j++) {
      const g = new THREE.CylinderGeometry(STUD_R, STUD_R, STUD_H, 28, 1);
      g.translate(i - w / 2 + 0.5, y + STUD_H / 2, j - d / 2 + 0.5);
      gs.push(g);
      const lip = new THREE.TorusGeometry(STUD_R - 0.02, 0.02, 6, 28);
      lip.rotateX(Math.PI / 2);
      lip.translate(i - w / 2 + 0.5, y + STUD_H - 0.01, j - d / 2 + 0.5);
      gs.push(lip);
    }
  return gs;
}
const geoCache = new Map<string, THREE.BufferGeometry>();
const cached = (key: string, fn: () => THREE.BufferGeometry) => {
  if (!geoCache.has(key)) geoCache.set(key, fn());
  return geoCache.get(key)!;
};

/** 方砖 / 板：w×d 凸点，高 h（BRICK 或 PLATE）；tile = 光面（没有凸点） */
export function brickGeo(w: number, d: number, h = BRICK, tile = false) {
  return cached(`b${w}x${d}x${h}${tile ? "t" : ""}`, () => {
    const body = new RoundedBoxGeometry(w - 0.02, h - 0.01, d - 0.02, 4, Math.min(BEVEL, h / 3));
    body.translate(0, h / 2, 0);
    return mergeGeometries([body, ...(tile ? [] : studs(w, d, h))].map(clean));
  });
}
/** 圆砖（1×1 r=0.5，2×2 r=1） */
export function roundGeo(r: number, h = BRICK) {
  return cached(`r${r}x${h}`, () => {
    const body = new THREE.CylinderGeometry(r - 0.01, r - 0.01, h - 0.01, 40, 1);
    body.translate(0, h / 2, 0);
    const n = Math.max(1, Math.round(r * 2));
    return mergeGeometries([body, ...studs(n, n, h)].map(clean));
  });
}
/** 锥头：底半径 r，高 h，顶上一个凸点 */
export function coneGeo(r: number, h: number) {
  return cached(`c${r}x${h}`, () => {
    const body = new THREE.CylinderGeometry(0.26, r - 0.01, h, 40, 1);
    body.translate(0, h / 2, 0);
    return mergeGeometries([body, ...studs(1, 1, h)].map(clean));
  });
}
/** 斜坡楔形（尾翼、屋顶）：沿 +x 伸出 len，高 h，厚 d */
export function slopeGeo(len: number, h = BRICK * 2, d = 1) {
  return cached(`s${len}x${h}x${d}`, () => {
    const s = new THREE.Shape();
    s.moveTo(0, 0);
    s.lineTo(len, 0);
    s.lineTo(len, 0.35);
    s.lineTo(0.6, h);
    s.lineTo(0, h);
    s.lineTo(0, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: d - 0.02, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
    g.translate(0, 0, -(d - 0.02) / 2);
    return clean(g);
  });
}
/** 屋顶斜坡砖（45°）：w×d，坡面朝 +z，后排一排凸点 */
export function roofGeo(w: number, d: number, h = BRICK) {
  return cached(`roof${w}x${d}x${h}`, () => {
    const s = new THREE.Shape();
    s.moveTo(-d / 2 + 0.01, 0);
    s.lineTo(d / 2 - 0.01, 0);
    s.lineTo(d / 2 - 0.01, 0.2);
    s.lineTo(-d / 2 + 1, h);
    s.lineTo(-d / 2 + 0.01, h);
    s.lineTo(-d / 2 + 0.01, 0);
    const g = new THREE.ExtrudeGeometry(s, { depth: w - 0.02, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2 });
    g.rotateY(-Math.PI / 2);
    g.translate((w - 0.02) / 2, 0, 0);
    const st = studs(w, 1, h).map((x) => x.translate(0, 0, -d / 2 + 0.5));
    return mergeGeometries([clean(g), ...st.map(clean)]);
  });
}

export { BRICK, PLATE };
