// 车辆：拼装出来的程序化跑车（车身 + 座舱是挤出的轮廓，不是雕出来的高模），LED 灯带、发光轮毂、尾焰用自发光材质。
// 姿态（位置/朝向/侧倾/转向）每帧由 chaseCam 的返回值整体写入 group，不用 useFrame、不用 Math.random。
import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { PAL } from "../theme";
import type { RouteSpec } from "./route";
import { buildRouteRibbonGeometry } from "./route";

let headlightPoolTex: THREE.CanvasTexture | null = null;
/** 车头灯光斑贴图（纯 2D 画的渐变圆，不是真灯光）：用加法混合的面片画，不会像 SpotLight 那样在物理光照下把整条路曝成死白 */
function getHeadlightPoolTexture(): THREE.CanvasTexture {
  if (headlightPoolTex) return headlightPoolTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,0.9)"); g.addColorStop(0.5, "rgba(255,255,255,0.3)"); g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  headlightPoolTex = new THREE.CanvasTexture(c);
  headlightPoolTex.colorSpace = THREE.NoColorSpace;
  return headlightPoolTex;
}

const extrudeProfile = (pts: [number, number][], width: number, bevel: number) => {
  const shape = new THREE.Shape();
  pts.forEach(([x, y], k) => (k === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 8 });
  g.translate(0, 0, -width / 2);
  g.rotateY(-Math.PI / 2); // shape 的 +x（纵长）-> 世界 +z（前进方向）
  g.computeVertexNormals();
  return g;
};

