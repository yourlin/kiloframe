// 低多边形海面：非索引的密网格，四组正弦叠加的顶点动画，flatShading 让每个三角各自反光（粗糙度 .55）。
// 浅水：已经长出来的地块下面画柔和的圆斑（最多 96 个），深 → 浅渐变，边缘一圈淡淡的泡沫。
// 夜里近处更暗、远处向天空带变亮；灯塔光束扫过的水面有一条亮带和闪点。
import * as THREE from "three";
import { injectHaze } from "./materials";

/** CPU 版同一个波函数：浮标、小船跟着起伏 */
export const waveH = (x: number, z: number, t: number, amp = 1) =>
  amp *
  (0.075 * Math.sin(0.9 * x + 1.25 * t) +
    0.06 * Math.sin(0.77 * z - 1.05 * t + 1.3) +
    0.045 * Math.sin(1.6 * (x + z) + 2.0 * t) +
    0.03 * Math.sin(2.3 * x - 1.9 * z + 2.6 * t));

const WAVE_GLSL = /* glsl */ `
float lpWave(vec2 p, float t, float amp){
  return amp * (.075 * sin(.9 * p.x + 1.25 * t) + .06 * sin(.77 * p.y - 1.05 * t + 1.3)
    + .045 * sin(1.6 * (p.x + p.y) + 2.0 * t) + .03 * sin(2.3 * p.x - 1.9 * p.y + 2.6 * t));
}`;

export const MAX_BLOBS = 96;

export const SEA_U = {
  uSeaT: { value: 0 },
  uAmp: { value: 1 },
  uDeep: { value: new THREE.Color("#3aa3b8") },
  uShal: { value: new THREE.Color("#86e0d2") },
  uFoam: { value: new THREE.Color("#ffffff") },
  uBlobs: { value: Array.from({ length: MAX_BLOBS }, () => new THREE.Vector4()) },
  uBlobN: { value: 0 },
  uFwd: { value: new THREE.Vector2(0, -1) },
  uTgt: { value: new THREE.Vector2() },
  uSpanF: { value: 20 },
  uNight: { value: 0 },
  /** 光束：x 方向角（弧度）、y 强度、z 半宽（弧度）、w 长度 */
  uBeam: { value: new THREE.Vector4(0, 0, 0.085, 58) },
  uBeamPos: { value: new THREE.Vector2() },
  uBeamCol: { value: new THREE.Color("#ffe9b8") },
};

export const makeSeaMaterial = (near: boolean) => {
  const m = new THREE.MeshStandardMaterial({ color: "#ffffff", flatShading: true, roughness: 0.55, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    injectHaze(sh);
    Object.assign(sh.uniforms, SEA_U);
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", `#include <common>\nuniform float uSeaT, uAmp; varying vec2 vW;${WAVE_GLSL}`)
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vec4 wp0 = modelMatrix * vec4(transformed, 1.);
        vW = wp0.xz;
        transformed.z += lpWave(wp0.xz, uSeaT, uAmp);`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        // nosemgrep: html-in-template-string -- GLSL shader source, not HTML
        `#include <common>
        uniform vec3 uDeep, uShal, uFoam, uBeamCol; uniform vec4 uBlobs[${MAX_BLOBS}]; uniform int uBlobN;
        uniform float uSpanF, uNight, uSeaT; uniform vec2 uFwd, uTgt, uBeamPos; uniform vec4 uBeam; varying vec2 vW;
        float lpHh(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }`,
      )
      .replace(
        "#include <color_fragment>",
        // nosemgrep: html-in-template-string -- GLSL shader source, not HTML
        `#include <color_fragment>
        float s = 0.;
        ${near ? `for (int i = 0; i < ${MAX_BLOBS}; i++) { if (i >= uBlobN) break; vec4 b = uBlobs[i];
          float d = length(vW - b.xy) / b.z; float pr = d < .55 ? mix(1., .8, d / .55) : mix(.8, 0., clamp((d - .55) / .45, 0., 1.));
          s = max(s, pr * b.w); }` : ""}
        vec3 wc = mix(uDeep, uShal, smoothstep(.05, .85, s));
        wc = mix(wc, uFoam, smoothstep(.9, .99, s) * .55);
        float farK = dot(vW - uTgt, uFwd) / uSpanF;
        wc *= mix(1., mix(.75, 1.12, smoothstep(-.55, .9, farK)), uNight);
        diffuseColor.rgb = wc;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (uBeam.y > 0.) {
          vec2 rel = vW - uBeamPos; float r = length(rel);
          float da = abs(mod(atan(rel.y, rel.x) - uBeam.x + 3.14159265, 6.2831853) - 3.14159265);
          float hw = uBeam.z * (1. + 1.8 / max(r, .5));
          float band = smoothstep(hw, hw * .25, da) * smoothstep(1.5, 4., r) * pow(clamp(1. - r / uBeam.w, 0., 1.), 1.2);
          float tw = lpHh(floor(normal.xy * 61.) + floor(uSeaT * 7.) * .137); // 每个三角面片各自闪（flat 法线每面一个值）
          totalEmissiveRadiance += uBeamCol * band * uBeam.y * (.55 + pow(tw, 18.) * 2.5);
        }`,
      );
  };
  m.customProgramCacheKey = () => "lp-sea-" + (near ? "near" : "far");
  return m;
};
