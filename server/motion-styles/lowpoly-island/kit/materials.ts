// 材质：全部 MeshStandardMaterial({ flatShading, roughness ≈ .88 })，不用贴图。
// 每个材质都注入“远处融进天空”：按正交深度把远处像素混成屏幕纵向渐变天空（夜里雾浓处有星星）。
// 这组共享 uniform 每帧由 IslandStage 写入，所有材质一起变。
import * as THREE from "three";

export const ISLAND_U = {
  uZen: { value: new THREE.Color("#88c8e8") },
  uHor: { value: new THREE.Color("#eaf5f2") },
  uHz0: { value: 1 },
  uHz1: { value: 10 },
  uCamDist: { value: 300 },
  uRes: { value: new THREE.Vector2(1920, 1080) },
  uStars: { value: 0 },
  uStarOff: { value: 0 },
  uTime: { value: 0 },
};

/** 天空颜色（GLSL）：屏幕纵向渐变 + 哈希网格星星（只在雾浓处、画面上部） */
export const SKY_GLSL = /* glsl */ `
uniform vec3 uZen, uHor; uniform float uHz0, uHz1, uCamDist, uStars, uStarOff, uTime; uniform vec2 uRes;
float lpH21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 lpSky(vec2 fc, float hz){
  vec2 uv = fc / uRes;
  vec3 sky = mix(uHor, uZen, smoothstep(.55, 1.3, uv.y));
  if (uStars > 0.) {
    vec2 sp = vec2(uv.x * uRes.x / uRes.y + uStarOff, uv.y) * 150.;
    vec2 cell = floor(sp), f = fract(sp) - .5;
    float r = lpH21(cell);
    if (r > .935) {
      vec2 o = vec2(lpH21(cell + 7.1), lpH21(cell + 3.3)) - .5;
      float dd = length(f - o * .6);
      float tw = .55 + .45 * sin(uTime * (1.5 + r * 3.) + r * 40.);
      float br = smoothstep(.16, 0., dd) * tw * (r > .99 ? 1.6 : .8);
      sky += vec3(.95, .92, .85) * br * uStars * smoothstep(.35, .95, hz) * smoothstep(.4, .75, uv.y);
    }
  }
  return sky;
}
float lpHaze(float viewZ){ return smoothstep(uHz0, uHz1, viewZ - uCamDist); }
`;

/** 给任意内置材质注入雾化（onBeforeCompile 里调用）。extra 可以再改 shader */
export const injectHaze = (sh: THREE.WebGLProgramParametersWithUniforms) => {
  Object.assign(sh.uniforms, ISLAND_U);
  sh.vertexShader = sh.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float vLpZ;")
    .replace("#include <project_vertex>", "#include <project_vertex>\nvLpZ = -mvPosition.z;");
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", "#include <common>\nvarying float vLpZ;\n" + SKY_GLSL)
    .replace(
      "#include <tonemapping_fragment>",
      "{ float lpHz = lpHaze(vLpZ); gl_FragColor.rgb = mix(gl_FragColor.rgb, lpSky(gl_FragCoord.xy, lpHz), lpHz); }\n#include <tonemapping_fragment>",
    );
};

export type FlatOpts = {
  roughness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  side?: THREE.Side;
  transparent?: boolean;
  opacity?: number;
};

const CACHE = new Map<string, THREE.MeshStandardMaterial>();

/** 新建一个平面着色材质（带雾化）。要单独控制亮度的发光件（窗户、灯）每个物体用自己的一份 */
export const newFlat = (hex: string, o: FlatOpts = {}) => {
  const m = new THREE.MeshStandardMaterial({
    color: hex,
    flatShading: true,
    roughness: o.roughness ?? 0.88,
    metalness: 0,
    emissive: o.emissive ?? "#000000",
    emissiveIntensity: o.emissiveIntensity ?? 0,
    side: o.side ?? THREE.FrontSide,
    transparent: o.transparent ?? false,
    opacity: o.opacity ?? 1,
    depthWrite: !(o.transparent ?? false),
  });
  m.onBeforeCompile = injectHaze;
  m.customProgramCacheKey = () => "lp-haze";
  return m;
};

/** 共享的平面着色材质（同色同参数只建一份）。不要改它的属性；要动亮度用 newFlat */
export const flat = (hex: string, o: FlatOpts = {}) => {
  const k = hex + JSON.stringify(o);
  let m = CACHE.get(k);
  if (!m) {
    m = newFlat(hex, o);
    CACHE.set(k, m);
  }
  return m;
};

/** 颜色明度抖动 a（比如 ±0.04），让地面不像表格 */
export const jit = (hex: string, a: number) => {
  const c = new THREE.Color(hex);
  const h = { h: 0, s: 0, l: 0 };
  c.getHSL(h);
  c.setHSL(h.h, h.s, Math.min(1, Math.max(0, h.l * (1 + a))));
  return "#" + c.getHexString();
};

/** 发光精灵用的径向渐变贴图（代码生成，不用加载） */
let GLOW_TEX: THREE.DataTexture | null = null;
export const glowTexture = () => {
  if (GLOW_TEX) return GLOW_TEX;
  const N = 64;
  const d = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const r = Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2);
      // 中心 1 → 0.25 处 0.55 → 边缘 0（旧版光晕的三段渐变）
      const a = r >= 1 ? 0 : r < 0.25 ? 1 - (r / 0.25) * 0.45 : 0.55 * Math.pow(1 - (r - 0.25) / 0.75, 1.6);
      const i = (y * N + x) * 4;
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = Math.round(a * 255);
    }
  GLOW_TEX = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
  GLOW_TEX.needsUpdate = true;
  return GLOW_TEX;
};
