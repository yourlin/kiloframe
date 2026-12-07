// 城市：街区网格 + 建筑实例化 + 发丝版建筑立面 shader（地面/立面都在 GPU 里用 onBeforeCompile 注入，零贴图文件）。
// 一次 generateCity() 生成的数据是确定性的（mulberry32 播种，不用 Math.random），组件只负责摆实例和把 uTime 写进 uniform。
import React, { useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { mulberry32, range, type Rng } from "../motion";
import { PAL } from "../theme";

// ---------------- 城市生成（纯函数，确定性） ----------------
export type Building = { x: number; z: number; w: number; d: number; h: number; lit: number; warm: number; pal: number; kind: number; landmark: boolean };
export type Lamp = { x: number; z: number; rot: number };
export type CityConfig = {
  /** 种子，默认 20260601（同一个种子永远同一座城市） */
  seed?: number;
  /** 半边格数（grid×2 格 × grid×2 格），默认 6 → 12×12 个街区 */
  grid?: number;
  /** 街区格距（世界单位，约等于米），默认 60 */
  pitch?: number;
  /** 道路半宽，默认 10 */
  roadHalfWidth?: number;
  /** 人行道宽，默认 3 */
  sidewalk?: number;
  /** 建筑密度 0~1，默认 1 */
  density?: number;
  /** 空地（公园）概率，默认 0.09 */
  parkChance?: number;
  /** 路线经过的街区网格节点 [i, j][]（和 buildRoute 用同一批）：这些街区的建筑会压低，保证路线视觉通透 */
  routeNodes?: [number, number][];
  /** 地标塔 [i, j, 高度][]，不传用内置 6 座 */
  landmarks?: [number, number, number][];
};
export type CityData = { buildings: Building[]; lamps: Lamp[]; parks: [number, number][]; pitch: number; roadHalfWidth: number; sidewalk: number; grid: number; extent: number };

const DEFAULT_LANDMARKS: [number, number, number][] = [
  [-2.5, -2.5, 140], [2.5, -3.5, 118], [0.5, 3.5, 128], [-4.5, 1.5, 96], [4.5, 3.5, 104], [-0.5, -5.5, 88],
];

/** 生成一座确定性的夜城：街区网格、建筑（含地标塔）、公园、路灯。routeNodes 传了的话，路线经过的街区会被压低。 */
export function generateCity(cfg: CityConfig = {}): CityData {
  const seed = cfg.seed ?? 20260601;
  const grid = cfg.grid ?? 6;
  const pitch = cfg.pitch ?? 60;
  const roadHalfWidth = cfg.roadHalfWidth ?? 10;
  const sidewalk = cfg.sidewalk ?? 3;
  const density = cfg.density ?? 1;
  const parkChance = cfg.parkChance ?? 0.09;
  const rng: Rng = mulberry32(seed);
  const buildings: Building[] = [];
  const parks: [number, number][] = [];

  const routeBlocks = new Set<string>();
  const nodes = cfg.routeNodes ?? [];
  for (let i = 0; i < nodes.length; i++) {
    const [ax, az] = nodes[i];
    const steps = i < nodes.length - 1 ? 20 : 0;
    const [bx, bz] = nodes[Math.min(i + 1, nodes.length - 1)];
    for (let s = 0; s <= steps; s++) {
      const x = ax + (bx - ax) * (s / Math.max(1, steps)), z = az + (bz - az) * (s / Math.max(1, steps));
      for (const dx of [-0.4, 0.4]) for (const dz of [-0.4, 0.4]) routeBlocks.add(`${Math.round(x + dx)},${Math.round(z + dz)}`);
    }
  }

  for (let bx = -grid; bx < grid; bx++) {
    for (let bz = -grid; bz < grid; bz++) {
      const cx = (bx + 0.5) * pitch, cz = (bz + 0.5) * pitch;
      const r0 = rng();
      if (r0 < parkChance) { parks.push([bx, bz]); continue; }
      const nearRoute = routeBlocks.has(`${bx},${bz}`);
      // 路线经过的街区再多退 8 个单位（不只是压低高度）：追车相机贴着路面走，需要够宽的走廊才不会贴到转角的楼
      const setback = nearRoute ? Math.min(pitch * 0.22, 8) : 0;
      const inner = Math.max(pitch * 0.2, pitch - 2 * (roadHalfWidth + sidewalk + setback));
      const distC = Math.hypot(bx + 0.5, bz + 0.5);
      const densityBoost = Math.max(0, 1 - distC / (grid + 1)) * density;
      const lots = r0 < 0.45 ? 2 : 3;
      const lotSize = inner / lots;
      for (let i = 0; i < lots; i++) {
        for (let j = 0; j < lots; j++) {
          if (rng() < 0.12) continue;
          const w = lotSize * range(rng, 0.62, 0.9);
          const d = lotSize * range(rng, 0.62, 0.9);
          const x = cx - inner / 2 + (i + 0.5) * lotSize + range(rng, -1, 1);
          const z = cz - inner / 2 + (j + 0.5) * lotSize + range(rng, -1, 1);
          let h = 9 + Math.pow(rng(), 2.2) * (26 + 44 * densityBoost);
          if (nearRoute) h = Math.min(h * 0.6, 24 + 8 * rng());
          const kr = rng();
          const kind = h > 34 && kr < 0.2 ? 1 : kr < 0.26 ? 2 : kr < 0.3 ? 3 : kr < 0.33 ? 4 : 0;
          buildings.push({ x, z, w, d, h, lit: range(rng, 0.25, 0.75), warm: range(rng, 0.3, 0.8), pal: Math.floor(rng() * 8), kind, landmark: false });
        }
      }
    }
  }
  for (const [bx, bz, h] of cfg.landmarks ?? DEFAULT_LANDMARKS) {
    const glass = h > 110;
    buildings.push({ x: bx * pitch, z: bz * pitch, w: 20, d: 20, h, lit: 0.6, warm: 0.6, pal: 7, kind: glass ? 1 : 2, landmark: true });
    buildings.push({ x: bx * pitch, z: bz * pitch, w: 13, d: 13, h: h * 1.18, lit: 0.55, warm: 0.6, pal: 0, kind: glass ? 1 : 3, landmark: true });
  }

  const lamps: Lamp[] = [];
  const spacing = pitch / 2;
  for (let k = -grid; k <= grid; k++) {
    for (let s = -grid * pitch + spacing * 0.5; s < grid * pitch - spacing * 0.3; s += spacing) {
      const near = Math.abs((((s + pitch / 2) % pitch) + pitch) % pitch - pitch / 2) < roadHalfWidth + 2;
      if (near) continue;
      const off = roadHalfWidth + 0.9;
      lamps.push({ x: k * pitch - off, z: s, rot: 0 }, { x: k * pitch + off, z: s, rot: Math.PI });
      lamps.push({ x: s, z: k * pitch - off, rot: Math.PI / 2 }, { x: s, z: k * pitch + off, rot: -Math.PI / 2 });
    }
  }
  return { buildings, lamps, parks, pitch, roadHalfWidth, sidewalk, grid, extent: grid * pitch };
}

// ---------------- 立面 shader（注入 MeshStandardMaterial，按实例属性决定窗、色、LED 边） ----------------
const GLSL_NOISE = /* glsl */ `
float cityHash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float cityStep(float edge, float x){ float px = fwidth(x); return smoothstep(edge - px, edge + px, x); }
`;
const styleAttribute = (list: Building[]) => {
  const arr = new Float32Array(list.length * 4);
  list.forEach((b, i) => { arr[i * 4] = b.pal; arr[i * 4 + 1] = b.lit; arr[i * 4 + 2] = b.warm; arr[i * 4 + 3] = b.kind; });
  return new THREE.InstancedBufferAttribute(arr, 4);
};
/**
 * 建筑立面材质：按实例属性 aStyle(paletteIndex, litDensity, warmth, kind) 算窗格、发光窗、LED 边、屋顶描边。
 * kind：0 普通、1 玻璃塔、2/3/4 三色 LED 边。uTime 驱动窗户闪烁和 LED 流动。
 */
export function makeFacadeMaterial() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, metalness: 0.12, envMapIntensity: 0.6 });
  const uniforms = { uTime: { value: 0 } };
  mat.customProgramCacheKey = () => "city-facade-v1";
  const pal = PAL.facade.map((hex) => { const n = parseInt(hex.slice(1), 16); return `vec3(${((n >> 16) & 255) / 255},${((n >> 8) & 255) / 255},${(n & 255) / 255})`; }).join(",");
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec4 aStyle; varying vec4 vStyle; varying vec3 vBLocal; varying vec3 vBScale; varying vec3 vBNormal;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 bsc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
#else
  vec3 bsc = vec3(1.0);
