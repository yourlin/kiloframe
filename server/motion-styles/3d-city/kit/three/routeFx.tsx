// 路线发光：两种画法都用同一条 route 曲线，uniform 驱动“画到哪了”——不是把几何每帧重建，是用 discard 按 uv.x 截断。
// RouteTube：俯视镜用，路线像被一笔画出来的发光管（核心管 + 外发光 + 地面光带 + 沿线流动的粒子 + 画笔头）。
// RouteRibbon：追车镜用，贴地的车道光带，车经过的地方亮、车后面的渐渐暗下去，配合流动的箭头纹样。
import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { PAL } from "../theme";
import type { RouteSpec } from "./route";
import { buildRouteRibbonGeometry, routePointAt } from "./route";

const sqGlsl = `float sq(float x){ return x*x; }`;

// ---------------- RouteTube：俯视沙盘的“画出来的路线” ----------------
const tubeVert = /* glsl */ `
  varying vec2 vUv; varying vec3 vN; varying vec3 vV;
  void main(){
    vUv = uv;
    vec4 mv = modelViewMatrix * vec4(position,1.0);
    vN = normalize(normalMatrix * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const coreFrag = /* glsl */ `
  ${sqGlsl}
  uniform float uProgress, uTime; uniform vec3 uColor;
  varying vec2 vUv; varying vec3 vN; varying vec3 vV;
  void main(){
    if (vUv.x > uProgress) discard;
    float facing = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
    float tip = smoothstep(uProgress - 0.05, uProgress, vUv.x);
    float pulse = pow(0.5 + 0.5 * sin(vUv.x * 110.0 - uTime * 6.0), 10.0) * 0.9;
    vec3 col = uColor * (1.5 + pulse + tip * 4.0);
    col = mix(col, vec3(1.0) * 1.8, pow(facing, 3.0) * 0.5 + tip * 0.3);
    gl_FragColor = vec4(col, 1.0);
  }`;
const glowFrag = /* glsl */ `
  uniform float uProgress; uniform vec3 uColor;
  varying vec2 vUv; varying vec3 vN; varying vec3 vV;
  void main(){
    if (vUv.x > uProgress) discard;
    float facing = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
    float tip = smoothstep(uProgress - 0.04, uProgress, vUv.x);
    float a = pow(facing, 2.2) * (0.3 + tip * 0.9);
    gl_FragColor = vec4(uColor * 1.6, a);
  }`;
const groundGlowFrag = /* glsl */ `
  uniform float uProgress; uniform vec3 uColor;
  varying vec2 vUv;
  void main(){
    if (vUv.x > uProgress) discard;
    float e = 1.0 - abs(vUv.y - 0.5) * 2.0;
    float tip = smoothstep(uProgress - 0.03, uProgress, vUv.x);
    float a = pow(e, 2.6) * (0.26 + tip * 0.7);
    gl_FragColor = vec4(uColor, a);
  }`;
const ribbonVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;

let sparkTex: THREE.CanvasTexture | null = null;
function getSparkTexture(): THREE.CanvasTexture {
  if (sparkTex) return sparkTex;
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.3, "rgba(170,240,255,0.75)"); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  sparkTex = new THREE.CanvasTexture(c);
  sparkTex.colorSpace = THREE.SRGBColorSpace;
  return sparkTex;
}

export type RouteTubeProps = {
  route: RouteSpec;
  /** 0~1：路线画到哪了（配合 HUD 的 progress 用同一个值） */
  progress: number;
  radius?: number;
  glowRadius?: number;
  color?: string;
  /** 沿线流动的粒子数，默认 160；0 关闭 */
  particles?: number;
};
/** 俯视沙盘用的发光路线：核心管 + 外发光管 + 贴地光带，按 progress 截断，画笔头一个小火花。网格数算 1 个道具。 */
export const RouteTube: React.FC<RouteTubeProps> = ({ route, progress, radius = 0.5, glowRadius = 1.8, color = PAL.route, particles = 160 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = frame / fps;
  const uniforms = useMemo(() => ({ uProgress: { value: 0 }, uTime: { value: 0 }, uColor: { value: new THREE.Color(color) } }), [color]);
  const coreGeo = useMemo(() => new THREE.TubeGeometry(route.curve, 600, radius, 12, false), [route, radius]);
  const glowGeo = useMemo(() => new THREE.TubeGeometry(route.curve, 400, glowRadius, 12, false), [route, glowRadius]);
  const ribbonGeo = useMemo(() => buildRouteRibbonGeometry(route, glowRadius * 2.2, 0.03), [route, glowRadius]);
  const mats = useMemo(() => ({
    core: new THREE.ShaderMaterial({ vertexShader: tubeVert, fragmentShader: coreFrag, uniforms, toneMapped: false }),
    glow: new THREE.ShaderMaterial({ vertexShader: tubeVert, fragmentShader: glowFrag, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
    ribbon: new THREE.ShaderMaterial({ vertexShader: ribbonVert, fragmentShader: groundGlowFrag, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
  }), [uniforms]);
  useLayoutEffect(() => { uniforms.uProgress.value = progress; uniforms.uTime.value = t; }, [uniforms, progress, t]);

  const n = Math.min(400, particles);
  const sprite = useMemo(() => getSparkTexture(), []);
  const positions = useMemo(() => new Float32Array(n * 3), [n]);
  const seeds = useMemo(() => Array.from({ length: n }, (_, i) => ({ phase: (i + 0.5) / n, speed: 0.05 + 0.09 * ((i * 0.618) % 1), lift: 0.05 + 0.3 * ((i * 0.382) % 1) })), [n]);
  const pointsRef = useRef<THREE.Points>(null);
  const headRef = useRef<THREE.Sprite>(null);
  const tmpA = useMemo(() => new THREE.Vector3(), []);
  useLayoutEffect(() => {
    if (n === 0) return;
    for (let i = 0; i < n; i++) {
      const s = seeds[i];
      const along = progress <= 0 ? -1 : (s.phase + t * s.speed) % Math.max(progress, 1e-3);
      if (along < 0) { positions[i * 3 + 1] = -999; continue; }
      routePointAt(route, along, tmpA);
      const wob = Math.sin(t * 2.6 + i * 1.7) * 0.5 + 0.5;
      positions[i * 3] = tmpA.x; positions[i * 3 + 1] = tmpA.y + s.lift * (0.6 + 0.4 * wob); positions[i * 3 + 2] = tmpA.z;
    }
    const pts = pointsRef.current;
    if (pts) (pts.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    const head = headRef.current;
    if (head) {
      routePointAt(route, progress, tmpA);
      head.position.set(tmpA.x, tmpA.y + 0.05, tmpA.z);
      const drawing = progress > 0 && progress < 1;
      const s = drawing ? 2.2 + 0.3 * Math.sin(t * 16) : 0;
      head.scale.set(s, s, 1);
    }
  }, [t, progress, route, n, seeds, positions]);

  return (
    <group>
      <mesh geometry={coreGeo} material={mats.core} renderOrder={5} frustumCulled={false} />
      <mesh geometry={glowGeo} material={mats.glow} renderOrder={6} frustumCulled={false} />
      <mesh geometry={ribbonGeo} material={mats.ribbon} renderOrder={4} frustumCulled={false} />
      {n > 0 ? (
        <points ref={pointsRef} renderOrder={7}>
          <bufferGeometry><bufferAttribute attach="attributes-position" args={[positions, 3]} /></bufferGeometry>
          <pointsMaterial map={sprite} color="#c8f4ff" size={1.1} sizeAttenuation transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
        </points>
      ) : null}
      <sprite ref={headRef} renderOrder={8}>
        <spriteMaterial map={sprite} color="#ffffff" transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
      </sprite>
    </group>
  );
};

// ---------------- RouteRibbon：追车镜的贴地车道光带 ----------------
const ribbonFrag = /* glsl */ `
  uniform float uTime, uCarU; varying vec2 vUv; varying float vD;
  void main(){
    float lat = abs(vUv.y-0.5)*2.0;
    float edge = 1.0 - smoothstep(0.78, 1.0, lat);
    vec3 base = vec3(0.1,0.42,0.9);
    float ch = fract((vD - uTime*18.0)/9.0 + lat*0.28);
    float chev = smoothstep(0.0,0.06,ch) * (1.0 - smoothstep(0.22,0.34,ch));
    vec3 col = base*(0.5 + 0.45*(1.0-lat)) + vec3(0.6,0.9,1.0)*chev*0.9;
    float behind = smoothstep(uCarU-0.012, uCarU+0.002, vUv.x);
    float nearCar = 1.0 - 0.6*(1.0 - smoothstep(uCarU, uCarU+0.014, vUv.x));
    float alpha = edge * mix(0.12, 0.8, behind) * nearCar;
    gl_FragColor = vec4(col * 0.85 * mix(0.35, 1.0, behind) * nearCar, alpha);
  }`;
const ribbonVertD = /* glsl */ `
  attribute float aDist; varying vec2 vUv; varying float vD;
  void main(){ vUv = uv; vD = aDist; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;

export type RouteRibbonProps = { route: RouteSpec; carU: number; width?: number; color?: string };
/** 追车镜的贴地车道光带：流动的箭头纹样，车经过的地方亮、车后面渐渐暗；carU 传 chaseCam 返回的 u。 */
export const RouteRibbon: React.FC<RouteRibbonProps> = ({ route, carU, width = 5 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const geo = useMemo(() => buildRouteRibbonGeometry(route, width, 0.1), [route, width]);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uTime: { value: 0 }, uCarU: { value: 0 } },
    vertexShader: ribbonVertD, fragmentShader: ribbonFrag,
  }), []);
  useLayoutEffect(() => { mat.uniforms.uTime.value = frame / fps; mat.uniforms.uCarU.value = carU; }, [mat, frame, fps, carU]);
  return <mesh geometry={geo} material={mat} renderOrder={4} frustumCulled={false} />;
};
