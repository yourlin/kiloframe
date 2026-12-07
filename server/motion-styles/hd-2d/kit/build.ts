// 布景搭建：世界坐标 UV、像素材质、立牌（受光 + 镂空投影）、光晕、接触影、房子、道具、火、窗、灯柱、火盆、远山。
import * as THREE from "three";
import { PX, PPM, ramp, texOf, woodPlanks, plaster, shingles, radialTex, hex, cobbles, rock } from "./pixel";
import { fbm, flick, h2 } from "./math";

/** 按法线做平面投影 UV（米 / tile）：任何几何体上的像素密度一致 */
export function worldUV(geo0: THREE.BufferGeometry, tile: number, o: { swap?: boolean; ou?: number; ov?: number } = {}) {
  const geo = geo0.index ? geo0.toNonIndexed() : geo0;
  geo.computeVertexNormals();
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const ax = Math.abs(n.getX(i));
    const ay = Math.abs(n.getY(i));
    const az = Math.abs(n.getZ(i));
    let u: number;
    let v: number;
    if (ay >= ax && ay >= az) {
      u = o.swap ? z : x;
      v = o.swap ? x : z;
    } else if (ax >= az) {
      u = z * Math.sign(n.getX(i) || 1);
      v = y;
    } else {
      u = x * Math.sign(n.getZ(i) || 1);
      v = y;
    }
    uv[i * 2] = (u + (o.ou ?? 0)) / tile;
    uv[i * 2 + 1] = (v + (o.ov ?? 0)) / tile;
  }
  geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  return geo;
}
/** 像素贴图 → 标准材质；userData.tile = 贴图覆盖的米数 */
export function mat(canvas: HTMLCanvasElement, o: { rough?: number; color?: string; mip?: boolean; em?: HTMLCanvasElement; emCol?: string; emI?: number } = {}) {
  const t = texOf(canvas, { repeat: [1, 1], mip: o.mip });
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: o.rough ?? 0.92, metalness: 0, color: o.color ?? "#ffffff" });
  if (o.em) {
    m.emissiveMap = texOf(o.em, { repeat: [1, 1] });
    m.emissive = new THREE.Color(o.emCol ?? "#ffffff");
    m.emissiveIntensity = o.emI ?? 1;
  }
  m.userData.tile = canvas.width / PPM;
  return m;
}
/** 带世界 UV 的网格（默认投影、受影） */
export function mesh(geo: THREE.BufferGeometry, m: THREE.Material, o: { cast?: boolean; recv?: boolean; swap?: boolean; ou?: number; ov?: number } = {}) {
  const g = worldUV(geo, (m.userData.tile as number) ?? 4, o);
  const me = new THREE.Mesh(g, m);
  me.castShadow = o.cast ?? true;
  me.receiveShadow = o.recv ?? true;
  return me;
}
/** 底面在 y=0 的盒子 */
export const box = (w: number, h: number, d: number, m: THREE.Material, o?: { cast?: boolean; recv?: boolean }) => {
  const g = new THREE.BoxGeometry(w, h, d);
  g.translate(0, h / 2, 0);
  return mesh(g, m, o);
};

