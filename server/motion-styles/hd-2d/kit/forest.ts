// 夜林像素美术和摆放：树皮、树冠团簇、蕨、草丛、发光蘑菇、林地地面、远景树林剪影；3D 树、实例化立牌散布。
import * as THREE from "three";
import { PX, ramp, hex, texOf, PPM } from "./pixel";
import { fbm, mulberry, h2 } from "./math";
import { billboard, mat, mesh, spriteMats } from "./build";

/** 默认小径中线（世界 z 随 x 起伏）；ground/scatter 可换成自己的函数 */
export const pathZ = (x: number) => Math.sin(x * 0.23) * 0.55 + Math.sin(x * 0.07 + 1) * 0.4;

export function bark(w = 48, h = 96, seed = 3) {
  const P = new PX(w, h);
  const R = ramp(["#0a0808", "#171210", "#241c17", "#33291f", "#463829", "#5a4a36"], 0.35);
  const Moss = ramp(["#0e1a12", "#1a2e1c", "#28442a"], 0.3);
  P.fill((x, y) => {
    const n = fbm(x * 0.35, y * 0.045, seed, 4);
    const groove = Math.abs(Math.sin(x * 0.9 + fbm(x * 0.1, y * 0.03, seed + 2) * 5));
    let v = 0.25 + n * 0.55 - (groove < 0.18 ? 0.25 : 0) + (groove > 0.9 ? 0.08 : 0);
    const kx = x - w * 0.5;
    const ky = y - h * 0.4;
    if ((kx * kx) / 9 + (ky * ky) / 25 < 1) v -= 0.3;
    if (fbm(x * 0.2, y * 0.2, seed + 5) > 0.66) return Moss(n, x, y);
    return R(v, x, y);
  });
  return P.done();
}
/** 树冠团簇：若干圆团叠加，左上受光，边缘锯齿；cols 换季节色 */
export function canopy(w: number, h: number, seed = 1, o: { n?: number; cols?: string[] } = {}) {
  const P = new PX(w, h);
  const R = mulberry(seed);
  const G = ramp(o.cols ?? ["#03070a", "#081210", "#0e1f19", "#163024", "#21432f", "#2f5a3c"], 0.3);
  const blobs: [number, number, number][] = [];
  const n = o.n ?? 9;
  for (let i = 0; i < n; i++) {
    const a = R() * Math.PI * 2;
    const r = R() * 0.32;
    blobs.push([w * (0.5 + Math.cos(a) * r), h * (0.52 + Math.sin(a) * r * 0.8), (0.16 + R() * 0.14) * w]);
  }
  blobs.sort((a, b) => a[1] - b[1]);
  P.fill((x, y) => {
    let best: number | null = null;
    for (const [cx, cy, r] of blobs) {
      const jag = (h2(Math.floor(x / 2), Math.floor(y / 2), seed + 9) - 0.5) * 3.2;
      const dx = x - cx;
      const dy = (y - cy) * 1.15;
      const d = Math.hypot(dx, dy);
      if (d < r + jag) {
        const lit = (-dx * 0.6 - dy) / r;
        best = 0.4 + lit * 0.28 - (d / r) * 0.18 + (fbm(x * 0.3, y * 0.3, seed) - 0.5) * 0.35;
      }
    }
    if (best === null) return null;
    let v = best;
    if (h2(x, y, seed + 3) > 0.96) v += 0.25;
    return G(v, x, y);
  });
  P.outline(0.5, [2, 4, 6]);
  return P.done();
}
export function fern(w = 44, h = 26, seed = 2) {
  const P = new PX(w, h);
  const R = mulberry(seed);
  const G = ramp(["#07120d", "#10261a", "#1c3d26", "#2d5a34", "#447a44"], 0.3);
  const n = 7;
  for (let i = 0; i < n; i++) {
    const ang = Math.PI * (0.12 + (0.76 * i) / (n - 1)) + (R() - 0.5) * 0.15;
    const len = h * (0.7 + R() * 0.35);
    for (let s = 0; s < len; s += 0.5) {
      const u = s / len;
      const bend = u * u * 0.5 * Math.sign(Math.cos(ang));
      const x = w / 2 + Math.cos(ang + bend) * s * 1.1;
      const y = h - Math.sin(ang + bend) * s * 0.9;
      P.set(x, y, G(0.35 + u * 0.2, x | 0, y | 0));
      const lf = (1 - u) * 3.2 + 0.6;
      for (let k = 1; k < lf; k++) {
        if ((s * 2) % 2 >= 1) continue;
        P.set(x + k * Math.sin(ang), y + k * 0.5, G(0.55 + u * 0.3 - k * 0.06, x | 0, y | 0));
        P.set(x - k * Math.sin(ang) * 0.6, y - k * 0.6, G(0.45 + u * 0.2, x | 0, y | 0));
      }
    }
  }
  P.outline(0.45, [2, 5, 4]);
  return P.done();
}
export function grassTuft(w = 18, h = 12, seed = 4) {
  const P = new PX(w, h);
  const R = mulberry(seed);
  const G = ramp(["#0a160f", "#152a19", "#234226", "#355d34", "#4e7a44"], 0.3);
  for (let i = 0; i < 11; i++) {
    const x0 = 2 + R() * (w - 4);
    const lean = (R() - 0.5) * 1.2;
    const hh = h * (0.45 + R() * 0.55);
    for (let y = 0; y < hh; y++) {
      const u = y / hh;
      P.set(x0 + lean * u * u * hh * 0.3, h - 1 - y, G(0.3 + u * 0.6, i, y));
    }
  }
  if (R() > 0.5) {
    const fx = 3 + R() * (w - 6);
    P.set(fx, h - 7, "#c9d7f2");
    P.set(fx + 1, h - 7, "#9fb0d8");
    P.set(fx, h - 8, "#e8eeff");
  }
  return P.done();
}
/** 发光蘑菇：{ c 颜色, e 发光层 } */
export function mushroom(seed = 5, o: { cols?: string[] } = {}) {
  const w = 14;
  const h = 12;
  const P = new PX(w, h);
  const E = new PX(w, h);
  const caps: [number, number, number][] = [[4, 6, 3.2], [9, 7, 2.4], [11.5, 9, 1.6]];
  const C = ramp(o.cols ?? ["#12304a", "#1f5d7a", "#3fa3b8", "#8fe6e6"], 0.3);
  const S = ramp(["#6f6a78", "#a8a3b0", "#d6d2da"], 0.3);
  void seed;
  caps.forEach(([cx, cy, r]) => {
    for (let y = cy; y < h; y++) {
      P.set(cx, y, S(0.6, cx, y));
      if (r > 2) P.set(cx - 1, y, S(0.35, cx, y));
    }
    P.ellipse(cx, cy, r, r * 0.62, (x, y, dx, dy) => {
      const col = C(0.62 - dy * 0.3 - dx * 0.15, x, y);
      if (dy < 0.2) E.set(x, y, col);
      return col;
    });
    if (r > 2) {
      P.set(cx - 1, cy - 1, "#d8ffff");
      E.set(cx - 1, cy - 1, [216, 255, 255]);
    }
  });
  P.outline(0.4, [4, 8, 12]);
  return { c: P.done(), e: E.done() };
}
/** 林地地面：小径（泥土 + 落叶）+ 两侧苔草 + 碎石。toWorld(u, v) → [世界 x, 世界 z] */
export function forestGround(w: number, h: number, toWorld: (u: number, v: number) => [number, number], o: { seed?: number; path?: (x: number) => number; leaf?: string[] } = {}) {
  const P = new PX(w, h);
  const seed = o.seed ?? 21;
  const path = o.path ?? pathZ;
  const G = ramp(["#060b09", "#0c1712", "#13241a", "#1c3322", "#284530", "#355a3a"], 0.3);
  const D = ramp(["#0e0b09", "#1b1511", "#2a2119", "#3a2e22", "#4d3d2c"], 0.3);
  const L = ramp(o.leaf ?? ["#2a1208", "#4a2410", "#6a3a18", "#8a5424"], 0.3);
  P.fill((x, y) => {
    const [wx, wz] = toWorld(x / w, y / h);
    const d = Math.abs(wz - path(wx));
    const edge = 0.95 + (fbm(wx * 0.8, wz * 0.8, seed) - 0.5) * 0.7;
    const n = fbm(x * 0.22, y * 0.22, seed + 2);
    if (d < edge) {
      if (h2(x, y, seed + 7) > 0.985 || (fbm(x * 0.5, y * 0.5, seed + 8) > 0.7 && h2(x, y, seed) > 0.6)) return L(h2(x >> 1, y >> 1, 3), x, y);
      let v = 0.35 + n * 0.45 - (d / edge) * 0.15;
      if (h2(x, y, seed + 1) > 0.97) v += 0.35;
      return D(v, x, y);
    }
    let v = 0.25 + n * 0.6 + (fbm(x * 0.06, y * 0.06, seed + 4) - 0.5) * 0.4;
    if (h2(x, y, seed + 3) > 0.94) v += 0.2;
    return G(v, x, y);
  });
  return P.done();
}
/** 远景树林剪影 */
export function treeline(w: number, h: number, seed = 8) {
  const P = new PX(w, h);
  const c1 = hex("#07100f");
  const c2 = hex("#0b1715");
  for (let x = 0; x < w; x++) {
    const top = h * (0.08 + 0.35 * fbm(x * 0.05, 0, seed, 3) + 0.12 * Math.abs(Math.sin(x * 0.09)));
    for (let y = Math.floor(top); y < h; y++) P.set(x, y, y - top < 2 ? c2 : c1);
  }
  for (let i = 0; i < w / 14; i++) {
    const x0 = (h2(i, 0, seed) * w) | 0;
    const tw = 2 + ((h2(i, 1, seed) * 4) | 0);
    P.rect(x0, h * 0.4, tw, h, [5, 9, 9]);
  }
  return P.done();
}

