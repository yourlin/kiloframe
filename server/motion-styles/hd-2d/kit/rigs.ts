// 布景的光和气氛：按"光调"一键搭好雾、天空、星星、月光（投影）和半球补光；随身灯（提灯）、冷色前补光、浮尘、火星、萤火；
// 港口道具：帆船、灯塔（含旋转光带）、远船剪影、岸边浪沫。
import * as THREE from "three";
import { PX, ramp, texOf, woodPlanks, rock, cobbles } from "./pixel";
import { flick, fbm, mulberry, h2 } from "./math";
import { glow, mat, mesh, box, mats } from "./build";
import { sky, stars, particles, beamCard, Sky, BeamCard } from "./fx";
import type { Char } from "./chars";

/** 光调：每个布景一种雾色、一种主光。night* 来自原版示范片【测】，其余是按原说明书举例推断的【推】 */
export type LightKey = {
  fog: string; fogDensity: number; top: string; mid: string; hor: string;
  moon: string; moonI: number; moonPos: [number, number, number]; hemiSky: string; hemiGround: string; hemiI: number;
  stars: number; exposure: number; bloom: number; threshold: number; vignette: number; warm: number;
};
export const KEYS: Record<"nightHarbor" | "nightForest" | "storm" | "dusk" | "noonSnow" | "dawn", LightKey> = {
  nightHarbor: { fog: "#16223a", fogDensity: 0.0105, top: "#050818", mid: "#101d3e", hor: "#2c4262", moon: "#8fa8e0", moonI: 1.1, moonPos: [-30, 40, -40], hemiSky: "#3a4c7a", hemiGround: "#0a0a12", hemiI: 0.9, stars: 900, exposure: 1.15, bloom: 0.55, threshold: 0.85, vignette: 0.62, warm: 0.1 },
  nightForest: { fog: "#152a48", fogDensity: 0.04, top: "#0b1630", mid: "#132540", hor: "#1d3352", moon: "#86a4e0", moonI: 1.2, moonPos: [-8, 20, 7], hemiSky: "#34507e", hemiGround: "#07090c", hemiI: 1.0, stars: 0, exposure: 1.2, bloom: 0.6, threshold: 0.8, vignette: 0.72, warm: 0 },
  storm: { fog: "#1c2334", fogDensity: 0.02, top: "#0a0d16", mid: "#161c2a", hor: "#2a3244", moon: "#9aa8c8", moonI: 0.8, moonPos: [-20, 30, -10], hemiSky: "#3a4458", hemiGround: "#0a0a10", hemiI: 0.9, stars: 0, exposure: 1.15, bloom: 0.55, threshold: 0.85, vignette: 0.66, warm: 0.05 },
  dusk: { fog: "#3a2c48", fogDensity: 0.012, top: "#1c1840", mid: "#4a3268", hor: "#c0708a", moon: "#e0a0a8", moonI: 1.2, moonPos: [-40, 18, -30], hemiSky: "#6a4c88", hemiGround: "#140c18", hemiI: 1.0, stars: 200, exposure: 1.1, bloom: 0.5, threshold: 0.85, vignette: 0.55, warm: 0.15 },
  noonSnow: { fog: "#b8c2cc", fogDensity: 0.012, top: "#6a8cb0", mid: "#9cb4cc", hor: "#dfe6ec", moon: "#fff6e8", moonI: 2.4, moonPos: [-20, 50, 20], hemiSky: "#d8e2ec", hemiGround: "#606870", hemiI: 1.4, stars: 0, exposure: 1.0, bloom: 0.35, threshold: 0.95, vignette: 0.45, warm: 0 },
  dawn: { fog: "#40465a", fogDensity: 0.012, top: "#1a2440", mid: "#4a5a80", hor: "#e8a878", moon: "#ffc898", moonI: 1.4, moonPos: [40, 12, -40], hemiSky: "#7080a8", hemiGround: "#141018", hemiI: 1.0, stars: 80, exposure: 1.1, bloom: 0.5, threshold: 0.85, vignette: 0.55, warm: 0.12 },
};