#endif
  vBLocal = position * bsc; vBScale = bsc; vBNormal = normal; vStyle = aStyle;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        // nosemgrep: html-in-template-string -- GLSL shader source, not HTML
        `#include <common>
uniform float uTime; varying vec4 vStyle; varying vec3 vBLocal; varying vec3 vBScale; varying vec3 vBNormal; ${GLSL_NOISE}
const vec3 CITY_PALETTE[8] = vec3[8](${pal});
vec3 bAlb; float bRough; float bMetal; vec3 bEmis;
void computeCityFacade(){
  vec3 n = vBNormal; vec3 lp = vBLocal; float hgt = vBScale.y;
  int pidx = int(vStyle.x + 0.5); float dens = vStyle.y; float warmth = vStyle.z; int kind = int(vStyle.w + 0.5);
  float yy = lp.y + hgt*0.5;
  vec3 base = CITY_PALETTE[pidx];
  bool glass = kind == 1;
  bAlb = glass ? vec3(0.03,0.07,0.11) : base;
  bRough = glass ? 0.16 : 0.72; bMetal = glass ? 0.8 : 0.08;
  bEmis = vec3(0.0);
  if (abs(n.y) < 0.5) {
    bool fx = abs(n.x) > 0.5;
    float hc = (fx ? lp.z : lp.x);
    float wdim = fx ? vBScale.z : vBScale.x;
    hc += wdim*0.5;
    float FH = glass ? 3.6 : 3.1; float WW = glass ? 2.0 : 2.3;
    vec2 cell = vec2(floor(hc/WW), floor(yy/FH));
    vec2 fr = vec2(fract(hc/WW), fract(yy/FH));
    float faceSeed = n.x*3.0 + n.z*7.0 + 11.0;
    float floorLine = 1.0 - cityStep(0.06, fr.y);
    float mullion = 1.0 - cityStep(0.05, fr.x);
    if (glass) {
      bAlb *= 1.0 - 0.6*max(floorLine, mullion);
      bRough = mix(bRough, 0.5, max(floorLine, mullion));
      float h = cityHash(cell + vec2(dens*117.0 + faceSeed, warmth*311.0));
      float lit = step(1.0 - dens*0.5, h);
      float inner = cityStep(0.12, fr.x) * (1.0-cityStep(0.88, fr.x)) * cityStep(0.15, fr.y) * (1.0-cityStep(0.85, fr.y));
      vec3 wc = mix(vec3(1.0,0.8,0.55), vec3(0.55,0.85,1.0), step(warmth, cityHash(cell*1.7+3.0)));
      bEmis += wc * 0.35 * inner * lit;
    } else {
      bAlb *= 1.0 - 0.35*floorLine - 0.25*mullion;
      float band = step(fract(cell.y*0.25), 0.01) * (1.0 - cityStep(0.18, fr.y));
      bAlb = mix(bAlb, bAlb*1.6 + 0.04, band*0.7);
      float wx = cityStep(0.24, fr.x) * (1.0 - cityStep(0.76, fr.x));
      float wy = cityStep(0.3, fr.y) * (1.0 - cityStep(0.72, fr.y));
      float edgeOk = step(WW*0.6, hc) * step(hc, wdim - WW*0.6) * step(FH*0.9, yy) * step(yy, hgt - FH*0.5);
      float h = cityHash(cell + vec2(dens*117.0 + faceSeed, warmth*311.0));
      float lit = step(1.0 - dens*0.95, h);
      float tw = cityHash(cell*2.3 + vec2(warmth*53.0, 7.0));
      lit *= step(0.04, fract(tw + uTime*0.03*(0.5+tw)));
      float hue = cityHash(cell*1.7+3.0);
      vec3 warm = vec3(1.0,0.79,0.54); vec3 cool = vec3(0.56,0.82,1.0); vec3 neutral = vec3(0.95,0.9,0.8);
      vec3 wc = hue < warmth ? warm : (hue < warmth + 0.25 ? neutral : cool);
      float win = wx*wy*edgeOk;
      bEmis += wc * (0.8 + 1.5*pow(cityHash(cell+9.0), 2.0)) * win * lit;
      bEmis += vec3(0.08,0.12,0.2) * win * (1.0-lit) * 0.3;
      bAlb = mix(bAlb, vec3(0.02,0.03,0.05), win*0.8);
      bRough = mix(bRough, 0.3, win);
    }
    if (kind >= 2) {
      float ex = min(hc, wdim - hc);
      float strip = 1.0 - cityStep(0.28, ex);
      vec3 sc = kind == 2 ? vec3(0.1,0.9,0.9) : (kind == 3 ? vec3(1.0,0.2,0.8) : vec3(1.0,0.6,0.15));
      float flow = 0.65 + 0.35*sin(yy*0.6 - uTime*4.0 + float(pidx));
      bEmis += sc * strip * 1.6 * flow * step(1.5, yy);
    }
  } else if (n.y > 0.5) {
    float ex = min(min(lp.x + vBScale.x*0.5, vBScale.x*0.5 - lp.x), min(lp.z + vBScale.z*0.5, vBScale.z*0.5 - lp.z));
    float rim = 1.0 - cityStep(0.35, ex);
    vec3 rc = kind == 2 ? vec3(0.1,0.9,0.9) : (kind == 3 ? vec3(1.0,0.2,0.8) : (hgt > 70.0 ? vec3(0.2,0.6,1.0) : vec3(0.6,0.4,0.25)));
    bEmis += rc * rim * (hgt > 40.0 ? 1.2 : 0.3);
    bAlb *= 0.6;
  }
}`,
      )
      .replace("#include <map_fragment>", "computeCityFacade();\ndiffuseColor.rgb = bAlb;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = bRough;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = bMetal;")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += bEmis;");
  };
  return { material: mat, uniforms };
}

