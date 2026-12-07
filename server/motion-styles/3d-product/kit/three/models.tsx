// 参数化产品模型。每个：基座在 y=0、居中；接受 color / finish / explode(0~1，沿一条轴分解) /
// screen（截图路径）/ label（Logo 路径）/ edges；导出 anchors（局部坐标，给 Callout 投影）。
// 材质只用 MeshStandardMaterial（metalness 0 或 1，靠环境贴图出质感）；每个模型 ≤ 10 个网格。
import React, { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { Edges, RoundedBox } from "@react-three/drei";
import type { ThreeElements } from "@react-three/fiber";
import { mix, useAccent } from "../theme";
import { useGradientTexture, useImageTexture } from "./texture";
import type { V3 } from "./camera";

export type Finish = "matte" | "metal" | "glass";
export type ModelProps = Omit<ThreeElements["group"], "children"> & {
  /** 机身颜色 */
  color?: string;
  /** 材质：哑光 / 金属 / 玻璃（半透明） */
  finish?: Finish;
  /** 0~1 爆炸分解：零件沿一条轴分开（手机、卡沿 z；盒、瓶、笔记本、芯片沿 y；机柜沿 z 向前） */
  explode?: number;
  /** 屏幕内容（public/ 下的截图路径）；不传用强调色渐变壁纸 */
  screen?: string;
  /** 标签 / Logo 贴图（public/ 下的图片路径），盒、瓶、卡、机柜用 */
  label?: string;
  /** 描一道细边（科技感） */
  edges?: boolean;
};
export type Anchors = Record<string, V3>;

const EX = 0.9; // 分解距离（世界单位）× 零件系数
/** 机身材质：三种 finish 的标准参数 */
export const useBodyMaterial = (color: string, finish: Finish = "matte") =>
  useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color });
    if (finish === "metal") { m.metalness = 1; m.roughness = 0.3; m.envMapIntensity = 1.6; }
    else if (finish === "glass") { m.metalness = 0; m.roughness = 0.08; m.transparent = true; m.opacity = 0.42; m.depthWrite = false; m.envMapIntensity = 1.4; }
    else { m.metalness = 0; m.roughness = 0.5; }
    return m;
  }, [color, finish]);
const useDark = (c = "#0b0d13", r = 0.35) => useMemo(() => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 }), [c, r]);
const useMetal = (c = "#c9ccd4", r = 0.3) => useMemo(() => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 1, envMapIntensity: 1.6 }), [c, r]);

/** 屏幕材质：黑底 + 发光贴图（toneMapped 关，保真色），环境反射一点点 */
const Screen: React.FC<{ src?: string; w: number; h: number; r?: number; pos?: V3; rot?: V3; on?: number }> = ({ src, w, h, r = 0.04, pos = [0, 0, 0], rot = [0, 0, 0], on = 1 }) => {
  const acc = useAccent();
  const img = useImageTexture(src);
  const grad = useGradientTexture([acc, mix(acc, "#101528", 0.5), "#171c30"], 100, 4, 512, Math.round((512 * h) / w));
  const map = img ?? grad;
  return (
    <RoundedBox args={[w, h, 0.004]} radius={r} smoothness={3} position={pos} rotation={rot}>
      <meshStandardMaterial color="#000000" emissive="#ffffff" emissiveMap={map} emissiveIntensity={on} roughness={0.18} metalness={0} toneMapped={false} />
    </RoundedBox>
  );
};
const EdgeLine: React.FC<{ on?: boolean; color?: string }> = ({ on, color }) => on ? <Edges threshold={25} color={color ?? "#9fc4ff"} /> : null;