export type Rig = { key: LightKey; sky: Sky; stars: THREE.Points | null; moon: THREE.DirectionalLight; hemi: THREE.HemisphereLight; fog: THREE.FogExp2;
  /** 每帧：天空亮度、星星闪烁；amb 环境倍数（闪电、全黑那一拍时调） */
  update: (t: number, amb?: number) => void };
/** 一键搭光：雾 + 天空穹顶 + 星星 + 投影月光（2048 阴影贴图，覆盖 ±shadowR 米）+ 半球补光 */
export function lightRig(scene: THREE.Scene, key: LightKey, o: { shadowR?: number; moonDir?: THREE.Vector3 } = {}): Rig {
  const fog = new THREE.FogExp2(key.fog, key.fogDensity);
  scene.fog = fog;
  const md = o.moonDir ?? new THREE.Vector3(...key.moonPos).normalize().multiply(new THREE.Vector3(1, 0.6, 1));
  const S = sky({ top: key.top, mid: key.mid, hor: key.hor, moonDir: md, moonCol: "#dfe8ff", moonI: key.stars > 0 ? 1 : 0.2 });
  scene.add(S.mesh);
  const st = key.stars > 0 ? stars(key.stars, 5) : null;
  if (st) scene.add(st);
  const moon = new THREE.DirectionalLight(key.moon, key.moonI);
  moon.position.set(...key.moonPos);
  moon.castShadow = true;
  moon.shadow.mapSize.set(2048, 2048);
  const R = o.shadowR ?? 40;
  Object.assign(moon.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 200 });
  moon.shadow.bias = -0.0006;
  moon.shadow.normalBias = 0.02;
  scene.add(moon, moon.target);
  const hemi = new THREE.HemisphereLight(key.hemiSky, key.hemiGround, key.hemiI);
  scene.add(hemi);
  return {
    key, sky: S, stars: st, moon, hemi, fog,
    update: (t, amb = 1) => {
      S.u.k.value = amb;
      if (st) (st.material as THREE.ShaderMaterial).uniforms.t.value = t;
      if (st) (st.material as THREE.ShaderMaterial).uniforms.k.value = amb;
      hemi.intensity = key.hemiI * amb;
      moon.intensity = key.moonI * amb;
    },
  };
}

export type CarriedLight = { light: THREE.PointLight; halo: THREE.Sprite; halo2: THREE.Sprite; fill: THREE.PointLight;
  /** 每帧：把灯放到人物这一帧的提灯位置，往镜头方向挪 0.45 m；lit 0~1；flare 点燃瞬间的光晕放大（0~1） */
  place: (ch: Char, frameName: string, cam: THREE.Camera, t: number, lit: number, o?: { flip?: boolean; flare?: number; fill?: number }) => void };
/** 随身的灯：投影点光源（亮度 ∝ lit^1.3）+ 光晕（halo 大小、haloA 亮度）+ 大片暖晕（halo2 亮度，0 = 不要）+ 人物前方 2 m 的冷色补光（立牌背光会全黑，补光不能省）。
 *  原版：港口 { intensity 2.6, dist 10, decay 2, halo 1.1, haloA .8, halo2 0 }；夜林 { intensity 14, dist 16, decay 1.3, halo 1.25, halo2 .3 } */
