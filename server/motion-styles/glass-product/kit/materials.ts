// 材质：透明玻璃、磨砂玻璃、金属、导光（带彗星形光脉冲）。数值照原引擎。
// 规则：透明玻璃里面的东西必须不透明（只有不透明物体进透射缓冲）；磨砂玻璃在黑底上会变成灰塑料，里面或后面要有亮的东西。
import * as THREE from "three";
import { GP } from "./theme";

type PhysParams = THREE.MeshPhysicalMaterialParameters;

/** 透明玻璃：transmission 1、roughness 0.015、IOR 1.52、色散 5、近中性衰减。thickness 决定透镜感（越厚越放大） */
export const glass = (o: PhysParams = {}) =>
  new THREE.MeshPhysicalMaterial({
    color: "#ffffff", metalness: 0, roughness: 0.015, transmission: 1, thickness: 3, ior: 1.52,
    dispersion: 5, attenuationColor: new THREE.Color(GP.glassAtten), attenuationDistance: 160,
    specularIntensity: 1, envMapIntensity: 1.25, side: THREE.DoubleSide, ...o,
  });

/** 磨砂玻璃：transmission 0.82～0.9、roughness 0.4、乳白微冷、厚 7～14 */
export const frosted = (o: PhysParams = {}) =>
  glass({ color: GP.frostTint, transmission: 0.82, roughness: 0.4, thickness: 7, dispersion: 1.5, envMapIntensity: 1.1, ...o });

/** 金属：roughness ≥ 0.14（更低的镜面铬会变成一个白盘） */
export const metal = (color: string, roughness: number, o: PhysParams = {}) =>
  new THREE.MeshPhysicalMaterial({ color, metalness: 1, roughness, envMapIntensity: 1.2, ...o });

/** 硅胶 / 软质：乳白半透感（sheen） */
export const silicone = (o: PhysParams = {}) =>
  new THREE.MeshPhysicalMaterial({ color: "#c9d0d6", roughness: 0.62, sheen: 1, sheenRoughness: 0.45, sheenColor: new THREE.Color("#ffffff"), envMapIntensity: 1.8, ...o });

// —— 程序贴图（带种子的伪随机，渲染结果固定）——
const lcg = (seed: number) => {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d") as CanvasRenderingContext2D, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
let _brushed: THREE.Texture | null = null;
let _pcb: THREE.Texture | null = null;
let _white: THREE.Texture | null = null;
/** 同心拉丝（粗糙度贴图）：振膜、电池盖、表盘 */
export const brushedTex = () =>
  (_brushed ??= canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = "#808080";
    g.fillRect(0, 0, w, h);
    const R = lcg(3);
    for (let i = 0; i < 900; i++) {
      const r = R() * w * 0.7;
      g.strokeStyle = `rgba(${R() < 0.5 ? 255 : 0},${R() < 0.5 ? 255 : 0},${R() < 0.5 ? 255 : 0},${0.05 + R() * 0.08})`;
      g.lineWidth = 0.6 + R();
      g.beginPath();
      g.arc(w / 2, h / 2, r, 0, 7);
      g.stroke();
    }
  }, false));
/** 电路板：石墨底 + 金色走线 + 焊盘（圆板） */
export const pcbTex = () =>
  (_pcb ??= canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = GP.graphite;
    g.fillRect(0, 0, w, h);
    const R = lcg(11);
    g.strokeStyle = GP.gold;
    g.lineCap = "round";
    for (let i = 0; i < 70; i++) {
      let x = w / 2 + (R() - 0.5) * w * 0.8;
      let y = h / 2 + (R() - 0.5) * h * 0.8;
      g.lineWidth = 3 + R() * 5;
      g.beginPath();
      g.moveTo(x, y);
      for (let k = 0; k < 4; k++) {
        const d = 40 + R() * 160, a = (Math.floor(R() * 8) * Math.PI) / 4;
        x += Math.cos(a) * d;
        y += Math.sin(a) * d;
        g.lineTo(x, y);
      }
      g.stroke();
      g.fillStyle = "#d8b46a";
      g.beginPath();
      g.arc(x, y, 7 + R() * 5, 0, 7);
      g.fill();
    }
    g.strokeStyle = "rgba(201,162,90,.8)";
    g.lineWidth = 6;
    g.beginPath();
    g.arc(w / 2, h / 2, w * 0.46, 0, 7);
    g.stroke();
  }));