// ---------- 通用设备：带屏幕的圆角薄板（手机、平板、通用设备都是它） ----------
export type DeviceProps = ModelProps & { w?: number; h?: number; d?: number; bezel?: number; radius?: number; camera?: boolean };
export const DEVICE_ANCHORS = (w: number, h: number, d: number): Anchors => ({ screen: [0, h * 0.55, d / 2 + 0.02], top: [0, h + 0.02, 0], bottom: [0, 0, d / 2], side: [w / 2 + 0.02, h * 0.5, 0], camera: [-w * 0.28, h * 0.84, -d / 2 - 0.02], back: [0, h * 0.5, -d / 2 - 0.02] });
/** 通用圆角设备（默认 1.0 × 1.0 × 0.1），屏幕朝 +z，站在 y=0 */
export const Device: React.FC<DeviceProps> = ({ color = "#2a2f3c", finish = "metal", explode = 0, screen, edges, w = 1.0, h = 1.0, d = 0.1, bezel = 0.06, radius, camera = false, label: _l, ...g }) => {
  const body = useBodyMaterial(color, finish);
  const dark = useDark("#0b0d13", 0.35);
  const lens = useMetal("#1a1f2c", 0.08);
  const e = explode * EX, r = radius ?? Math.min(w, h) * 0.1;
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <group {...g}>
      <group position={[0, h / 2, 0]}>
        <RoundedBox args={[w, h, d]} radius={r} smoothness={4} material={body} castShadow receiveShadow><EdgeLine on={edges} /></RoundedBox>
        <Screen src={screen} w={w - bezel * 2} h={h - bezel * 2} r={Math.max(0.01, r - bezel)} pos={[0, 0, d / 2 - 0.001 + e]} />
        {camera ? (
          <group position={[-w * 0.26, h * 0.34, -d / 2 - e * 0.8]}>
            <RoundedBox args={[w * 0.38, w * 0.38, 0.03]} radius={0.06} smoothness={3} material={dark} castShadow />
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[-w * 0.08, w * 0.08, -0.022]} material={lens}><cylinderGeometry args={[w * 0.085, w * 0.085, 0.02, 24]} /></mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[w * 0.08, -w * 0.08, -0.022]} material={lens}><cylinderGeometry args={[w * 0.085, w * 0.085, 0.02, 24]} /></mesh>
          </group>
        ) : null}
      </group>
    </group>
  );
};

/** 手机：0.72 × 1.5 × 0.08，带后置双摄、侧键。分解沿 z（屏幕向前、摄像头向后） */
export const PHONE = { w: 0.72, h: 1.5, d: 0.08 } as const;
export const PHONE_ANCHORS: Anchors = { ...DEVICE_ANCHORS(PHONE.w, PHONE.h, PHONE.d), button: [PHONE.w / 2 + 0.02, PHONE.h * 0.62, 0], port: [0, -0.02, 0] };
// nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
export const Phone: React.FC<ModelProps> = (p) => <Device w={PHONE.w} h={PHONE.h} d={PHONE.d} bezel={0.035} radius={0.07} camera finish="metal" color="#2a2f3c" {...p} />;

/** 平板：1.6 × 2.2 × 0.06，单摄，分解沿 z */
export const TABLET = { w: 1.6, h: 2.2, d: 0.06 } as const;
export const TABLET_ANCHORS: Anchors = DEVICE_ANCHORS(TABLET.w, TABLET.h, TABLET.d);
// nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
export const Tablet: React.FC<ModelProps> = (p) => <Device w={TABLET.w} h={TABLET.h} d={TABLET.d} bezel={0.08} radius={0.12} finish="metal" color="#3a3f4c" {...p} />;

// ---------- 笔记本 ----------
export type LaptopProps = ModelProps & { /** 开合 0~1（1 = 开到 105°） */ open?: number };
export const LAPTOP_ANCHORS: Anchors = { screen: [0, 1.05, -0.65], trackpad: [0, 0.09, 0.45], keyboard: [0, 0.09, 0.0], hinge: [0, 0.08, -0.78], port: [-1.22, 0.04, 0.2], lid: [0, 1.7, -0.95] };
/** 笔记本：底座 2.4 × 1.6，屏幕铰链在后缘。分解沿 y（屏幕盖抬起、键盘面抬起） */
export const Laptop: React.FC<LaptopProps> = ({ color = "#9aa0ab", finish = "metal", explode = 0, screen, edges, open = 1, label: _l, ...g }) => {
  const body = useBodyMaterial(color, finish);
  const deck = useDark("#2a2f3a", 0.7);
  const e = explode * EX;
  const ang = ((90 - 105 * open) * Math.PI) / 180; // 盖子沿 +y 立起；+90° 是合上，开到 105° 时 = -15°
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <group {...g}>
      <RoundedBox args={[2.4, 0.08, 1.6]} radius={0.035} smoothness={3} position={[0, 0.04, 0]} material={body} castShadow receiveShadow><EdgeLine on={edges} /></RoundedBox>
      <group position={[0, 0.08 + e * 0.6, 0]}>
        <RoundedBox args={[2.1, 0.012, 0.85]} radius={0.004} smoothness={1} position={[0, 0.006, -0.22]} material={deck} />
        <RoundedBox args={[0.7, 0.008, 0.42]} radius={0.003} smoothness={1} position={[0, 0.004, 0.5]} material={deck} />
      </group>
      <group position={[0, 0.08 + e * 1.4, -0.78]} rotation={[ang, 0, 0]}>
        <RoundedBox args={[2.4, 1.55, 0.05]} radius={0.035} smoothness={3} position={[0, 0.775, -0.025]} material={body} castShadow><EdgeLine on={edges} /></RoundedBox>
        <Screen src={screen} w={2.24} h={1.4} r={0.02} pos={[0, 0.775, 0.006]} />
      </group>
    </group>
  );
};