export type MatName = "plank" | "plankDark" | "beam" | "wall" | "wall2" | "wall3" | "roof" | "roof2" | "roof3" | "cobble" | "stone";
let M: Record<MatName, THREE.MeshStandardMaterial> | null = null;
/** 常用像素材质（缓存）：木板、深色木板、梁、三种灰泥墙、三种瓦顶、鹅卵石、石墙 */
export function mats() {
  if (M) return M;
  M = {
    plank: mat(woodPlanks(96, 96, { pw: 6, len: 48, seed: 2 })),
    plankDark: mat(woodPlanks(96, 96, { pw: 5, len: 32, seed: 4, cols: ["#1a100c", "#2e1d14", "#452a1b", "#5c3a24", "#74492b"] })),
    beam: mat(woodPlanks(48, 48, { pw: 48, len: 96, seed: 6, nails: false, cols: ["#1a0f0b", "#2a1a12", "#3e2618", "#533420"] })),
    wall: mat(plaster(96, 96, { seed: 3, beams: [{ t: "h", y: 0 }, { t: "v", x: 0 }, { t: "v", x: 48 }, { t: "d", x: 3, y: 3, k: 1, h: 45 }, { t: "d", x: 93, y: 3, k: -1, h: 45 }] })),
    wall2: mat(plaster(96, 96, { seed: 8, wall: ["#5d6068", "#767a82", "#90949a", "#a9acb0"], beams: [{ t: "h", y: 0 }, { t: "h", y: 48 }, { t: "v", x: 0 }, { t: "v", x: 32 }, { t: "v", x: 64 }] })),
    wall3: mat(plaster(96, 96, { seed: 12, wall: ["#6c5646", "#8a6f58", "#a4886c", "#bda283"], beams: [{ t: "h", y: 0 }, { t: "v", x: 0 }, { t: "v", x: 48 }] })),
    roof: mat(shingles(96, 96, { seed: 1 })),
    roof2: mat(shingles(96, 96, { seed: 5, cols: ["#12161c", "#1f2a33", "#2d3b47", "#3e4f5c", "#546676"] })),
    roof3: mat(shingles(96, 96, { seed: 9, cols: ["#1a140e", "#2e2418", "#4a3b25", "#645034", "#7d6746"] })),
    cobble: mat(cobbles(96, 96, { seed: 4 })),
    stone: mat(rock(96, 96, { seed: 2, cols: ["#15141a", "#26252c", "#383640", "#4b4852", "#615d66"] })),
  };
  return M;
}