/** 林地套件：缓存的树皮材质、树冠贴图；tree() 造 3D 树（像素树皮 + 立牌树冠）；scatter() 实例化散布立牌 */
export function forestKit(seed = 31, o: { canopyCols?: string[] } = {}) {
  const R = mulberry(seed);
  const barkM = [bark(48, 48, 3), bark(48, 48, 7)].map((c) => mat(c, { rough: 0.95 }));
  const canopyTex = [0, 1, 2, 3].map((i) => texOf(canopy(150, 104, 11 + i * 7, { n: 8 + i, cols: o.canopyCols })));
  /** 树：半径 r、高 hgt 米；canopy 树冠个数（0 = 只有树干），cs 树冠大小，ch 树冠高度比例 */
  function tree(x: number, z: number, r: number, hgt: number, t: { b?: number; canopy?: number; cs?: number; ch?: number } = {}) {
    const g = new THREE.Group();
    const geo = new THREE.CylinderGeometry(r * 0.82, r * 1.05, hgt, 10, 3);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const k = 1 + (h2(i % 11, Math.round(y), 5) - 0.5) * 0.12;
      p.setX(i, p.getX(i) * k);
      p.setZ(i, p.getZ(i) * k);
    }
    geo.translate(0, hgt / 2, 0);
    const bm = barkM[(t.b ?? 0) & 1];
    g.add(mesh(geo, bm));
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + R();
      const rg = new THREE.ConeGeometry(r * 0.5, r * 1.6, 5);
      rg.rotateZ(Math.PI / 2 + 0.9);
      rg.rotateY(a);
      rg.translate(Math.cos(a) * r * 0.9, r * 0.25, -Math.sin(a) * r * 0.9);
      g.add(mesh(rg, bm));
    }
    const nC = t.canopy ?? 3;
    for (let k = 0; k < nC; k++) {
      const s = (t.cs ?? 5.5) * (0.75 + R() * 0.5);
      const c = billboard(canopyTex[(k + (t.b ?? 0)) % 4], s, s * 0.69, { ay: 0.5, shadow: true });
      c.position.set((R() - 0.5) * s * 0.5, hgt * (t.ch ?? 0.82) + (R() - 0.3) * 1.6, (R() - 0.5) * 1.2);
      g.add(c);
    }
    g.position.set(x, 0, z);
    return g;
  }
  /** 实例化立牌散布（草丛、蕨…）：place(i) → [x, z, 缩放] */
  function scatter(canvas: HTMLCanvasElement, wM: number, hM: number, n: number, place: (i: number) => [number, number, number]) {
    const tex = texOf(canvas);
    const S = spriteMats(tex, null);
    const geo = new THREE.PlaneGeometry(wM, hM).translate(0, hM / 2, 0);
    const im = new THREE.InstancedMesh(geo, S.m, n);
    im.castShadow = true;
    im.customDepthMaterial = S.depth;
    im.customDistanceMaterial = S.dist;
    const ob = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const [x, z, s] = place(i);
      ob.position.set(x, 0, z);
      ob.rotation.set(0, (R() - 0.5) * 0.5, 0);
      ob.scale.set(s * (R() > 0.5 ? 1 : -1), s, s);
      ob.updateMatrix();
      im.setMatrixAt(i, ob.matrix);
    }
    return im;
  }
  /** 林地地面平面（宽 GW、深 GD 米，中心 z = GZ） */
  function groundPlane(GW: number, GD: number, GZ: number, g: { seed?: number; path?: (x: number) => number } = {}) {
    const gc = forestGround(GW * PPM, GD * PPM, (u, v) => [-GW / 2 + u * GW, GZ - GD / 2 + v * GD], g);
    const gm = new THREE.MeshStandardMaterial({ map: texOf(gc), roughness: 0.95 });
    const gnd = new THREE.Mesh(new THREE.PlaneGeometry(GW, GD), gm);
    gnd.rotation.x = -Math.PI / 2;
    gnd.position.z = GZ;
    gnd.receiveShadow = true;
    return gnd;
  }
  return { R, barkM, canopyTex, tree, scatter, groundPlane };
}
