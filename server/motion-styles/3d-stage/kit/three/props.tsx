// 舞台道具（3D 层）：玻璃面板、Logo 墙、光束、尘埃、讲台、立柱、时间轴。
// 材质全是 MeshStandardMaterial（金属感靠环境贴图）；没有透射、没有 useFrame、没有 Math.random。
// 每个道具都读 useMirror()：在镜像副本里关阴影、降不透明度、换成 Basic/Lambert 便宜材质，光束和尘埃在副本里不画。
import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Edges, RoundedBox } from "@react-three/drei";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { PAL, mix } from "../theme";
import { clamp, rnd } from "../motion";
import { useMirror, useStageCtx } from "./stage";
import { PanelSpec, V3, cameraQuaternion } from "./camera";
import { useImageTexture } from "./texture";

// ---------- 共享几何 ----------
const geoCache = new Map<string, THREE.BufferGeometry>();
/** 圆角矩形平面（XY 面，中心原点，uv 归一化到 0~1），同参数共享一份几何 */
export function roundedPlane(w: number, h: number, r: number, segs = 6): THREE.BufferGeometry {
  const key = `rp:${w}:${h}:${r}:${segs}`;
  let g = geoCache.get(key);
  if (g) return g;
  const rr = Math.min(r, w / 2, h / 2);
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + rr, -h / 2);
  s.lineTo(w / 2 - rr, -h / 2);
  s.absarc(w / 2 - rr, -h / 2 + rr, rr, -Math.PI / 2, 0, false);
  s.lineTo(w / 2, h / 2 - rr);
  s.absarc(w / 2 - rr, h / 2 - rr, rr, 0, Math.PI / 2, false);
  s.lineTo(-w / 2 + rr, h / 2);
  s.absarc(-w / 2 + rr, h / 2 - rr, rr, Math.PI / 2, Math.PI, false);
  s.lineTo(-w / 2, -h / 2 + rr);
  s.absarc(-w / 2 + rr, -h / 2 + rr, rr, Math.PI, Math.PI * 1.5, false);
  g = new THREE.ShapeGeometry(s, segs);
  const pos = g.attributes.position, uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + w / 2) / w, (pos.getY(i) + h / 2) / h);
  uv.needsUpdate = true;
  geoCache.set(key, g);
  return g;
}
/** 梯形竖片（光束用）：顶宽 top、底宽 bottom、高 h，顶边在 y=0、向下延伸 */
function trapezoid(top: number, bottom: number, h: number): THREE.BufferGeometry {
  const key = `tz:${top}:${bottom}:${h}`;
  let g = geoCache.get(key);
  if (g) return g;
  g = new THREE.BufferGeometry();
  const v = new Float32Array([-top / 2, 0, 0, top / 2, 0, 0, bottom / 2, -h, 0, -bottom / 2, -h, 0]);
  const uv = new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]);
  g.setAttribute("position", new THREE.BufferAttribute(v, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  geoCache.set(key, g);
  return g;
}

// ---------- 玻璃面板 ----------
export type GlassPanelProps = PanelSpec & {
  /** 圆角（世界单位），默认 0.14 */
  radius?: number;
  /** 玻璃底色，默认 PAL.glass */
  tint?: string;
  /** 不透明度 0.1~0.22，默认 0.14（出场可以从 0 升到它） */
  opacity?: number;
  /** 亮边颜色 / 不透明度 */
  edge?: string;
  edgeOpacity?: number;
  /** 菲涅尔边缘亮度，默认 0.6 */
  rim?: number;
  /** 面板里再放东西（比如一张生成图的 ImagePlane），局部坐标 */
  children?: React.ReactNode;
};
/** 玻璃材质：半透明标准材质 + Schlick 菲涅尔（注进 emissive，掠射角更亮、更不透明），depthWrite 关 */
function makeGlass(tint: string, edge: string, rim: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.2 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: new THREE.Color(edge) };
    shader.uniforms.uRim = { value: rim };
    shader.fragmentShader = shader.fragmentShader
      .replace("uniform vec3 emissive;", "uniform vec3 emissive;\nuniform vec3 uRimColor;\nuniform float uRim;")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float stageFr = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 3.0);
        totalEmissiveRadiance += uRimColor * (uRim * stageFr);
        diffuseColor.a = min(1.0, diffuseColor.a + uRim * stageFr * 0.6);`,
      );
  };
  m.customProgramCacheKey = () => "stage-glass";
  return m;
}
/**
 * 悬浮玻璃面板：圆角平面、半透明、细亮边、菲涅尔边缘。文字不在这里——在 DOM 层用 <PanelContent panel={同一个 spec}> 贴上去。
 * 不投影（半透明物体投实影不对），镜像副本里不透明度再乘 0.35。
 */
export const GlassPanel: React.FC<GlassPanelProps> = ({ position, rotation = [0, 0, 0], size, radius = 0.14, tint = PAL.glass, opacity = 0.14, edge = PAL.edge, edgeOpacity = 0.85, rim = 0.6, children }) => {
  const { mirrored, k } = useMirror();
  const geo = roundedPlane(size[0], size[1], radius);
  const mat = useMemo(() => makeGlass(tint, edge, rim), [tint, edge, rim]);
  const order = mirrored ? -2 : 1;
  return (
    <group position={position} rotation={rotation}>
      <mesh geometry={geo} renderOrder={order}>
        {/* 镜像副本用 Basic 材质（副本只是地面下 35% 的影子，PBR + 菲涅尔在 SwiftShader 上白花一遍全屏像素） */}
        {mirrored
          ? <meshBasicMaterial color={tint} transparent opacity={opacity * k * 1.6} depthWrite={false} side={THREE.DoubleSide} />
          : <primitive object={mat} attach="material" opacity={opacity * k} />}
        <Edges lineWidth={1.2} color={edge} transparent opacity={edgeOpacity * k} depthWrite={false} renderOrder={order} />
      </mesh>
      {children}
    </group>
  );
};

// ---------- 图片面（面板内的生成图 / 用户图） ----------
export type ImagePlaneProps = { src: string; size: [number, number]; position?: V3; rotation?: V3; opacity?: number; radius?: number };
/** 一张 public/ 图片贴成圆角平面（保色 toneMapped=false，contain 适配、不拉伸） */
export const ImagePlane: React.FC<ImagePlaneProps> = ({ src, size, position = [0, 0, 0], rotation = [0, 0, 0], opacity = 1, radius = 0.1 }) => {
  const { mirrored, k } = useMirror();
  const tex = useImageTexture(src);
  if (!tex) return null;
  const img = tex.image as { width: number; height: number };
  const ar = img.width / img.height, br = size[0] / size[1];
  const w = ar > br ? size[0] : size[1] * ar, h = ar > br ? size[0] / ar : size[1];
  return (
    <mesh position={position} rotation={rotation} geometry={roundedPlane(w, h, radius)} renderOrder={mirrored ? -2 : 2}>
      <meshBasicMaterial map={tex} transparent opacity={opacity * k} toneMapped={false} depthWrite={false} />
    </mesh>
  );
};

// ---------- Logo 墙 ----------
export type LogoTile = string | { src?: string; color?: string };
export type LogoWallProps = {
  position: V3;
  rotation?: V3;
  cols?: number;
  rows?: number;
  /** 一格的宽高（世界单位），默认 [1.6, 1.0] */
  tile?: [number, number];
  gap?: number;
  /** 每格内容：图片路径（public/ 下）、{src}、或 {color} 色块占位；少于 cols×rows 的格子只有底 */
  tiles: LogoTile[];
  /** 0~1：按阅读顺序逐格亮起（1 全亮） */
  reveal?: number;
  tileColor?: string;
  radius?: number;
};
const Tile: React.FC<{ w: number; h: number; r: number; lit: number; color: string; src?: string; swatch?: string; mirrored: boolean; k: number; shadows: boolean }> = ({ w, h, r, lit, color, src, swatch, mirrored, k, shadows }) => {
  const tex = useImageTexture(src);
  const base = mix(PAL.bg, color, 0.35 + 0.65 * lit);
  const img = tex ? (tex.image as { width: number; height: number }) : null;
  const iw = img ? Math.min(w * 0.7, h * 0.7 * (img.width / img.height)) : 0;
  const ih = img ? iw / (img.width / img.height) : 0;
  return (
    <>
      <mesh geometry={roundedPlane(w, h, r)} castShadow={shadows} receiveShadow={shadows}>
        {mirrored
          ? <meshBasicMaterial color={base} transparent opacity={k} />
          : <meshStandardMaterial color={base} roughness={0.45} metalness={0} envMapIntensity={0.5 * lit + 0.15} />}
      </mesh>
      {tex && img ? (
        <mesh geometry={roundedPlane(iw, ih, 0)} position-z={0.01} renderOrder={mirrored ? -2 : 2}>
          <meshBasicMaterial map={tex} transparent opacity={(0.15 + 0.85 * lit) * k} toneMapped={false} depthWrite={false} />
        </mesh>
      ) : swatch ? (
        <mesh geometry={roundedPlane(w * 0.42, h * 0.42, r * 0.6)} position-z={0.01}>
          {mirrored
            ? <meshBasicMaterial color={mix(PAL.bg, swatch, 0.2 + 0.5 * lit)} transparent opacity={k} />
            : <meshStandardMaterial color={mix(PAL.bg, swatch, 0.2 + 0.5 * lit)} emissive={swatch} emissiveIntensity={0.12 * lit} roughness={0.5} envMapIntensity={0.3} />}
        </mesh>
      ) : null}
    </>
  );
};
/**
 * Logo 墙：cols×rows 块圆角格子，每格一张用户图片（contain 适配，保色）或一个色块占位。
 * reveal 0→1 按阅读顺序逐格亮起（相邻格子错开，不是一起亮）。一面墙算一个道具，格子 ≤ 12。
 */
export const LogoWall: React.FC<LogoWallProps> = ({ position, rotation = [0, 0, 0], cols = 4, rows = 2, tile = [1.6, 1.0], gap = 0.18, tiles, reveal = 1, tileColor = PAL.tile, radius = 0.1 }) => {
  const { mirrored, k, shadows } = useMirror();
  const n = cols * rows;
  const W = cols * tile[0] + (cols - 1) * gap, H = rows * tile[1] + (rows - 1) * gap;
  const out: React.ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols, r = Math.floor(i / cols);
    const x = -W / 2 + tile[0] / 2 + c * (tile[0] + gap), y = H / 2 - tile[1] / 2 - r * (tile[1] + gap);
    const lit = clamp(reveal * (n + 2) - i - 1);
    const t = tiles[i];
    const src = typeof t === "string" ? t : t?.src;
    const swatch = typeof t === "object" ? t?.color : undefined;
    out.push(
      <group key={i} position={[x, y, 0]}>
        <Tile w={tile[0]} h={tile[1]} r={radius} lit={lit} color={tileColor} src={src} swatch={swatch} mirrored={mirrored} k={k} shadows={shadows} />
      </group>,
    );
  }
  return <group position={position} rotation={rotation}>{out}</group>;
};

// ---------- 光束 ----------
let beamTex: THREE.CanvasTexture | null = null;
/** 光束 alpha 贴图（亮度图：alphaMap 读的是绿色通道）：横向中间亮两边软，纵向上亮下暗，一次生成 */
function getBeamTexture(): THREE.CanvasTexture {
  if (beamTex) return beamTex;
  const c = document.createElement("canvas");
  c.width = 64; c.height = 256;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(64, 256);
  for (let y = 0; y < 256; y++) {
    const vy = Math.pow(1 - y / 255, 0.85); // 上亮下暗，到底部才归零
    for (let x = 0; x < 64; x++) {
      const dx = Math.abs(x / 63 - 0.5) * 2; // 0 中心 → 1 边缘
      const vx = Math.pow(Math.max(0, 1 - dx * dx), 1.2);
      const v = Math.round(255 * vx * vy);
      const i = (y * 64 + x) * 4;
      img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  beamTex = new THREE.CanvasTexture(c);
  beamTex.colorSpace = THREE.NoColorSpace;
  return beamTex;
}
let dotTex: THREE.CanvasTexture | null = null;
/** 尘埃的软圆点亮度图（16×16） */
function getDotTexture(): THREE.CanvasTexture {
  if (dotTex) return dotTex;
  const c = document.createElement("canvas");
  c.width = 16; c.height = 16;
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
export type BeamProps = {
  /** 光源点（光束顶端） */
  position: V3;
  height?: number;
  /** 顶宽 / 底宽（世界单位） */
  top?: number;
  bottom?: number;
  color?: string;
  /** 亮度 0~1（按帧插值做扫光、亮起），默认 0.7；一束主光 0.7~0.9，陪衬 0.4~0.5 */
  intensity?: number;
  /** 倾斜（绕 z，弧度），正值底部往 +x 偏 */
  lean?: number;
};
/**
 * 体积光束：一片加法混合的梯形渐变面，自动绕 y 轴转向相机。顶端是光源，往下散开并渐隐。
 * 一镜 ≤ 3 束；镜像副本里不画。
 */
export const Beam: React.FC<BeamProps> = ({ position, height = 10, top = 0.35, bottom = 3.2, color = PAL.key, intensity = 0.7, lean = 0 }) => {
  const { mirrored } = useMirror();
  const { cam } = useStageCtx();
  if (mirrored || intensity <= 0) return null;
  const yaw = Math.atan2(cam.position[0] - position[0], cam.position[2] - position[2]);
  return (
    <group position={position} rotation={[0, yaw, 0]}>
      <mesh geometry={trapezoid(top, bottom, height)} rotation-z={lean} renderOrder={4}>
        <meshBasicMaterial color={color} alphaMap={getBeamTexture()} transparent opacity={intensity} blending={THREE.AdditiveBlending} depthWrite={false} side={THREE.DoubleSide} fog={false} toneMapped={false} />
      </mesh>
    </group>
  );
};

// ---------- 尘埃 ----------
export type DustProps = {
  /** 粒子数 ≤ 400，默认 240 */
  count?: number;
  /** 分布盒中心 / 尺寸 */
  center?: V3;
  box?: V3;
  /** 粒子边长（世界单位），默认 0.06（软圆点） */
  size?: number;
  color?: string;
  opacity?: number;
  /** 上升速度（单位/秒），默认 0.12；横向有缓慢摆动 */
  speed?: number;
  seed?: string;
};
const tmpObj = new THREE.Object3D();
const tmpQ = new THREE.Quaternion();
/** 尘埃：一个 InstancedMesh，位置 = random(seed) 初值 + 帧 × 速度取模，面片朝向相机，加法混合 */
export const Dust: React.FC<DustProps> = ({ count = 240, center = [0, 4, 0], box = [18, 8, 12], size = 0.06, color = "#cfe0ff", opacity = 0.6, speed = 0.12, seed = "dust" }) => {
  const { mirrored } = useMirror();
  const { cam } = useStageCtx();
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = Math.min(400, count);
  const base = useMemo(() => Array.from({ length: n }, (_, i) => ({
    x: rnd(`${seed}-x${i}`), y: rnd(`${seed}-y${i}`), z: rnd(`${seed}-z${i}`), s: 0.5 + rnd(`${seed}-s${i}`), ph: rnd(`${seed}-p${i}`) * Math.PI * 2, v: 0.6 + 0.8 * rnd(`${seed}-v${i}`),
  })), [n, seed]);
  const t = frame / fps;
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m || mirrored) return;
    cameraQuaternion(cam, tmpQ);
    for (let i = 0; i < n; i++) {
      const b = base[i];
      const y = (((b.y * box[1] + t * speed * b.v) % box[1]) + box[1]) % box[1];
      const sway = Math.sin(t * 0.4 + b.ph) * 0.25;
      tmpObj.position.set(center[0] - box[0] / 2 + b.x * box[0] + sway, center[1] - box[1] / 2 + y, center[2] - box[2] / 2 + b.z * box[2]);
      tmpObj.quaternion.copy(tmpQ);
      tmpObj.scale.setScalar(b.s);
      tmpObj.updateMatrix();
      m.setMatrixAt(i, tmpObj.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  if (mirrored) return null;
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, n]} frustumCulled={false} renderOrder={5}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial color={color} alphaMap={getDotTexture()} transparent opacity={opacity} blending={THREE.AdditiveBlending} depthWrite={false} fog={false} toneMapped={false} />
    </instancedMesh>
  );
};

// ---------- 讲台 / 基座 / 立柱 ----------
export type PodiumProps = {
  position: V3;
  /** 宽、高、深，默认 [6, 0.5, 4]；position 是底面中心（放在地面上就是 y=0） */
  size?: V3;
  radius?: number;
  color?: string;
  /** 顶边亮线颜色（不传不画） */
  edge?: string;
  rotation?: V3;
};
/** 讲台 / 基座：地面上的圆角盒子，投影也接收阴影；可选一圈亮边 */
export const Podium: React.FC<PodiumProps> = ({ position, size = [6, 0.5, 4], radius = 0.08, color = PAL.podium, edge, rotation = [0, 0, 0] }) => {
  const { mirrored, k, shadows } = useMirror();
  return (
    <group position={[position[0], position[1] + size[1] / 2, position[2]]} rotation={rotation}>
      <RoundedBox args={size} radius={Math.min(radius, size[1] / 2)} smoothness={3} castShadow={shadows} receiveShadow={shadows}>
        {mirrored
          ? <meshLambertMaterial color={color} transparent opacity={k} />
          : <meshStandardMaterial color={color} roughness={0.4} metalness={0} envMapIntensity={0.8} />}
        {edge ? <Edges lineWidth={1} color={edge} transparent opacity={0.6 * k} renderOrder={mirrored ? -2 : 1} /> : null}
      </RoundedBox>
    </group>
  );
};
export const Plinth = Podium;

export type PillarProps = { position: V3; size?: V3; color?: string; radius?: number };
/** 立柱：细高的圆角盒子（舞台两侧的结构感），position 是底面中心 */
export const Pillar: React.FC<PillarProps> = ({ position, size = [0.35, 7, 0.35], color = PAL.podium, radius = 0.06 }) => (
  <Podium position={position} size={size} radius={radius} color={color} />
);

// ---------- 时间轴 ----------
export type TimelineSpec = { position: V3; count: number; gap?: number };
/** 时间轴各节点的世界坐标（给 DOM 层投影标签用） */
export function timelineNodes({ position, count, gap = 2.4 }: TimelineSpec): V3[] {
  const len = (count - 1) * gap;
  return Array.from({ length: count }, (_, i) => [position[0] - len / 2 + i * gap, position[1], position[2]] as V3);
}
export type Timeline3DProps = TimelineSpec & {
  /** 0~1：从左到右点亮（横杆亮段跟着长，节点依次亮起） */
  progress: number;
  radius?: number;
  color?: string;
  /** 亮起的颜色，默认强调色 */
  accent?: string;
};
/**
 * 时间轴：一排节点沿 x 排开，横杆连起来；progress 0→1 时亮段从左向右长、节点逐个点亮。
 * 网格数 = 2 + count（count ≤ 7）。
 */
export const Timeline3D: React.FC<Timeline3DProps> = ({ position, count, gap = 2.4, progress, radius = 0.16, color = "#1b2030", accent }) => {
  const { mirrored, k, shadows } = useMirror();
  const ctxAccent = useStageCtx().accent;
  const acc = accent ?? ctxAccent;
  const nodes = timelineNodes({ position, count, gap });
  const len = (count - 1) * gap;
  const p = clamp(progress);
  const sphere = useMemo(() => new THREE.SphereGeometry(1, 20, 14), []);
  return (
    <group>
      <mesh position={position} castShadow={shadows}>
        <boxGeometry args={[len + radius * 2, 0.05, 0.05]} />
        {mirrored ? <meshLambertMaterial color={color} transparent opacity={k} /> : <meshStandardMaterial color={color} roughness={0.5} />}
      </mesh>
      {p > 0 ? (
        <mesh position={[position[0] - len / 2 + (len * p) / 2, position[1], position[2] + 0.001]} scale={[len * p, 1, 1]}>
          <boxGeometry args={[1, 0.07, 0.07]} />
          {mirrored ? <meshBasicMaterial color={acc} transparent opacity={k} /> : <meshStandardMaterial color={acc} emissive={acc} emissiveIntensity={1.4} roughness={0.3} />}
        </mesh>
      ) : null}
      {nodes.map((n, i) => {
        const lit = clamp((p * (count - 1) - i) * 2 + 1); // 亮段到达节点前半格开始亮
        return (
          <mesh key={i} position={n} geometry={sphere} scale={radius * (1 + 0.35 * lit)} castShadow={shadows}>
            {mirrored
              ? <meshBasicMaterial color={mix(color, acc, 0.3 + 0.7 * lit)} transparent opacity={k} />
              : <meshStandardMaterial color={mix(color, acc, lit)} emissive={acc} emissiveIntensity={1.6 * lit} roughness={0.3} />}
          </mesh>
        );
      })}
    </group>
  );
};