export type VehicleState = {
  position: [number, number, number];
  heading: number;
  curvature: number;
  speedN: number;
  /** 从路线起点累计的行驶弧长（米，frame 的纯函数——不要用上一帧的差值累加，跳帧 / 倒放时会不确定） */
  distance: number;
};
export type VehicleProps = { state: VehicleState; color?: string; scale?: number };
/** 车辆：车身姿态由 state 整体驱动（位置、朝向弧度、曲率决定侧倾、speedN 0~1 决定尾焰长度和车身微俯仰）。约 4.7 m 长。 */
export const Vehicle: React.FC<VehicleProps> = ({ state, color = "#1247a0", scale = 1 }) => {
  const group = useRef<THREE.Group>(null);
  const wheels = useRef<THREE.Group[]>([]);
  const geo = useMemo(() => {
    const body = extrudeProfile([[-2.3, 0.34], [-2.32, 0.78], [-1.9, 0.86], [-1.3, 0.9], [0.55, 0.9], [1.5, 0.74], [2.1, 0.62], [2.32, 0.56], [2.32, 0.34]], 1.5, 0.12);
    const canopy = extrudeProfile([[-1.5, 0.86], [-1.15, 1.16], [-0.35, 1.26], [0.3, 1.14], [0.75, 0.9]], 1.3, 0.08);
    const skirt = extrudeProfile([[-2.1, 0.24], [-2.1, 0.4], [2.1, 0.4], [2.1, 0.24]], 1.66, 0.03);
    const wheel = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 20);
    wheel.rotateZ(Math.PI / 2);
    const rim = new THREE.TorusGeometry(0.27, 0.035, 8, 28);
    rim.rotateY(Math.PI / 2);
    return { body, canopy, skirt, wheel, rim };
  }, []);
  const mats = useMemo(() => ({
    paint: new THREE.MeshPhysicalMaterial({ color: new THREE.Color(color), metalness: 0.7, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.6 }),
    glass: new THREE.MeshPhysicalMaterial({ color: "#05101f", metalness: 0.9, roughness: 0.04, clearcoat: 1, envMapIntensity: 2.2, transparent: true, opacity: 0.92 }),
    dark: new THREE.MeshStandardMaterial({ color: "#0a0c12", metalness: 0.6, roughness: 0.5 }),
    tyre: new THREE.MeshStandardMaterial({ color: "#070709", roughness: 0.95 }),
    rimGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(PAL.route).multiplyScalar(1.8), toneMapped: false }),
    red: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.08, 0.06).multiplyScalar(2.4), toneMapped: false }),
    led: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.85, 0.95, 1.0).multiplyScalar(2.2), toneMapped: false }),
  }), [color]);
  useLayoutEffect(() => {
    const g = group.current;
    if (!g) return;
    g.position.set(state.position[0], state.position[1], state.position[2]);
    g.rotation.set(-0.012 * state.speedN, state.heading, Math.max(-0.16, Math.min(0.16, -state.curvature * 0.26)));
    // 轮子转角 = 累计弧长 / 轮胎半径（frame 的纯函数，可任意跳帧 / 倒放）
    const spin = state.distance / 0.36;
    wheels.current.forEach((w, k) => { if (w) { w.rotation.x = spin; w.rotation.y = k < 2 ? -state.curvature * 0.9 : 0; } });
  }, [state]);
  const trailLen = 4 + 7 * state.speedN;
  const poolTex = useMemo(() => getHeadlightPoolTexture(), []);
  const wheelPos: [number, number, number][] = [[-0.9, 0.36, 1.42], [0.9, 0.36, 1.42], [-0.9, 0.36, -1.45], [0.9, 0.36, -1.45]];
  return (
    <group ref={group} scale={[scale * 1.18, scale * 1.18, scale * 1.18]}>
      <mesh geometry={geo.body} material={mats.paint} castShadow />
      <mesh geometry={geo.canopy} material={mats.glass} />
      <mesh geometry={geo.skirt} material={mats.dark} />
      <mesh position={[0, 1.02, -2.05]} material={mats.paint}><boxGeometry args={[1.6, 0.05, 0.36]} /></mesh>
      {wheelPos.map((p, k) => (
        <group key={k} position={p}>
          <group ref={(el) => { if (el) wheels.current[k] = el; }}>
            <mesh geometry={geo.wheel} material={mats.tyre} />
            <mesh geometry={geo.rim} material={mats.rimGlow} position={[p[0] < 0 ? -0.16 : 0.16, 0, 0]} />
          </group>
        </group>
      ))}
      {[-0.62, 0.62].map((x) => <mesh key={x} position={[x, 0.66, 2.3]} material={mats.led}><boxGeometry args={[0.6, 0.035, 0.06]} /></mesh>)}
      <mesh position={[0, 0.8, -2.36]} material={mats.red}><boxGeometry args={[1.5, 0.05, 0.05]} /></mesh>
      {[-0.75, 0.75].map((x) => (
        <mesh key={x} position={[x, 0.68, -2.4 - trailLen / 2]} rotation={[Math.PI / 2, 0, 0]} renderOrder={7}>
          <planeGeometry args={[0.45, trailLen]} />
          <meshBasicMaterial color={new THREE.Color(1.0, 0.2, 0.3)} transparent opacity={0.25 + 0.5 * state.speedN} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} toneMapped={false} />
        </mesh>
      ))}
      {/* 车头灯光斑：贴地的加法混合面片，不是真灯光，不会把路面曝成死白 */}
      <mesh position={[0, 0.06, 7.5]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.1, 2.6, 1]} renderOrder={6}>
        <planeGeometry args={[6, 6]} />
        <meshBasicMaterial map={poolTex} color={new THREE.Color(0.75, 0.86, 1.0)} transparent opacity={0.4} blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
};

export type TailTrailProps = { route: RouteSpec; u: number; width?: number; color?: string };
/** 车后的地面红色拖影：沿路线的带状几何，按 u 截断只画车身后面那一段 */
export const TailTrail: React.FC<TailTrailProps> = ({ route, u, width = 2.2, color = "#ff1f14" }) => {
  const geo = useMemo(() => buildRouteRibbonGeometry(route, width, 0.05), [route, width]);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uCarU: { value: 0 }, uColor: { value: new THREE.Color(color) } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform float uCarU; uniform vec3 uColor; varying vec2 vUv;
      void main(){ float lat = abs(vUv.y-0.5)*2.0; float side = smoothstep(0.25,0.55,lat) * (1.0-smoothstep(0.75,1.0,lat));
        float back = smoothstep(uCarU-0.045, uCarU-0.001, vUv.x) * step(vUv.x, uCarU-0.0005);
        float a = side*back*0.9; gl_FragColor = vec4(uColor*1.3*a, a); }`,
  }), [geo, color]);
  useLayoutEffect(() => { mat.uniforms.uCarU.value = u; }, [mat, u]);
  return <mesh geometry={geo} material={mat} renderOrder={5} frustumCulled={false} />;
};