// ---------- 手表 ----------
export const WATCH_ANCHORS: Anchors = { screen: [0, 0.75, 0.14], crown: [0.46, 0.8, 0], band: [0, 1.5, 0], sensor: [0, 0.75, -0.14] };
/** 手表：表壳 0.8 × 0.95，表冠在右，上下两段表带。站立朝 +z。分解沿 z */
export const Watch: React.FC<ModelProps> = ({ color = "#2a2f3c", finish = "metal", explode = 0, screen, edges, label: _l, ...g }) => {
  const body = useBodyMaterial(color, finish);
  const band = useDark("#1c2130", 0.75);
  const e = explode * EX;
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <group {...g}>
      <group position={[0, 0.75, 0]}>
        <RoundedBox args={[0.8, 0.95, 0.22]} radius={0.2} smoothness={4} material={body} castShadow><EdgeLine on={edges} /></RoundedBox>
        <Screen src={screen} w={0.68} h={0.82} r={0.16} pos={[0, 0, 0.11 + e]} />
        <mesh position={[0.44, 0.1, 0]} rotation={[0, 0, Math.PI / 2]} material={body}><cylinderGeometry args={[0.06, 0.06, 0.08, 20]} /></mesh>
        <RoundedBox args={[0.5, 0.9, 0.07]} radius={0.03} smoothness={2} position={[0, 0.9 + e * 0.5, -0.02]} material={band} castShadow />
        <RoundedBox args={[0.5, 0.75, 0.07]} radius={0.03} smoothness={2} position={[0, -0.83 - e * 0.5, -0.02]} material={band} castShadow />
      </group>
    </group>
  );
};

// ---------- 包装盒 ----------
export type BoxProps = ModelProps & { w?: number; h?: number; d?: number };
export const BOX_ANCHORS: Anchors = { lid: [0, 1.26, 0], front: [0, 0.6, 0.62], side: [0.62, 0.6, 0], corner: [0.6, 1.2, 0.6], label: [0, 0.75, 0.62] };
/** 包装盒：1.2 × 1.2 × 1.2，盒盖独立。label 贴在正面（不传则正面一道强调色带）。分解沿 y（盖子升起） */
export const Box: React.FC<BoxProps> = ({ color = "#e9e6df", finish = "matte", explode = 0, label, edges, w = 1.2, h = 1.2, d = 1.2, screen: _s, ...g }) => {
  const body = useBodyMaterial(color, finish);
  const acc = useAccent();
  const img = useImageTexture(label);
  const band = useMemo(() => new THREE.MeshStandardMaterial({ color: acc, roughness: 0.6, metalness: 0 }), [acc]);
  const lidH = h * 0.18, e = explode * EX;
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <group {...g}>
      <RoundedBox args={[w, h - lidH, d]} radius={0.025} smoothness={3} position={[0, (h - lidH) / 2, 0]} material={body} castShadow receiveShadow><EdgeLine on={edges} /></RoundedBox>
      <RoundedBox args={[w * 1.03, lidH, d * 1.03]} radius={0.025} smoothness={3} position={[0, h - lidH / 2 + e * 1.2, 0]} material={body} castShadow><EdgeLine on={edges} /></RoundedBox>
      {img ? (
        <mesh position={[0, (h - lidH) * 0.55, d / 2 + 0.003]}><planeGeometry args={[w * 0.6, w * 0.6]} /><meshStandardMaterial map={img} roughness={0.6} metalness={0} transparent /></mesh>
      ) : (
        <mesh position={[0, (h - lidH) * 0.5, d / 2 + 0.003]} material={band}><planeGeometry args={[w * 0.98, h * 0.12]} /></mesh>
      )}
    </group>
  );
};