export function carriedLight(
  scene: THREE.Scene,
  o: { col?: string; intensity?: number; dist?: number; decay?: number; fillCol?: string; fillI?: number; shadow?: boolean; halo?: number; haloA?: number; halo2?: number } = {},
): CarriedLight {
  const I = o.intensity ?? 14;
  const light = new THREE.PointLight(o.col ?? "#ffa648", 0, o.dist ?? 16, o.decay ?? 1.3);
  if (o.shadow !== false) {
    light.castShadow = true;
    light.shadow.mapSize.set(1024, 1024);
    light.shadow.bias = -0.003;
    light.shadow.camera.near = 0.06;
  }
  const hs = o.halo ?? 1.25;
  const ha = o.haloA ?? 0.85;
  const h2a = o.halo2 ?? 0.3;
  const halo = glow("#ffc070", hs, 1.1);
  const halo2 = glow("#ff9a40", 4.2, 0.35);
  const fill = new THREE.PointLight(o.fillCol ?? "#9fb2e8", o.fillI ?? 1.4, 7, 2);
  scene.add(light, halo, halo2, fill);
  const toCam = new THREE.Vector3();
  return {
    light, halo, halo2, fill,
    place(ch, frameName, cam, t, lit, p = {}) {
      const lp = ch.lanternPos(frameName, p.flip);
      toCam.copy(cam.position).sub(lp).setY(0).normalize();
      light.position.copy(lp).addScaledVector(toCam, 0.45);
      light.position.y += 0.06;
      const fk = flick(t, 3);
      const vis = ch.root.visible ? 1 : 0;
      light.intensity = vis * I * Math.pow(Math.max(0, lit), 1.3) * fk;
      halo.position.copy(lp).addScaledVector(toCam, 0.05);
      halo.material.opacity = vis * lit * (ha + 0.15 * (fk - 1));
      halo.scale.setScalar(hs * (1 + (p.flare ?? 0) * 1.6));
      halo2.position.copy(halo.position);
      halo2.material.opacity = vis * lit * h2a * fk;
      halo2.visible = h2a > 0;
      fill.position.set(ch.root.position.x + toCam.x * 2 + 0.4, 1.6, ch.root.position.z + toCam.z * 2);
      fill.intensity = vis * (p.fill ?? o.fillI ?? 1.4);
    },
  };
}

/** 浮尘 / 海雾：在 box 里缓慢漂移的冷色柔点 */
export function dust(n: number, bx: [number, number, number, number, number, number], o: { seed?: number; col?: [number, number, number]; size?: number; alpha?: number; drift?: number } = {}) {
  const R = mulberry(o.seed ?? 77);
  const [x0, y0, z0, x1, y1, z1] = bx;
  const D = [...Array(n)].map(() => [x0 + R() * (x1 - x0), y0 + R() * (y1 - y0), z0 + R() * (z1 - z0), R() * 10]);
  const c = o.col ?? [0.7, 0.8, 1];
  return particles(n, (i, t, p) => {
    const d = D[i];
    p.x = d[0] + Math.sin(t * 0.2 + d[3]) * 0.8 + t * (o.drift ?? 0.15);
    p.y = d[1] + Math.sin(t * 0.3 + d[3] * 2) * 0.3;
    p.z = d[2];
    p.a = (o.alpha ?? 0.25) + 0.2 * Math.sin(t * 1.3 + d[3]);
    p.s = o.size ?? 0.05;
    p.r = c[0];
    p.g = c[1];
    p.b = c[2];
  }, { soft: true });
}
/** 火星：从 (x, y, z) 往上飘，方形像素点 */
export function embers(n: number, x: number, y: number, z: number, o: { rise?: number; spread?: number } = {}) {
  return particles(n, (i, t, p) => {
    const ph = (t * 0.5 + h2(i, 1)) % 1;
    const x0 = (h2(i, 2) - 0.5) * (o.spread ?? 0.4);
    p.x = x + x0 + Math.sin(t * 2 + i) * 0.15 * ph;
    p.y = y + ph * (o.rise ?? 2.2);
    p.z = z + (h2(i, 3) - 0.5) * 0.3;
    p.a = (1 - ph) * 1.4;
    p.s = 0.035;
    p.r = 3;
    p.g = 1.3;
    p.b = 0.35;
  });
}
/** 萤火虫：box 里慢飞、一明一暗的黄绿柔点 */
export function fireflies(n: number, bx: [number, number, number, number, number, number], seed = 31) {
  const R = mulberry(seed);
  const [x0, y0, z0, x1, y1, z1] = bx;
  const F = [...Array(n)].map(() => [x0 + R() * (x1 - x0), y0 + R() * (y1 - y0), z0 + R() * (z1 - z0), R() * 20, 0.5 + R()]);
  return particles(n, (i, t, p) => {
    const f = F[i];
    p.x = f[0] + Math.sin(t * 0.31 * f[4] + f[3]) * 1.1;
    p.y = f[1] + Math.sin(t * 0.47 + f[3] * 1.7) * 0.35;
    p.z = f[2] + Math.cos(t * 0.23 * f[4] + f[3]) * 0.7;
    const bl = Math.max(0, Math.sin(t * (0.9 + f[4] * 0.6) + f[3] * 3));
    p.a = 0.15 + Math.pow(bl, 3) * 1.6;
    p.s = 0.11;
    p.r = 2.2;
    p.g = 2.8;
    p.b = 0.7;
  }, { soft: true });
}