// —— 立牌：受光的 Lambert 平面 + 镂空阴影（锚点默认在底边中点） ——
export function spriteMats(tex: THREE.Texture, emTex?: THREE.Texture | null, o: { emCol?: string; emI?: number; color?: string } = {}) {
  const m = new THREE.MeshLambertMaterial({
    map: tex,
    alphaTest: 0.5,
    side: THREE.DoubleSide,
    emissiveMap: emTex || null,
    emissive: emTex ? new THREE.Color(o.emCol ?? "#ffffff") : new THREE.Color(0),
    emissiveIntensity: o.emI ?? 1,
  });
  if (o.color) m.color.set(o.color);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  const dist = new THREE.MeshDistanceMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide });
  return { m, depth, dist };
}
export type BillboardOpts = { ax?: number; ay?: number; em?: THREE.Texture | null; emCol?: string; emI?: number; shadow?: boolean; receive?: boolean; color?: string };
/** 竖立的像素立牌（宽 wM、高 hM 米）：受光、投出镂空影子 */
export function billboard(tex: THREE.Texture, wM: number, hM: number, o: BillboardOpts = {}) {
  const geo = new THREE.PlaneGeometry(wM, hM);
  geo.translate((0.5 - (o.ax ?? 0.5)) * wM, hM / 2 - (o.ay ?? 0) * hM, 0);
  const S = spriteMats(tex, o.em, o);
  const me = new THREE.Mesh(geo, S.m);
  me.castShadow = o.shadow ?? true;
  me.receiveShadow = o.receive ?? false;
  me.customDepthMaterial = S.depth;
  me.customDistanceMaterial = S.dist;
  return me;
}
/** 精灵受光上限：灯贴着人物时不把像素照爆（outgoingLight ≤ diffuse·cap + 自发光） */
export function capSpriteLight(m: THREE.Material, cap = 1.35) {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <opaque_fragment>",
      `outgoingLight = min(outgoingLight, diffuseColor.rgb * ${cap.toFixed(3)} + totalEmissiveRadiance);\n#include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => "cap" + cap;
  m.needsUpdate = true;
}
/** 加色光晕精灵（总是面向相机）：给每个光源一个，泛光才有东西可抓。opacity 控制亮度 */
export function glow(col: string, size: number, i = 1) {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: radialTex("glow", [[0, "rgba(255,255,255,1)"], [0.18, "rgba(255,255,255,.55)"], [0.45, "rgba(255,255,255,.12)"], [1, "rgba(255,255,255,0)"]]),
      color: new THREE.Color(col).multiplyScalar(i),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      transparent: true,
      fog: false,
    }),
  );
  s.scale.set(size, size, 1);
  return s;
}
/** 地面接触影（柔和椭圆） */
export function blob(r: number, a = 0.5, col = "#0a0608") {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(r * 2, r * 1.2),
    new THREE.MeshBasicMaterial({
      map: radialTex("blob", [[0, "rgba(255,255,255,1)"], [0.5, "rgba(255,255,255,.5)"], [1, "rgba(255,255,255,0)"]]),
      color: col,
      transparent: true,
      opacity: a,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 1;
  return m;
}

// —— 窗：像素窗格，自发光（emissiveIntensity 控制亮灯 0~2.2） ——
export function windowMat(lit = 2.2) {
  const P = new PX(12, 16);
  const E = new PX(12, 16);
  const F = ramp(["#1a0f0b", "#33200f", "#4d3219"]);
  const G = ramp(["#8a3e14", "#e0822c", "#ffc05a", "#ffe6a4"]);
  P.fill((x, y) => {
    const fr = x === 0 || x === 11 || y === 0 || y === 15 || x === 5 || x === 6 || y === 7;
    if (fr) return F(y === 0 || x === 0 ? 0.9 : 0.4, x, y);
    const v = 0.55 + (1 - y / 16) * 0.2 + (h2(x, y, 3) - 0.5) * 0.25 - (x > 6 && y > 8 ? 0.3 : 0);
    const c = G(v, x, y);
    E.set(x, y, c);
    return c;
  });
  return new THREE.MeshStandardMaterial({ map: texOf(P.done()), emissiveMap: texOf(E.done()), emissive: new THREE.Color("#ffffff"), emissiveIntensity: lit, roughness: 0.6 });
}
let _win: THREE.MeshStandardMaterial | null = null;
export function windowQuad(w = 0.8, h = 1.05, m?: THREE.Material) {
  if (!_win) _win = windowMat();
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), m ?? _win);
}

export type HouseOpts = {
  x: number; z: number; y?: number; w: number; d: number; h: number; rh?: number;
  wall?: MatName; roof?: MatName; door?: number; chimney?: boolean; ry?: number;
  /** 前墙（+z）窗 [x, y]；upper 二楼小窗；side 侧墙窗 [z, y, ±1] */
  windows?: [number, number][]; upper?: [number, number][]; side?: [number, number, number][];
  /** 窗户材质（想单独控制这栋房子亮灯时传 windowMat(0)，再改 emissiveIntensity） */
  winMat?: THREE.Material;
};
/** 木筋房：墙体 + 山墙 + 两坡出檐屋顶 + 屋脊 + 烟囱 + 窗 + 门。userData.windows = 窗网格 */
export function house(o: HouseOpts) {
  const MM = mats();
  const g = new THREE.Group();
  const { w, d, h } = o;
  const rh = o.rh ?? w * 0.45;
  const wm = MM[o.wall ?? "wall"];
  const rm = MM[o.roof ?? "roof"];
  g.add(box(w, h, d, wm));
  const tri = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, rh)]);
  for (const s of [-1, 1]) {
    const tg = new THREE.ShapeGeometry(tri);
    tg.rotateY((Math.PI / 2) * s);
    tg.translate((s * w) / 2, h, 0);
    g.add(mesh(tg, wm));
  }
  const ov = 0.35;
  const sl = Math.hypot(d / 2 + ov, rh + (ov * rh) / (d / 2));
  for (const s of [-1, 1]) {
    const pg = new THREE.BoxGeometry(w + ov * 2, 0.14, sl);
    pg.translate(0, 0, (s * sl) / 2);
    const m = mesh(pg, rm);
    m.rotation.x = s * Math.atan2(rh, d / 2);
    m.position.set(0, h + rh + 0.06, 0);
    g.add(m);
  }
  const ridge = box(w + ov * 2 + 0.1, 0.16, 0.22, MM.beam);
  ridge.position.set(0, h + rh, 0);
  g.add(ridge);
  if (o.chimney !== false) {
    const c = box(0.6, rh + 1.2, 0.6, MM.wall2);
    c.position.set(w * 0.25, h, -d * 0.15);
    g.add(c);
  }
  const wins: THREE.Mesh[] = [];
  (o.windows ?? [[-w * 0.25, h * 0.55], [w * 0.25, h * 0.55]]).forEach(([x, y]) => {
    const q = windowQuad(0.8, 1.05, o.winMat);
    q.position.set(x, y, d / 2 + 0.02);
    g.add(q);
    wins.push(q);
    const sill = box(0.95, 0.08, 0.18, MM.beam, { cast: false });
    sill.position.set(x, y - 0.6, d / 2 + 0.06);
    g.add(sill);
  });
  (o.upper ?? []).forEach(([x, y]) => {
    const q = windowQuad(0.7, 0.9, o.winMat);
    q.position.set(x, y, d / 2 + 0.02);
    g.add(q);
    wins.push(q);
  });
  (o.side ?? []).forEach(([z, y, s]) => {
    const q = windowQuad(0.7, 0.95, o.winMat);
    q.rotation.y = (Math.PI / 2) * s;
    q.position.set(s * (w / 2 + 0.02), y, z);
    g.add(q);
    wins.push(q);
  });
  if (o.door !== undefined) {
    const dm = box(1.0, 1.9, 0.12, MM.plankDark);
    dm.position.set(o.door, 0, d / 2 + 0.02);
    g.add(dm);
  }
  g.position.set(o.x, o.y ?? 0, o.z);
  g.rotation.y = o.ry ?? 0;
  g.userData.windows = wins;
  return g;
}

export function crate(s = 0.8) {
  const P = new PX(20, 20);
  const R = ramp(["#2a180e", "#4a2e18", "#6e4826", "#8c6034"]);
  P.fill((x, y) => {
    const edge = x < 2 || y < 2 || x > 17 || y > 17;
    const diag = Math.abs(x - y) < 1.5;
    let v = edge || diag ? 0.75 : 0.45 + (h2(x >> 2, y, 5) - 0.5) * 0.3;
    if (y % 5 === 0 && !edge) v -= 0.2;
    return R(v, x, y);
  });
  const b = new THREE.Mesh(new THREE.BoxGeometry(s, s, s).translate(0, s / 2, 0), new THREE.MeshStandardMaterial({ map: texOf(P.done()), roughness: 0.95 }));
  b.castShadow = b.receiveShadow = true;
  return b;
}
export function barrel(r = 0.35, h = 0.9) {
  const P = new PX(24, 24);
  const R = ramp(["#24140c", "#43281a", "#654028", "#7f5634"]);
  const Hp = ramp(["#1a1a20", "#3a3a44", "#5a5a66"]);
  P.fill((x, y) => {
    if (y === 3 || y === 4 || y === 19 || y === 20) return Hp(y % 2 ? 0.3 : 0.8, x, y);
    return R(0.5 + (x % 4 === 0 ? -0.25 : 0) + (h2(x >> 2, 0, 3) - 0.5) * 0.3, x, y);
  });
  const g = new THREE.CylinderGeometry(r * 0.92, r * 0.92, h, 12, 3);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / h;
    const k = 1 + 0.09 * (1 - 4 * y * y);
    pos.setX(i, pos.getX(i) * k);
    pos.setZ(i, pos.getZ(i) * k);
  }
  g.translate(0, h / 2, 0);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: texOf(P.done()), roughness: 0.9 }));
  m.castShadow = m.receiveShadow = true;
  return m;
}

// —— 像素火焰：6 帧图集，每秒 10 帧，面向相机 ——
let _fire: { t: THREE.CanvasTexture; n: number } | null = null;
function fireAtlas() {
  if (_fire) return _fire;
  const FWp = 16;
  const FHp = 22;
  const n = 6;
  const P = new PX(FWp * n, FHp);
  const G = ramp(["#b3260e", "#f0561a", "#ff9a2a", "#ffd35a", "#fff6c8"], 0.3);
  for (let f = 0; f < n; f++)
    for (let y = 0; y < FHp; y++)
      for (let x = 0; x < FWp; x++) {
        const u = (x + 0.5 - FWp / 2) / (FWp / 2);
        const v = 1 - (y + 0.5) / FHp;
        const wob = Math.sin(v * 7 + f * 1.05) * 0.12 * v + (fbm(x * 0.3, y * 0.25 - f * 1.4, 7) - 0.5) * 0.5 * v;
        const wid = Math.pow(1 - v, 0.7) * (1 - v * 0.15);
        const d = Math.abs(u - wob) / Math.max(0.05, wid);
        const heat = 1 - d - v * 0.55 + (fbm(x * 0.5 + f, y * 0.4 - f * 2, 3) - 0.5) * 0.5;
        if (heat > 0.05) P.set(f * FWp + x, y, G(Math.min(0.99, heat * 1.25), x, y));
      }
  _fire = { t: texOf(P.done()), n };
  return _fire;
}
export type Fire = THREE.Mesh & { userData: { update: (t: number, cam: THREE.Camera, k?: number) => void } };
/** 像素火焰立牌（高 size 米）。每帧调用 fire.userData.update(t, cam, 大小倍数) */
export function fire(size = 0.8, o: { seed?: number; i?: number } = {}) {
  const A = fireAtlas();
  const t = A.t.clone();
  t.needsUpdate = true;
  t.repeat.set(1 / A.n, 1);
  const m = new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.3, depthWrite: false, color: new THREE.Color(1, 1, 1).multiplyScalar(o.i ?? 3.2), fog: false });
  const geo = new THREE.PlaneGeometry(size * 0.73, size);
  geo.translate(0, size / 2, 0);
  const me = new THREE.Mesh(geo, m) as unknown as Fire;
  me.renderOrder = 3;
  const wp = new THREE.Vector3();
  me.userData.update = (tt, cam, k = 1) => {
    t.offset.x = (Math.floor(tt * 10 + (o.seed ?? 0)) % A.n) / A.n;
    me.getWorldPosition(wp);
    me.rotation.y = Math.atan2(cam.position.x - wp.x, cam.position.z - wp.z);
    me.scale.setScalar(Math.max(0.001, k));
  };
  return me;
}

/** 远山剪影（像素山脊立牌，底边在 y=0） */
export function ridge(wM: number, hM: number, col: string, seed: number, o: { ppm?: number; f?: number } = {}) {
  const W = Math.round(wM * (o.ppm ?? 3));
  const H = Math.round(hM * (o.ppm ?? 3));
  const P = new PX(W, H);
  const c = hex(col);
  for (let x = 0; x < W; x++) {
    const top = H * (1 - (0.35 + 0.6 * fbm(x * (o.f ?? 0.012), 0, seed, 4)));
    for (let y = Math.floor(top); y < H; y++) P.set(x, y, y - top < 2 ? [c[0] + 14, c[1] + 16, c[2] + 20] : c);
  }
  const m = new THREE.MeshBasicMaterial({ map: texOf(P.done()), transparent: true, alphaTest: 0.5, fog: true });
  return new THREE.Mesh(new THREE.PlaneGeometry(wM, hM).translate(0, hM / 2, 0), m);
}

export type Lamp = { g: THREE.Group; L: THREE.PointLight; lamp: THREE.Mesh; gl: THREE.Sprite; update: (t: number, level?: number) => void };
/** 街灯：木杆 + 横臂 + 发光灯箱 + 点光源 + 光晕。update(t, 亮度 0~1) 带闪烁 */
export function lampPost(x: number, z: number, o: { h?: number; col?: string; intensity?: number; seed?: number; shadow?: boolean } = {}): Lamp {
  const MM = mats();
  const hgt = o.h ?? 3;
  const col = o.col ?? "#ffae55";
  const I = o.intensity ?? 12;
  const g = new THREE.Group();
  g.add(box(0.14, hgt, 0.14, MM.plankDark));
  const arm = box(0.6, 0.08, 0.08, MM.plankDark);
  arm.position.set(0.25, hgt - 0.15, 0);
  g.add(arm);
  const lm = new THREE.MeshStandardMaterial({ color: "#2a2016", emissive: "#ffb45a", emissiveIntensity: 4 });
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 0.26), lm);
  lamp.position.set(0.5, hgt - 0.42, 0);
  g.add(lamp);
  const L = new THREE.PointLight(col, I, 14, 2);
  L.position.set(0.5, hgt - 0.5, 0);
  if (o.shadow) {
    L.castShadow = true;
    L.shadow.mapSize.set(1024, 1024);
    L.shadow.bias = -0.004;
  }
  g.add(L);
  const gl = glow("#ffb25e", 1.6, 1.2);
  gl.position.copy(lamp.position);
  g.add(gl);
  g.position.set(x, 0, z);
  const seed = o.seed ?? 5;
  return {
    g, L, lamp, gl,
    update: (t, level = 1) => {
      const k = level * flick(t, seed);
      L.intensity = I * Math.pow(Math.max(0, k), 1.3);
      lm.emissiveIntensity = 4 * level;
      gl.material.opacity = Math.min(1, level);
    },
  };
}

export type Brazier = { g: THREE.Group; L: THREE.PointLight; update: (t: number, cam: THREE.Camera, level?: number) => void };
/** 火盆：铁碗 + 三脚 + 炭 + 像素火 + 投影点光源 + 光晕 */
export function brazier(x: number, z: number, o: { intensity?: number; shadow?: boolean } = {}): Brazier {
  const g = new THREE.Group();
  const bm = new THREE.MeshStandardMaterial({ color: "#2a2a30", roughness: 0.6, metalness: 0.5, side: THREE.DoubleSide });
  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.2, 0.26, 10, 1, true), bm);
  bowl.position.y = 0.78;
  g.add(bowl);
  for (let i = 0; i < 3; i++) {
    const l = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.8, 5), bm);
    const a = (i / 3) * Math.PI * 2;
    l.position.set(Math.cos(a) * 0.17, 0.4, Math.sin(a) * 0.17);
    l.rotation.set(Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25);
    g.add(l);
  }
  const coals = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color("#ff5a1a").multiplyScalar(2.2) }));
  coals.position.y = 0.88;
  g.add(coals);
  const bf = fire(0.75, { seed: 2 });
  bf.position.y = 0.86;
  g.add(bf);
  const I = o.intensity ?? 16;
  const L = new THREE.PointLight("#ff8c3a", I, 16, 2);
  L.position.set(0, 1.35, 0.15);
  if (o.shadow !== false) {
    L.castShadow = true;
    L.shadow.mapSize.set(1024, 1024);
    L.shadow.bias = -0.004;
    L.shadow.camera.near = 0.1;
  }
  g.add(L);
  const G = glow("#ff9a4a", 2.4, 1.1);
  G.position.y = 1.15;
  g.add(G);
  g.position.set(x, 0, z);
  return {
    g, L,
    update: (t, cam, level = 1) => {
      const fk = flick(t, 1) * level;
      L.intensity = I * fk;
      G.material.opacity = (0.8 + 0.2 * fk) * level;
      bf.userData.update(t, cam, Math.max(0.001, level));
    },
  };
}