// ---------- 瓶子 ----------
export const BOTTLE_ANCHORS: Anchors = { cap: [0, 1.86, 0], neck: [0, 1.45, 0.14], label: [0, 0.7, 0.32], base: [0, 0.05, 0.3], shoulder: [0, 1.2, 0.26] };
/** 瓶子：高 1.9，车削瓶身 + 瓶盖 + 标签带（label 贴图或强调色）。finish="glass" 时半透明。分解沿 y（盖子升起） */
export const Bottle: React.FC<ModelProps> = ({ color = "#2d6a8f", finish = "glass", explode = 0, label, edges, screen: _s, ...g }) => {
  const body = useBodyMaterial(color, finish);
  const cap = useMetal("#d8d9de", 0.25);
  const acc = useAccent();
  const img = useImageTexture(label);
  const lab = useMemo(() => new THREE.MeshStandardMaterial({ color: img ? "#ffffff" : acc, map: img ?? null, roughness: 0.55, metalness: 0 }), [acc, img]);
  const geo = useMemo(() => {
    const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(0.28, 0), new THREE.Vector2(0.31, 0.06), new THREE.Vector2(0.31, 1.05), new THREE.Vector2(0.26, 1.25), new THREE.Vector2(0.13, 1.42), new THREE.Vector2(0.12, 1.7), new THREE.Vector2(0, 1.7)];
    return new THREE.LatheGeometry(pts, 40);
  }, []);
  const e = explode * EX;
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <group {...g}>
      <mesh geometry={geo} material={body} castShadow receiveShadow><EdgeLine on={edges} /></mesh>
      <mesh position={[0, 1.78 + e, 0]} material={cap} castShadow><cylinderGeometry args={[0.145, 0.14, 0.2, 32]} /></mesh>
      <mesh position={[0, 0.62, 0]} material={lab}><cylinderGeometry args={[0.318, 0.318, 0.5, 40, 1, true]} /></mesh>
    </group>
  );
};

// ---------- 卡（银行卡 / 门卡） ----------
export const CARD_ANCHORS: Anchors = { chip: [-0.5, 0.62, 0.03], number: [0, 0.3, 0.03], logo: [0.6, 0.2, 0.03], stripe: [0, 0.9, 0.03], edge: [0.86, 0.5, 0] };
/** 卡：1.7 × 1.07 × 0.03，芯片 + 顶部色带（label 贴图或强调色），站在长边上朝 +z。分解沿 z */
export const Card: React.FC<ModelProps> = ({ color = "#1d2433", finish = "matte", explode = 0, label, edges, screen: _s, ...g }) => {
  const body = useBodyMaterial(color, finish);
  const chip = useMetal("#d4b36a", 0.35);
  const acc = useAccent();
  const img = useImageTexture(label);
  const stripe = useMemo(() => new THREE.MeshStandardMaterial({ color: img ? "#ffffff" : acc, map: img ?? null, roughness: 0.5, metalness: 0, transparent: !!img }), [acc, img]);
  const e = explode * EX;
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <group {...g}>
      <group position={[0, 0.535, 0]}>
        <RoundedBox args={[1.7, 1.07, 0.03]} radius={0.06} smoothness={3} material={body} castShadow receiveShadow><EdgeLine on={edges} /></RoundedBox>
        <RoundedBox args={[0.26, 0.2, 0.012]} radius={0.03} smoothness={2} position={[-0.5, 0.09, 0.02 + e]} material={chip} />
        <mesh position={[img ? 0.45 : 0, img ? 0.3 : 0.4, 0.017 + e * 0.6]} material={stripe}><planeGeometry args={img ? [0.5, 0.3] : [1.7, 0.14]} /></mesh>
      </group>
    </group>
  );
};

// ---------- 机柜单元（1U 服务器） ----------
export const SERVER_ANCHORS: Anchors = { led: [-1.9, 0.3, 1.32], bay: [0.6, 0.22, 1.32], handle: [2.05, 0.22, 1.32], rear: [0, 0.22, -1.32], top: [0, 0.46, 0] };
/** 1U 服务器：4.4 × 0.45 × 2.6，前面板 4 个硬盘位 + 状态灯条（强调色自发光）。分解沿 z（前面板、硬盘向前抽出） */
export const Server: React.FC<ModelProps> = ({ color = "#2b2f38", finish = "metal", explode = 0, edges, label: _l, screen: _s, ...g }) => {
  const body = useBodyMaterial(color, finish);
  const bezel = useDark("#15181f", 0.5);
  const bay = useMetal("#3a3f4a", 0.45);
  const acc = useAccent();
  const led = useMemo(() => new THREE.MeshStandardMaterial({ color: acc, emissive: acc, emissiveIntensity: 1.6, roughness: 0.4, metalness: 0, toneMapped: false }), [acc]);
  const e = explode * EX;
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <group {...g}>
      <RoundedBox args={[4.4, 0.45, 2.6]} radius={0.02} smoothness={2} position={[0, 0.225, 0]} material={body} castShadow receiveShadow><EdgeLine on={edges} /></RoundedBox>
      <RoundedBox args={[4.4, 0.45, 0.08]} radius={0.015} smoothness={2} position={[0, 0.225, 1.3 + e * 0.8]} material={bezel} castShadow />
      {[0, 1, 2, 3].map((i) => (
        <RoundedBox key={i} args={[0.78, 0.3, 0.06]} radius={0.01} smoothness={2} position={[-0.6 + i * 0.86, 0.22, 1.36 + e * (1.3 + i * 0.25)]} material={bay} castShadow />
      ))}
      <mesh position={[-1.9, 0.3, 1.345 + e * 0.8]} material={led}><boxGeometry args={[0.5, 0.03, 0.01]} /></mesh>
    </group>
  );
};