/** 建筑实例化网格：所有 buildings 一个 InstancedMesh + 立面 shader，castShadow/receiveShadow 默认开（阴影贵就传 false） */
export const CityBuildings: React.FC<{ city: CityData; shadows?: boolean }> = ({ city, shadows = true }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { material, uniforms } = useMemo(makeFacadeMaterial, []);
  useLayoutEffect(() => { uniforms.uTime.value = frame / fps; }, [frame, fps, uniforms]);
  const mesh = useMemo(() => {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0); // 底面贴地
    geo.setAttribute("aStyle", styleAttribute(city.buildings));
    const m = new THREE.InstancedMesh(geo, material, city.buildings.length);
    const o = new THREE.Object3D();
    city.buildings.forEach((b, i) => { o.position.set(b.x, 0, b.z); o.scale.set(b.w, b.h, b.d); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.instanceMatrix.needsUpdate = true;
    m.frustumCulled = false;
    return m;
  }, [city, material]);
  return <primitive object={mesh} castShadow={shadows} receiveShadow={shadows} />;
};

// ---------------- 地面（道路 + 人行道 + 斑马线，procedural，零贴图） ----------------
export function makeGroundMaterial(city: CityData) {
  // Lambert（没有高光和环境反射）：地面是整屏像素，standard 材质在亮的 RoomEnvironment 环境贴图下会被
  // 镜面高光 + 环境漫反射糊成一片死白（在软件渲染下复现过这个问题），shader 已经自己决定了每个像素的颜色，
  // 不需要也不应该再叠加环境光照的高光响应。
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const uniforms = { uTime: { value: 0 } };
  mat.customProgramCacheKey = () => "city-ground-v1";
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vWPos;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        // nosemgrep: html-in-template-string -- GLSL shader source, not HTML
        `#include <common>
uniform float uTime; varying vec3 vWPos; vec3 gAlb; vec3 gEmis; ${GLSL_NOISE}
void computeGround(vec3 wp){
  float Pp = ${city.pitch.toFixed(1)}; float RWw = ${city.roadHalfWidth.toFixed(1)}; float SWw = ${city.sidewalk.toFixed(1)};
  vec2 g = mod(wp.xz + Pp*0.5, Pp) - Pp*0.5;
  vec2 ag = abs(g);
  float lim = ${(city.grid * city.pitch + city.roadHalfWidth).toFixed(1)};
  bool inCity = abs(wp.x) < lim && abs(wp.z) < lim;
  float n = cityHash(floor(wp.xz*0.45));
  vec3 col = mix(vec3(0.05,0.075,0.07), vec3(0.07,0.1,0.085), n);
  vec3 em = vec3(0.0);
  bool roadX = inCity && ag.x < RWw; bool roadZ = inCity && ag.y < RWw;
  bool inter = roadX && roadZ;
  bool side = inCity && (ag.x < RWw+SWw || ag.y < RWw+SWw);
  if (side) { col = vec3(0.16,0.17,0.2)*(0.85+0.3*n);
    float kx = abs(ag.x-RWw); float kz = abs(ag.y-RWw);
    float kerb = 1.0 - cityStep(0.14, min(kx,kz));
    col = mix(col, vec3(0.32,0.33,0.36), kerb*0.8);
  }
  if (roadX || roadZ) {
    col = vec3(0.03,0.036,0.048)*(0.8+0.4*n);
    float mark = 0.0; vec3 mcol = vec3(0.9,0.92,0.95);
    float lat = roadX ? ag.x : ag.y;
    float alo = roadX ? ag.y : ag.x;
    if (!inter) {
      float cl = 1.0 - cityStep(0.1, abs(lat-RWw*0.32));
      mark += cl; mcol = mix(mcol, vec3(1.0,0.78,0.35), cl);
      if (alo > RWw+0.8 && alo < RWw+3.4) {
        float zebra = cityStep(0.58, fract((roadX ? wp.x : wp.z)*0.5)) * step(lat, RWw-1.0);
        mark = zebra * 0.42; mcol = vec3(0.8,0.84,0.9);
      }
      if (alo > RWw+3.9 && alo < RWw+4.4 && lat < RWw-1.0) { mark = 1.0; mcol = vec3(0.9,0.92,0.95); }
    }
    mark = clamp(mark, 0.0, 1.0) * 0.9;
    col = mix(col, mcol, mark);
    em += mcol * mark * 0.35;
  }
  gAlb = col; gEmis = em;
}`,
      )
      .replace("#include <map_fragment>", "computeGround(vWPos);\ndiffuseColor.rgb = gAlb;")
      .replace("#include <emissivemap_fragment>", "totalEmissiveRadiance += gEmis;");
  };
  return { material: mat, uniforms };
}