const whiteTex = () => (_white ??= canvasTex(2, 2, (g) => { g.fillStyle = "#fff"; g.fillRect(0, 0, 2, 2); }));

/** 电路板材质 */
export const pcbMat = () =>
  new THREE.MeshPhysicalMaterial({ color: "#ffffff", map: pcbTex(), roughness: 0.45, metalness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.3 });

// —— 导光：暗的抛光亚克力（#15181b、清漆 1），沿 uv.x 跑彗星形光脉冲 ——
/** 一个光脉冲：p 位置 0～1；w 宽度（符号 = 运动方向）；a 强度；h 色相混合 0（A 色）～1（B 色） */
export type Pulse = { p: number; w: number; a: number; h: number };
export type GuideMaterial = THREE.MeshPhysicalMaterial & { userData: { U: GuideUniforms } };
type GuideUniforms = {
  uP: { value: THREE.Vector4[] };
  uBase: { value: number };
  uA: { value: THREE.Color };
  uB: { value: THREE.Color };
  uWrap: { value: number };
};
/** 导光材质。wrap = true：环形（首尾相接，导光圈、边缘光带）；false：直线 / 螺旋（从 0 流到 1） */
export const guideMat = (wrap: boolean, accent: readonly [string, string] = [GP.accentA, GP.accentB]): GuideMaterial => {
  const m = new THREE.MeshPhysicalMaterial({
    color: GP.guide, roughness: 0.08, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.05,
    emissive: new THREE.Color("#ffffff"), emissiveMap: whiteTex(), envMapIntensity: 1.4,
  }) as GuideMaterial;
  const U: GuideUniforms = {
    uP: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0.1, 0, 0)) },
    uBase: { value: 0.02 },
    uA: { value: new THREE.Color(accent[0]) },
    uB: { value: new THREE.Color(accent[1]) },
    uWrap: { value: wrap ? 1 : 0 },
  };
  m.userData.U = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", `#include <common>
      uniform vec4 uP[8]; uniform float uBase, uWrap; uniform vec3 uA, uB;`)
      .replace("#include <emissivemap_fragment>", `{
        float x = vEmissiveMapUv.x; vec3 acc = uA * uBase;
        for (int i = 0; i < 8; i++) { vec4 P = uP[i]; if (P.z <= 0.) continue;
          float d = x - P.x; if (uWrap > .5) d = fract(d + .5) - .5;
          float w = abs(P.y), s = sign(P.y + 1e-6), a = d * s;
          float head = exp(-a * a / (w * w * .25)), tail = a < 0. ? exp(a / (w * 4.)) * .55 : 0.;
          float k = max(head, tail);
          acc += (mix(uA, uB, P.w + (1. - head) * .25) * k + vec3(head * head * head * .35)) * P.z; }
        totalEmissiveRadiance = acc; }`);
  };
  m.customProgramCacheKey = () => "gp-guide" + (wrap ? 1 : 0);
  return m;
};
/** 写入这一帧的脉冲（最多 8 个）和底亮（待机 ≈ 0） */
export const setPulses = (mat: GuideMaterial, list: Pulse[], base = 0.02) => {
  const U = mat.userData.U;
  U.uBase.value = base;
  for (let i = 0; i < 8; i++) {
    const p = list[i];
    U.uP.value[i].set(p ? p.p : 0, p ? p.w : 0.1, p ? p.a : 0, p ? p.h : 0);
  }
};
/** 换强调色族 */
export const setGuideAccent = (mat: GuideMaterial, a: string, b: string) => {
  mat.userData.U.uA.value.set(a);
  mat.userData.U.uB.value.set(b);
};

/** 磨砂变透明：k = 0 磨砂（rough .4、乳白、透射 .85）→ 1 完全透明（rough .015、白、透射 1）。每帧按进度调用 */
export const frostToClear = (mat: THREE.MeshPhysicalMaterial, k: number) => {
  const x = Math.min(1, Math.max(0, k));
  mat.roughness = 0.4 + (0.015 - 0.4) * x;
  mat.transmission = 0.85 + 0.15 * x;
  mat.color.set(GP.frostTint).lerp(new THREE.Color("#ffffff"), x);
};