// ---------- 芯片 ----------
export const CHIP_ANCHORS: Anchors = { die: [0, 0.17, 0], lid: [0, 0.22, 0], pins: [0.62, 0.02, 0.3], substrate: [0.5, 0.06, 0.5], mark: [-0.45, 0.085, 0.45] };
/** 芯片：1.2 × 1.2 基板 + 裸片 + 金属盖，四边各 12 根引脚（一个 InstancedMesh）。分解沿 y（盖、裸片、基板分层） */
export const Chip: React.FC<ModelProps> = ({ color = "#1f3a2e", finish = "matte", explode = 0, edges, label: _l, screen: _s, ...g }) => {
  const body = useBodyMaterial(color, finish);
  const die = useMetal("#8e97a8", 0.2);
  const lid = useMetal("#b7bcc6", 0.35);
  const pinMat = useMetal("#cfd3da", 0.3);
  const pins = useRef<THREE.InstancedMesh>(null!);
  const n = 12, N = n * 4;
  useLayoutEffect(() => {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3();
    const qz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    for (let i = 0; i < N; i++) {
      const side = Math.floor(i / n), k = i % n, t = -0.5 + (k + 0.5) / n;
      const along = t * 1.1;
      if (side < 2) { p.set(along, 0.02, side === 0 ? 0.66 : -0.66); q.identity(); }
      else { p.set(side === 2 ? 0.66 : -0.66, 0.02, along); q.copy(qz); }
      m.compose(p, q, s);
      pins.current.setMatrixAt(i, m);
    }
    pins.current.instanceMatrix.needsUpdate = true;
  }, [N, n]);
  const e = explode * EX;
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <group {...g}>
      <RoundedBox args={[1.2, 0.08, 1.2]} radius={0.01} smoothness={2} position={[0, 0.04, 0]} material={body} castShadow receiveShadow><EdgeLine on={edges} /></RoundedBox>
      <instancedMesh ref={pins} args={[undefined, undefined, N]} material={pinMat}><boxGeometry args={[0.05, 0.04, 0.14]} /></instancedMesh>
      <RoundedBox args={[0.6, 0.06, 0.6]} radius={0.005} smoothness={1} position={[0, 0.11 + e * 0.6, 0]} material={die} castShadow />
      <RoundedBox args={[0.9, 0.05, 0.9]} radius={0.01} smoothness={2} position={[0, 0.17 + e * 1.3, 0]} material={lid} castShadow><EdgeLine on={edges} /></RoundedBox>
    </group>
  );
};

/** 所有模型的锚点表（局部坐标），Callout 用：project3D(ANCHORS.phone.camera, cam, W, H, xf) */
export const ANCHORS = { device: DEVICE_ANCHORS(1, 1, 0.1), phone: PHONE_ANCHORS, tablet: TABLET_ANCHORS, laptop: LAPTOP_ANCHORS, watch: WATCH_ANCHORS, box: BOX_ANCHORS, bottle: BOTTLE_ANCHORS, card: CARD_ANCHORS, server: SERVER_ANCHORS, chip: CHIP_ANCHORS } as const;

/** 转台：整组绕 y 转（度），加一点俯仰倾斜（度） */
export const Turntable: React.FC<{ deg: number; tiltDeg?: number; children?: React.ReactNode } & Omit<ThreeElements["group"], "children">> = ({ deg, tiltDeg = 0, children, ...g }) => (
  // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
  <group {...g} rotation={[(tiltDeg * Math.PI) / 180, (deg * Math.PI) / 180, 0]}>{children}</group>
);

/** 分解后的锚点：沿 axis（0 x / 1 y / 2 z）按零件系数 k 偏移（系数见 kit/SKILL.md 各模型的"分解"一栏） */
export const exploded = (a: V3, explode: number, axis: 0 | 1 | 2, k: number): V3 => {
  const out: V3 = [a[0], a[1], a[2]];
  out[axis] += explode * EX * k;
  return out;
};
