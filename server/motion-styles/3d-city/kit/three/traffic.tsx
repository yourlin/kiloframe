// 背景车流（纯灯光色块，不是建模车）+ 漂浮颗粒。两者都是 frame 的纯函数：位置 = 初始相位 + 时间 × 速度 对周期取模，
// 不用 useFrame、不在 ref 里累加速度（否则跳帧/倒放时位置会和上一次渲染的历史相关，破坏确定性）。
import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { mulberry32, range } from "../motion";
import type { CityData } from "./city";
import { cameraQuaternion, type CameraState } from "./camera";

// ---------------- 背景车流：灯光色块沿道路网格滑动 ----------------
export type TrafficVehicle = { axis: 0 | 1; k: number; lat: number; dir: 1 | -1; speed: number; phase: number; len: number };
export type TrafficConfig = { seed?: number; density?: number };
/** 按城市的道路网格生成背景车流（确定性）：每条车道 0~2 辆，内外两条车道，速度、相位、长度各自随机但种子固定。 */
export function generateTraffic(city: CityData, cfg: TrafficConfig = {}): TrafficVehicle[] {
  const rng = mulberry32(cfg.seed ?? 31337);
  const density = cfg.density ?? 1;
  const laneIn = city.roadHalfWidth * 0.225, laneOut = city.roadHalfWidth * 0.675;
  const out: TrafficVehicle[] = [];
  for (const axis of [0, 1] as const) {
    for (let k = -city.grid; k <= city.grid; k++) {
      for (const lane of [-laneOut, -laneIn, laneIn, laneOut]) {
        const dir: 1 | -1 = axis === 0 ? (lane < 0 ? 1 : -1) : lane > 0 ? 1 : -1;
        const n = rng() < 0.55 * density ? 1 : rng() < 0.6 * density ? 2 : 0;
        for (let i = 0; i < n; i++) out.push({ axis, k, lat: lane, dir, speed: range(rng, 9, 17), phase: range(rng, 0, (city.grid + 0.5) * city.pitch * 2), len: range(rng, 5, 9) });
      }
    }
  }
  return out;
}

export type TrafficProps = { city: CityData; vehicles?: TrafficVehicle[]; seed?: number; density?: number };
/** 背景车流：车身暗色块 + 白色前灯条 + 红色尾灯条，三个 InstancedMesh。不是建模车，纯粹是远处的交通氛围。 */
export const Traffic: React.FC<TrafficProps> = ({ city, vehicles, seed, density }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const list = useMemo(() => vehicles ?? generateTraffic(city, { seed, density }), [vehicles, city, seed, density]);
  const meshes = useMemo(() => {
    const n = list.length;
    const bodyGeo = new THREE.BoxGeometry(1.7, 1.1, 4.0);
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x0c0f16, roughness: 0.4, metalness: 0.6 });
    const streakGeo = new THREE.CapsuleGeometry(0.2, 1, 4, 8);
    streakGeo.rotateX(Math.PI / 2);
    const whiteMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.95, 1.1).multiplyScalar(1.4), toneMapped: false });
    const redMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.1, 0.06).multiplyScalar(1.7), toneMapped: false });
    const body = new THREE.InstancedMesh(bodyGeo, bodyMat, n);
    const white = new THREE.InstancedMesh(streakGeo, whiteMat, n * 2);
    const red = new THREE.InstancedMesh(streakGeo, redMat, n * 2);
    for (const m of [body, white, red]) m.frustumCulled = false;
    return { body, white, red };
  }, [list]);
  useLayoutEffect(() => {
    const t = frame / fps;
    const o = new THREE.Object3D();
    const span = (city.grid + 0.5) * city.pitch * 2, half = span / 2;
    list.forEach((v, i) => {
      let along = v.phase + v.dir * v.speed * t;
      along = ((along + half) % span + span) % span - half;
      const px = v.axis === 0 ? v.k * city.pitch + v.lat : along;
      const pz = v.axis === 0 ? along : v.k * city.pitch + v.lat;
      const rotY = v.axis === 0 ? (v.dir === 1 ? 0 : Math.PI) : v.dir === 1 ? Math.PI / 2 : -Math.PI / 2;
      o.position.set(px, 0.55, pz); o.rotation.set(0, rotY, 0); o.updateMatrix();
      meshes.body.setMatrixAt(i, o.matrix);
      const fx = Math.sin(rotY), fz = Math.cos(rotY);
      for (const s of [-0.55, 0.55]) {
        const j = i * 2 + (s < 0 ? 0 : 1);
        o.position.set(px + fx * (2.2 + v.len / 2) + s * fz, 0.55, pz + fz * (2.2 + v.len / 2) - s * fx);
        o.scale.set(1, 0.6, v.len * 0.8); o.updateMatrix(); meshes.white.setMatrixAt(j, o.matrix);
        o.position.set(px - fx * (2.2 + v.len / 2) + s * fz, 0.55, pz - fz * (2.2 + v.len / 2) - s * fx);
        o.scale.set(1, 0.6, v.len * 1.1); o.updateMatrix(); meshes.red.setMatrixAt(j, o.matrix);
      }
    });
    meshes.body.instanceMatrix.needsUpdate = true;
    meshes.white.instanceMatrix.needsUpdate = true;
    meshes.red.instanceMatrix.needsUpdate = true;
  }, [frame, fps, list, city, meshes]);
  return (
    <group>
      <primitive object={meshes.body} />
      <primitive object={meshes.white} />
      <primitive object={meshes.red} />
    </group>
  );
};