export const CityGround: React.FC<{ city: CityData; size?: number }> = ({ city, size }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { material, uniforms } = useMemo(() => makeGroundMaterial(city), [city]);
  useLayoutEffect(() => { uniforms.uTime.value = frame / fps; }, [frame, fps, uniforms]);
  const s = size ?? city.extent * 2.4;
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow material={material}>
      <planeGeometry args={[s, s, 1, 1]} />
    </mesh>
  );
};

// ---------------- 路灯（暖光，签名的"warm city lights"） ----------------
let glowTex: THREE.CanvasTexture | null = null;
function getGlowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.4, "rgba(255,255,255,0.5)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.NoColorSpace;
  return glowTex;
}
/** 路灯：杆 + 暖色灯泡 + 地面光晕。一城一个实例组，lamps ≤ 400 时成本很低 */
export const CityLamps: React.FC<{ city: CityData }> = ({ city }) => {
  const meshes = useMemo(() => {
    const lamps = city.lamps;
    const o = new THREE.Object3D();
    const poleGeo = new THREE.CylinderGeometry(0.1, 0.16, 7, 6);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x24282f, roughness: 0.6, metalness: 0.4 });
    const bulbGeo = new THREE.SphereGeometry(0.26, 8, 6);
    const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(PAL.windowWarm).multiplyScalar(1.6), toneMapped: false });
    const poolGeo = new THREE.PlaneGeometry(10, 10);
    const poolMat = new THREE.MeshBasicMaterial({ map: getGlowTexture(), transparent: true, opacity: 0.3, color: new THREE.Color(PAL.windowWarm), blending: THREE.AdditiveBlending, depthWrite: false });
    const pole = new THREE.InstancedMesh(poleGeo, poleMat, lamps.length);
    const bulb = new THREE.InstancedMesh(bulbGeo, bulbMat, lamps.length);
    const pool = new THREE.InstancedMesh(poolGeo, poolMat, lamps.length);
    lamps.forEach((l, i) => {
      const dir = new THREE.Vector3(Math.cos(l.rot), 0, -Math.sin(l.rot));
      o.position.set(l.x, 3.5, l.z); o.rotation.set(0, 0, 0); o.updateMatrix(); pole.setMatrixAt(i, o.matrix);
      const bx = l.x + dir.x * 1.5, bz = l.z + dir.z * 1.5;
      o.position.set(bx, 6.9, bz); o.updateMatrix(); bulb.setMatrixAt(i, o.matrix);
      o.position.set(bx + dir.x * 0.8, 0.05, bz + dir.z * 0.8); o.rotation.set(-Math.PI / 2, 0, 0); o.updateMatrix(); pool.setMatrixAt(i, o.matrix);
    });
    for (const m of [pole, bulb, pool]) { m.instanceMatrix.needsUpdate = true; m.frustumCulled = false; }
    return [pole, bulb, pool];
  }, [city]);
  return <group>{meshes.map((m, i) => <primitive object={m} key={i} />)}</group>;
};