// —— 港口道具 ——
/** 帆船（船头 +x，约 9 m 长）：返回 group 和船尾灯光晕 */
export function sailboat() {
  const MM = mats();
  const boat = new THREE.Group();
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-4, -1.1);
  hullShape.lineTo(2.6, -1.1);
  hullShape.quadraticCurveTo(4.6, -0.6, 5.2, 0);
  hullShape.quadraticCurveTo(4.6, 0.6, 2.6, 1.1);
  hullShape.lineTo(-4, 1.1);
  hullShape.quadraticCurveTo(-4.5, 0, -4, -1.1);
  const hg = new THREE.ExtrudeGeometry(hullShape, { depth: 1.5, bevelEnabled: false });
  hg.rotateX(-Math.PI / 2);
  hg.translate(0, -1.1, 0);
  boat.add(mesh(hg, mat(woodPlanks(96, 96, { pw: 4, len: 96, seed: 21, cols: ["#150d0a", "#2c1b12", "#4a2d1c", "#6b4228", "#86582f"] }))));
  boat.add(mesh(new THREE.BoxGeometry(8.9, 0.14, 2.26).translate(0.4, 0.33, 0), mat(woodPlanks(48, 48, { pw: 48, seed: 3, nails: false, cols: ["#3a0e10", "#6a1a1a", "#8a2a22"] }))));
  boat.add(mesh(new THREE.CylinderGeometry(0.09, 0.12, 9, 8).translate(0, 4.8, 0), MM.beam));
  boat.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 5, 6).rotateZ(Math.PI / 2).translate(-2.2, 3.3, 0), MM.beam));
  const sail = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.18, 4.6, 8).rotateZ(Math.PI / 2).translate(-2.2, 3.55, 0), new THREE.MeshStandardMaterial({ color: "#7d7466", roughness: 1 }));
  sail.castShadow = true;
  boat.add(sail);
  const cabin = box(2, 0.9, 1.6, MM.plank);
  cabin.position.set(-2.4, 0.4, 0);
  boat.add(cabin);
  const bl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.18), new THREE.MeshStandardMaterial({ color: "#2a2016", emissive: "#ffb45a", emissiveIntensity: 4 }));
  bl.position.set(-3.9, 1.3, 0);
  boat.add(bl);
  const g = glow("#ffb25e", 1.2, 1.1);
  g.position.copy(bl.position);
  boat.add(g);
  const rope = new THREE.LineBasicMaterial({ color: "#3a3026" });
  for (const [a, b] of [[[0, 9.2, 0], [5, 0.5, 0]], [[0, 9.2, 0], [-4, 0.5, 0]], [[0, 9.2, 0], [0, 0.5, 1.05]], [[0, 9.2, 0], [0, 0.5, -1.05]]] as [number, number, number][][])
    boat.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(...a), new THREE.Vector3(...b)]), rope));
  return { g: boat, lampGlow: g };
}

