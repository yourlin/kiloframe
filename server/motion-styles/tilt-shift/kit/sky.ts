// 天空与时刻：太阳高度（度）→ 天空渐变、太阳色和强度、半球补光、雾、曝光、夜间系数。关键帧来自旧版引擎。
import * as THREE from "three";
import { clamp, lerp } from "./lib";

type K = { e: number; zen: string; horS: string; horA: string; sun: string; sunI: number; hemS: string; hemG: string; hemI: number; night: number; fog: string; expo: number; glow: number };
const KEYS: K[] = [
  { e: -6, zen: "#0b1633", horS: "#51466e", horA: "#1e2c52", sun: "#ff7a3c", sunI: 0, hemS: "#4a64a8", hemG: "#23252e", hemI: 1.0, night: 1, fog: "#2c3a64", expo: 1.5, glow: 0.3 },
  { e: -3.5, zen: "#23386e", horS: "#f0a08a", horA: "#4e5f94", sun: "#ff8a60", sunI: 0, hemS: "#5d74b4", hemG: "#2c2e38", hemI: 1.05, night: 0.8, fog: "#56628e", expo: 1.42, glow: 0.8 },
  { e: -1.5, zen: "#34529a", horS: "#f7a878", horA: "#7580ae", sun: "#ff8a50", sunI: 0, hemS: "#7c8cc4", hemG: "#46404a", hemI: 1.0, night: 0.7, fog: "#8a88aa", expo: 1.3, glow: 0.9 },
  { e: 1, zen: "#3d62a3", horS: "#f7a766", horA: "#8591b8", sun: "#ff9950", sunI: 2.2, hemS: "#7288c0", hemG: "#4a4038", hemI: 0.8, night: 0.55, fog: "#9aa0bc", expo: 1.12, glow: 1 },
  { e: 5, zen: "#4f7fc4", horS: "#f8c690", horA: "#a9b8d4", sun: "#ffb877", sunI: 3.6, hemS: "#8aa6d6", hemG: "#5d5448", hemI: 0.7, night: 0.15, fog: "#b9c2d6", expo: 1.05, glow: 1 },
  { e: 12, zen: "#4a88d4", horS: "#f0dcc0", horA: "#c3d3e6", sun: "#ffd9a8", sunI: 4.4, hemS: "#b3c6dc", hemG: "#8a7a62", hemI: 0.6, night: 0, fog: "#c8d4e2", expo: 1.0, glow: 0.9 },
  { e: 25, zen: "#3f86dc", horS: "#e3e6e6", horA: "#cddcec", sun: "#ffe8c8", sunI: 4.8, hemS: "#b8cae0", hemG: "#8d7d66", hemI: 0.6, night: 0, fog: "#cfdbe8", expo: 1.0, glow: 0.8 },
  { e: 60, zen: "#3a80d8", horS: "#e6eaec", horA: "#d2e0ee", sun: "#fff2de", sunI: 5.0, hemS: "#bccee2", hemG: "#90806a", hemI: 0.6, night: 0, fog: "#d2deea", expo: 1.0, glow: 0.7 },
];

/** 清晨时钟（06:00 起的秒数）→ 太阳高度：06:00 ≈ -3.5°（蓝调 + 粉橙晨光），06:15 ≈ 0°，08:00 ≈ 23.5°；之后到 60° 封顶 */
export const sunElevAt = (clock: number) => Math.min(60, -3.5 + (clock / 3600) * 13.5);
/** 傍晚：给 18:00 后的秒数（0 = 18:00）→ 太阳高度，18:00 ≈ 10°，19:00 ≈ -3.5° */
export const duskElevAt = (sec: number) => 10 - (sec / 3600) * 13.5;

export type SkyState = {
  elev: number; az: number; dir: THREE.Vector3;
  zen: THREE.Color; horS: THREE.Color; horA: THREE.Color; sun: THREE.Color; hemS: THREE.Color; hemG: THREE.Color; fog: THREE.Color;
  sunI: number; hemI: number; night: number; expo: number; glow: number;
};

/** 太阳高度（度）和方位（度，0 = 北，90 = 东，顺时针）→ 光照状态 */
export function skyState(elev: number, azDeg = 140): SkyState {
  let i = 0;
  while (i < KEYS.length - 2 && elev > KEYS[i + 1].e) i++;
  const k0 = KEYS[i], k1 = KEYS[i + 1], u = clamp((elev - k0.e) / (k1.e - k0.e));
  const c = (f: keyof K) => new THREE.Color(k0[f] as string).lerp(new THREE.Color(k1[f] as string), u);
  const er = (elev * Math.PI) / 180, az = (azDeg * Math.PI) / 180;
  return {
    elev, az,
    dir: new THREE.Vector3(Math.sin(az) * Math.cos(er), Math.sin(er), -Math.cos(az) * Math.cos(er)),
    zen: c("zen"), horS: c("horS"), horA: c("horA"), sun: c("sun"), hemS: c("hemS"), hemG: c("hemG"), fog: c("fog"),
    sunI: lerp(k0.sunI, k1.sunI, u), hemI: lerp(k0.hemI, k1.hemI, u), night: lerp(k0.night, k1.night, u), expo: lerp(k0.expo, k1.expo, u), glow: lerp(k0.glow, k1.glow, u),
  };
}

export function makeSkyMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { zen: { value: new THREE.Color() }, horS: { value: new THREE.Color() }, horA: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3(1, 0.1, 0) }, sunCol: { value: new THREE.Color() }, glow: { value: 1 } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec3 vD; uniform vec3 zen, horS, horA, sunDir, sunCol; uniform float glow;
      void main(){ vec3 d = normalize(vD); float t = max(d.y, 0.);
        vec2 hd = normalize(d.xz + 1e-5), hs = normalize(sunDir.xz + 1e-5); float side = dot(hd, hs) * .5 + .5;
        vec3 hor = mix(horA, horS, pow(side, 2.));
        vec3 c = mix(hor, zen, pow(t, .45));
        float s = max(dot(d, normalize(sunDir)), 0.);
        c += sunCol * (pow(s, 8.) * .35 + pow(s, 64.) * .6) * glow;
        c += sunCol * smoothstep(.9995, .99975, s) * 8. * glow;
        if (d.y < 0.) c = mix(hor, hor * .7, min(-d.y * 4., 1.));
        gl_FragColor = vec4(c, 1.); }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
}

export function applySkyUniforms(m: THREE.ShaderMaterial, s: SkyState) {
  const U = m.uniforms;
  U.zen.value.copy(s.zen); U.horS.value.copy(s.horS); U.horA.value.copy(s.horA); U.sunDir.value.copy(s.dir); U.sunCol.value.copy(s.sun); U.glow.value = s.glow;
}
