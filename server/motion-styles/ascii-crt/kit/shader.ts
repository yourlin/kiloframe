// 单色磷光 CRT 后期（照旧版 crt.js 的合成着色器）：强度 → 磷光色、4 级辉光 + 光晕、3 px 扫描线（亮处暗缝变窄）、
// 桶形曲面、圆角屏、玻璃底色、噪声、闪烁、暗角、左上反光、机身边框内沿的反光、开 / 关机。
// 辉光取场景贴图的 mipmap（2~5 级）各取 5 点，代替旧版的逐级高斯降采样。没有 RGB 荫罩：单色管没有。
import * as THREE from "three";

export const CRT_VS = /* glsl */ `
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export const CRT_FS = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform sampler2D scene;
uniform vec2 res;
uniform float frame, curv, zoom, scan, glow, halo, beam, noiseA, flick, power, off, corner, refl, expo, secondSat, scanPx;
uniform vec3 pMid, pLo, pHi, second, glass;
float h1(float n){ return fract(sin(n*127.1+311.7)*43758.5453); }
float h2(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
float sdRound(vec2 p, vec2 b, float r){ vec2 q = abs(p)-b+r; return length(max(q,0.0)) + min(max(q.x,q.y),0.0) - r; }
vec3 phos(float a){ vec3 c = mix(pLo, pMid, smoothstep(0.0, 0.55, a)) * a; c += pHi * smoothstep(0.7, 1.3, a) * 0.55; return c; }
vec3 phosE(float e){ vec3 c = second * e; c += vec3(0.92,0.97,1.0) * smoothstep(0.65, 1.3, e) * 0.45; return c; }
vec3 lod(vec2 q, float L){
  vec2 s = exp2(L) * 1.6 / res;
  return textureLod(scene, q, L).rgb * 0.4
    + (textureLod(scene, q + s*vec2(1.0,1.0), L).rgb + textureLod(scene, q + s*vec2(-1.0,1.0), L).rgb
     + textureLod(scene, q + s*vec2(1.0,-1.0), L).rgb + textureLod(scene, q + s*vec2(-1.0,-1.0), L).rgb) * 0.15;
}
void main(){
  vec2 uv = vUv;
  vec2 cc = (uv - 0.5) * 2.0;
  vec2 d = cc; d.x *= 1.0 + curv * d.y * d.y * 0.9; d.y *= 1.0 + curv * 1.25 * d.x * d.x;
  d /= zoom;
  float sx = 1.0, sy = 1.0, boost = 0.0;
  if (power < 1.0) { sx = smoothstep(0.0, 0.35, power); sy = max(0.004, smoothstep(0.35, 1.0, power)); boost = pow(1.0 - sy, 3.0) * 1.4; }
  if (off > 0.0) { sy = max(0.004, 1.0 - smoothstep(0.0, 0.45, off)); sx = max(0.002, 1.0 - smoothstep(0.45, 0.85, off)); boost = max(boost, pow(1.0 - sy, 2.0) * 1.2); }
  vec2 q = vec2(d.x / max(sx, 0.001), d.y / sy) * 0.5 + 0.5;
  vec2 s = 1.0 / res;
  vec3 sc = textureLod(scene, q, 0.0).rgb * 0.6 + (textureLod(scene, q + s*vec2(beam,0.0), 0.0).rgb + textureLod(scene, q - s*vec2(beam,0.0), 0.0).rgb) * 0.2;
  float a = sc.r * expo, e = sc.g * expo;
  vec3 B = (lod(q, 2.0)*0.5 + lod(q, 3.0)*0.55 + lod(q, 4.0)*0.5 + lod(q, 5.0)*0.45) * expo;
  vec3 Hh = (lod(q, 4.0)*0.6 + lod(q, 6.0)) * expo;
  vec3 c = phos(a) + phosE(e) * secondSat;
  c += (pMid * B.r + second * B.g * secondSat) * glow + (pLo * Hh.r + second * 0.8 * Hh.g * secondSat) * halo;
  vec2 P = uv * res;
  float L = clamp(max(a, e), 0.0, 1.0);
  float ph = 0.5 - 0.5 * cos(6.2831853 * (q.y * res.y) / scanPx);
  c *= 1.0 - scan * ph * (1.0 - 0.55 * L);
  float inside = 1.0 - smoothstep(-0.004, 0.004, sdRound(d, vec2(1.0), 0.09));
  vec2 dd = d; float vig = 1.0 - corner * (0.35 * dot(dd, dd) + 0.9 * dd.x*dd.x*dd.y*dd.y);
  c += glass * vig;
  c += (h2(P + frame * 17.0) - 0.5) * noiseA * (0.5 + L);
  c *= 1.0 + (h1(frame * 0.73) - 0.5) * flick;
  c *= vig;
  float r = smoothstep(0.9, 0.0, length(dd - vec2(-0.55, 0.6))) * refl;
  c += vec3(1.0, 0.93, 0.85) * r * 0.03;
  c *= inside;
  float edge = sdRound(d, vec2(1.0), 0.09);
  vec3 bezel = vec3(0.018, 0.015, 0.013) + (pMid * B.r + second * B.g) * 0.22 * smoothstep(0.12, 0.0, edge);
  c = mix(bezel, c, inside);
  c = c * (1.0 + boost) + min(expo, 1.0) * boost * vec3(1.0, 0.82, 0.55) * smoothstep(0.012, 0.0, abs(uv.y - 0.5)) * step(abs(uv.x - 0.5), max(sx, 0.004) * 0.5) * inside;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

export const makeCrtMaterial = (tex: THREE.Texture) =>
  new THREE.ShaderMaterial({
    vertexShader: CRT_VS,
    fragmentShader: CRT_FS,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      scene: { value: tex },
      res: { value: new THREE.Vector2(1920, 1080) },
      frame: { value: 0 },
      curv: { value: 0.045 },
      zoom: { value: 1 },
      scan: { value: 0.3 },
      glow: { value: 0.55 },
      halo: { value: 0.22 },
      beam: { value: 0.8 },
      noiseA: { value: 0.025 },
      flick: { value: 0.012 },
      power: { value: 1 },
      off: { value: 0 },
      corner: { value: 0.55 },
      refl: { value: 1 },
      expo: { value: 1 },
      secondSat: { value: 1 },
      scanPx: { value: 3 },
      pMid: { value: new THREE.Vector3() },
      pLo: { value: new THREE.Vector3() },
      pHi: { value: new THREE.Vector3() },
      second: { value: new THREE.Vector3() },
      glass: { value: new THREE.Vector3() },
    },
  });