export type Lighthouse = { g: THREE.Group; top: THREE.Vector3; glow: THREE.Sprite; light: THREE.PointLight; beams: BeamCard[];
  /** 每帧：lh 灯亮度 0~1.25（failCurve / burst 来驱动），beam 光带亮度，转速 rad/s */
  update: (t: number, cam: THREE.Camera, lh: number, beam?: number, speed?: number, phase?: number) => void };
/** 灯塔（红白相间塔身 + 灯室 + 两道相对的旋转光带 + 大光晕），可选岬角底座 */
export function lighthouse(x: number, y: number, z: number, o: { headland?: boolean; glowSize?: number } = {}): Lighthouse {
  const g = new THREE.Group();
  if (o.headland !== false) {
    const rm = mat(rock(128, 128, { seed: 7, cols: ["#0e0e14", "#1c1b22", "#2b2932", "#3c3a44", "#514e58"] }));
    const hg = new THREE.CylinderGeometry(12, 20, 14, 9, 4);
    const p = hg.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const xx = p.getX(i);
      const yy = p.getY(i);
      const zz = p.getZ(i);
      const k = 1 + (h2(Math.round(xx * 3), Math.round(zz * 3), 4) - 0.5) * 0.25 + (yy > 9 ? -0.08 : 0);
      p.setX(i, xx * k);
      p.setZ(i, zz * k);
    }
    hg.translate(-2, -14.3 + 7, 2);
    g.add(mesh(hg, rm));
    g.add(mesh(new THREE.CylinderGeometry(8, 14, 9, 8, 2).translate(-15, -14.3 + 4.5, 9), rm));
    g.add(mesh(new THREE.CylinderGeometry(11.6, 12, 0.5, 9).translate(-2, -0.2, 2), mat(cobbles(64, 64, { seed: 9, cols: ["#0c140f", "#16241a", "#213626", "#2d4a32", "#3c5c3e"] }))));
  }
  const P = new PX(48, 96);
  const W = ramp(["#8d8a88", "#b9b5ae", "#dcd8cf", "#f0ece2"]);
  const Rr = ramp(["#4a1216", "#7a1f22", "#a2302c", "#c2463a"]);
  P.fill((xx, yy) => {
    const band = Math.floor(yy / 24) % 2 === 1;
    const v = 0.55 + (h2(xx >> 1, yy >> 1, 2) - 0.5) * 0.2 - (yy % 6 === 0 ? 0.15 : 0);
    return band ? Rr(v, xx, yy) : W(v, xx, yy);
  });
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.85, 11, 16), new THREE.MeshStandardMaterial({ map: texOf(P.done()), roughness: 0.9 }));
  tower.position.y = 5.5;
  tower.castShadow = true;
  g.add(tower);
  const gal = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.75, 0.2, 16), new THREE.MeshStandardMaterial({ color: "#202026" }));
  gal.position.y = 11.1;
  g.add(gal);
  const roomM = new THREE.MeshStandardMaterial({ color: "#1a1a20", emissive: "#fff0c0", emissiveIntensity: 0 });
  const room = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.05, 1.5, 12), roomM);
  room.position.y = 12;
  g.add(room);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(1.35, 1.3, 12), new THREE.MeshStandardMaterial({ color: "#2a1414" }));
  cap.position.y = 13.4;
  g.add(cap);
  g.position.set(x, y, z);
  const top = new THREE.Vector3(x, y + 12, z);
  const G = glow("#fff2c4", o.glowSize ?? 16, 1.6);
  G.position.copy(top);
  const light = new THREE.PointLight("#ffe6b0", 0, 60, 1.6);
  light.position.copy(top);
  const beams = [0, 1].map(() => beamCard(170, 1.2, 26, "#fff0c8", { k: 0.5, fall: 1.1 }));
  const grp = new THREE.Group();
  grp.add(g, G, light, ...beams);
  const dir = new THREE.Vector3();
  const to = new THREE.Vector3();
  const gs = o.glowSize ?? 16;
  return {
    g: grp, top, glow: G, light, beams,
    update(t, cam, lh, beam = lh, speed = 0.55, phase = 0) {
      G.material.opacity = Math.min(1, lh);
      G.scale.setScalar(gs * (0.6 + 0.4 * lh));
      light.intensity = lh * 900;
      roomM.emissiveIntensity = lh * 6;
      let face = 0;
      beams.forEach((bm, i) => {
        const ang = t * speed + phase + i * Math.PI;
        dir.set(Math.cos(ang), -0.035, Math.sin(ang));
        const side = bm.userData.aim(top, dir, cam);
        bm.visible = beam > 0.02;
        const u = (bm.material as THREE.ShaderMaterial).uniforms;
        u.k.value = 0.55 * beam * Math.pow(side, 1.5);
        u.t.value = t;
        const toward = dir.dot(to.copy(cam.position).sub(top).normalize());
        face = Math.max(face, Math.pow(Math.max(0, toward), 30));
      });
      G.scale.multiplyScalar(1 + face * 1.4 * beam);
    },
  };
}