// ---------------- 漂浮颗粒（追车镜的空气感、俯视镜的薄雾颗粒都用它） ----------------
let dotTex: THREE.CanvasTexture | null = null;
function getDotTexture(): THREE.CanvasTexture {
  if (dotTex) return dotTex;
  const c = document.createElement("canvas");
  c.width = c.height = 16;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(16, 16);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const d = Math.hypot((x + 0.5) / 8 - 1, (y + 0.5) / 8 - 1);
    const v = Math.round(255 * Math.pow(Math.max(0, 1 - d), 1.8));
    const i = (y * 16 + x) * 4;
    img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  dotTex = new THREE.CanvasTexture(c);
  dotTex.colorSpace = THREE.NoColorSpace;
  return dotTex;
}
export type DustProps = {
  count?: number; // ≤ 400
  center?: [number, number, number];
  box?: [number, number, number];
  size?: number;
  color?: string;
  opacity?: number;
  speed?: number;
  seed?: string;
  /** 传了就让面片始终朝向这个相机（追车镜建议传，俯视远景不传也不明显） */
  camera?: CameraState;
};
const tmpObj = new THREE.Object3D();
const tmpQ = new THREE.Quaternion();
/** 漂浮颗粒：一个 InstancedMesh 的软圆点面片，加法混合，匀速上升。≤ 400 个成本很低。 */
export const Dust: React.FC<DustProps> = ({ count = 220, center = [0, 6, 0], box = [40, 16, 40], size = 0.12, color = "#cfe0ff", opacity = 0.5, speed = 0.18, seed = "dust", camera }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = Math.min(400, count);
  const base = useMemo(() => { const r = mulberry32(seed.length * 97 + n); return Array.from({ length: n }, (_, i) => ({ x: r(), y: r(), z: r(), s: 0.5 + r(), ph: r() * Math.PI * 2 })); }, [n, seed]);
  const t = frame / fps;
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m) return;
    if (camera) cameraQuaternion(camera, tmpQ); else tmpQ.identity();
    // 粒子贴脸相机会在透视下被放大成一块实心方块（billboard 面片离镜头越近越大）；离相机太近（< minDist）这一帧直接缩成 0。
    const minDist = 1.4;
    const camPos = camera ? camera.position : null;
    for (let i = 0; i < n; i++) {
      const b = base[i];
      const y = (((b.y * box[1] + t * speed) % box[1]) + box[1]) % box[1];
      const sway = Math.sin(t * 0.4 + b.ph) * 0.4;
      const px = center[0] - box[0] / 2 + b.x * box[0] + sway, py = center[1] - box[1] / 2 + y, pz = center[2] - box[2] / 2 + b.z * box[2];
      tmpObj.position.set(px, py, pz);
      tmpObj.quaternion.copy(tmpQ);
      const tooClose = camPos ? Math.hypot(px - camPos[0], py - camPos[1], pz - camPos[2]) < minDist : false;
      tmpObj.scale.setScalar(tooClose ? 0 : b.s);
      tmpObj.updateMatrix();
      m.setMatrixAt(i, tmpObj.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  }, [t, base, n, box, center, speed, camera]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]} frustumCulled={false} renderOrder={5}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial color={color} alphaMap={getDotTexture()} transparent opacity={opacity} blending={THREE.AdditiveBlending} depthWrite={false} fog={false} toneMapped={false} />
    </instancedMesh>
  );
};
