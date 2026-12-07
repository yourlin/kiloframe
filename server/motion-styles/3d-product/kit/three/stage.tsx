// 舞台：<ProductShot> 是镜头外壳（CSS 渐变棚 + 上下文），<ProductStage> 是里面的 WebGL 画布
// （相机、三点光 + 轮廓光、程序环境贴图、可选无缝背景、接触阴影）。Agent 只往 ProductStage 里放模型。
import React, { useLayoutEffect, useMemo } from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { Backdrop, PerspectiveCamera } from "@react-three/drei";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { ACCENT, FONT, LIGHT, PAL, ShotContext, type Variant, mix, rgba, useShot } from "../theme";
import { camQuat, type CameraState } from "./camera";
import { ContactShadow } from "./shadow";

export type ProductShotProps = {
  /** 棚：深色渐变（默认）或白色无缝 */
  variant?: Variant;
  /** 唯一强调色（标注、芯片、字幕说话点、屏幕默认壁纸） */
  accent?: string;
  /** 这一帧的相机（orbitCam / cameraKeys / HERO…） */
  camera: CameraState;
  /** 产品背后的强调色柔光强度 0~1（深色棚），默认 0.5 */
  glow?: number;
  children?: React.ReactNode;
};
/** 镜头外壳：CSS 渐变摄影棚 + 字体 + 上下文（variant / accent / camera）。里面放 <ProductStage>，再放 DOM 层标注和字幕 */
export const ProductShot: React.FC<ProductShotProps> = ({ variant = "dark", accent = ACCENT, camera, glow = 0.5, children }) => {
  const p = PAL[variant];
  const bg = variant === "dark"
    ? `radial-gradient(ellipse 60% 55% at 50% 40%, ${rgba(accent, 0.16 * glow)} 0%, transparent 70%), radial-gradient(ellipse 80% 70% at 50% 45%, ${p.bg2} 0%, ${p.bg1} 50%, ${p.bg0} 100%)`
    : `radial-gradient(ellipse 85% 75% at 50% 42%, ${p.bg2} 0%, ${p.bg1} 55%, ${p.bg0} 100%)`;
  const ctx = useMemo(() => ({ variant, accent, camera }), [variant, accent, camera]);
  return (
    <ShotContext.Provider value={ctx}>
      <AbsoluteFill style={{ background: bg, fontFamily: FONT, color: p.text }}>{children}</AbsoluteFill>
    </ShotContext.Provider>
  );
};

/** 深色棚的地面光池：一块带径向渐隐的暗地面，让接触阴影和投影有地方落（1 个网格） */
const FloorPool: React.FC<{ color: string; shadows: boolean; r?: number }> = ({ color, shadows, r = 6 }) => {
  const alpha = useMemo(() => {
    const c = document.createElement("canvas"); c.width = c.height = 256;
    const g = c.getContext("2d")!;
    const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.35, "#c0c0c0"); gr.addColorStop(0.7, "#404040"); gr.addColorStop(1, "#000000");
    g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(c);
  }, []);
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.003, 0]} receiveShadow={shadows} renderOrder={-2}>
      <planeGeometry args={[r * 2, r * 2]} />
      <meshStandardMaterial color={color} roughness={0.95} metalness={0} transparent alphaMap={alpha} depthWrite={false} />
    </mesh>
  );
};

/** 程序环境贴图：RoomEnvironment → PMREM 一次，给 scene.environment（金属、玻璃的反射全靠它，不联网） */
const Env: React.FC<{ intensity: number }> = ({ intensity }) => {
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene);
  const env = useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const t = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    return t;
  }, [gl]);
  useLayoutEffect(() => { scene.environment = env; scene.environmentIntensity = intensity; }, [scene, env, intensity]);
  return null;
};