/** 远船剪影立牌（带船灯光晕，depthTest 关掉防止被雾和远景遮住）。spots = [[x, z, 缩放], …] */
export function farShips(spots: [number, number, number][], seaY: number) {
  const P = new PX(28, 30);
  const Hh = ramp(["#0a0a10", "#15151e", "#22222e"]);
  const S = ramp(["#3a4052", "#566076", "#747e94"]);
  P.poly([[2, 22], [26, 22], [22, 28], [6, 28]], (x, y) => Hh(0.5, x, y));
  P.rect(13, 2, 1, 20, [20, 18, 22]);
  P.poly([[14, 3], [24, 7], [24, 19], [14, 20]], (x, y) => S(0.5 + (x - 14) * 0.03, x, y));
  P.poly([[12, 5], [5, 10], [5, 19], [12, 20]], (x, y) => S(0.35, x, y));
  const tex = texOf(P.done());
  return spots.map(([x, z, s]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7 * s, 7.5 * s).translate(0, 3.2 * s, 0), new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.5, color: "#9aa3be" }));
    m.position.set(x, seaY, z);
    const g = glow("#ffc070", 3.2 * s, 1.6);
    g.material.depthTest = false;
    g.renderOrder = 5;
    g.position.set(x - 2 * s, seaY + 2.5 * s, z + 0.1);
    g.material.opacity = 0;
    return { m, g, x, z, s };
  });
}

/** 岸边像素浪沫带（从 (x0,z0) 到 (x1,z1)）；返回网格，每帧 foamUpdate(t) 让它轻轻抖 */
export function foamStrip(x0: number, z0: number, x1: number, z1: number, y: number, w = 0.7) {
  const C = new PX(64, 8);
  C.fill((x, yy) => {
    const v = fbm(x * 0.2, yy * 0.6, 31) - yy * 0.06;
    return v > 0.5 ? (v > 0.6 ? [205, 220, 235] : [120, 150, 180]) : null;
  });
  const L = Math.hypot(x1 - x0, z1 - z0);
  const t2 = texOf(C.done(), { repeat: [L / 2.6, 1] });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(L, w), new THREE.MeshBasicMaterial({ map: t2, transparent: true, alphaTest: 0.5, color: "#8fa6c4" }));
  m.rotation.x = -Math.PI / 2;
  m.rotation.z = -Math.atan2(z1 - z0, x1 - x0);
  m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
  m.userData.update = (t: number, i = 0) => t2.offset.set(Math.sin(t * 0.6 + i) * 0.08, (Math.floor(t * 4) % 2) * 0.12);
  return m;
}