export type ProductStageProps = {
  /** 不传就用 <ProductShot camera> 的 */
  camera?: CameraState;
  variant?: Variant;
  accent?: string;
  /** 开主光阴影贴图（1024，只在有 backdrop 时看得见；+30% 成本） */
  shadows?: boolean;
  /** 3D 无缝背景（地面 + 弧形背墙）：白棚默认开，深色棚默认关（靠 CSS 渐变 + 接触阴影） */
  backdrop?: boolean;
  /** 地面 / 无缝背景的颜色，默认按棚取 */
  floorColor?: string;
  /** 接触阴影：默认开；物体运动时它每帧都重算，不用管 */
  contact?: boolean;
  /** 接触阴影的半径（世界单位），默认 5 */
  contactScale?: number;
  /** 阴影不透明度，默认 深 0.75 / 白 0.45 */
  contactOpacity?: number;
  children?: React.ReactNode;
};
/**
 * WebGL 画布：dpr 1、关抗锯齿（SwiftShader 下太贵，靠圆角和柔影补）、ACES、sRGB。
 * 相机 = 上下文里的 camera；灯：主光（暖、可投影）+ 补光 + 冷轮廓光 + 弱环境光。
 */
export const ProductStage: React.FC<ProductStageProps> = ({ camera, variant, accent, shadows = false, backdrop, floorColor, contact = true, contactScale = 5, contactOpacity, children }) => {
  const { width, height } = useVideoConfig();
  const shot = useShot();
  const v = variant ?? shot.variant, cam = camera ?? shot.camera, acc = accent ?? shot.accent;
  const dark = v === "dark";
  const bd = backdrop ?? !dark;
  const p = PAL[v];
  const inner = useMemo(() => ({ variant: v, accent: acc, camera: cam }), [v, acc, cam]);
  return (
    <ShotContext.Provider value={inner}>
      <ThreeCanvas width={width} height={height} dpr={1} shadows={shadows} flat={false} gl={{ antialias: false, powerPreference: "high-performance", alpha: true }} style={{ position: "absolute", inset: 0 }}>
        <PerspectiveCamera makeDefault position={cam.position} quaternion={camQuat(cam)} fov={cam.fov} near={0.1} far={80} />
        <Env intensity={dark ? 0.85 : 0.75} />
        <ambientLight intensity={dark ? 0.3 : 0.45} color={dark ? "#9fb3d9" : "#ffffff"} />
        {/* 主光：右前上，微暖，唯一投影的灯；视锥紧包主体 */}
        <directionalLight position={[3.5, 5.5, 4]} intensity={dark ? 2.2 : 1.6} color={LIGHT.key} castShadow={shadows}
          shadow-mapSize={[1024, 1024]} shadow-camera-left={-3.5} shadow-camera-right={3.5} shadow-camera-top={3.5} shadow-camera-bottom={-3.5} shadow-camera-near={1} shadow-camera-far={16} shadow-bias={-0.0004} shadow-normalBias={0.03} />
        {/* 补光：左前，约主光一半，无阴影 */}
        <directionalLight position={[-4.5, 2.5, 3]} intensity={dark ? 0.7 : 0.6} color={LIGHT.fill} />
        {/* 轮廓光：左后上，冷色，勾出边缘 */}
        <directionalLight position={[-2.5, 4, -5]} intensity={dark ? 2.0 : 0.8} color={LIGHT.rim} />
        {!bd && dark ? <FloorPool color={floorColor ?? mix(p.bg1, p.bg2, 0.6)} shadows={shadows} /> : null}
        {bd ? (
          <Backdrop floor={1.6} segments={24} scale={[36, 12, 10]} position={[0, -0.002, -3]} receiveShadow={shadows}>
            <meshStandardMaterial color={floorColor ?? p.floor} roughness={1} metalness={0} />
          </Backdrop>
        ) : null}
        {contact ? <ContactShadow size={contactScale} far={2.5} opacity={contactOpacity ?? (dark ? 0.8 : 0.5)} color={p.shadow} /> : null}
        {children}
      </ThreeCanvas>
    </ShotContext.Provider>
  );
};
