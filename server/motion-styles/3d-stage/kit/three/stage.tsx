// 舞台：CSS 背景 + ThreeCanvas（dpr 1、不开抗锯齿、ACES、sRGB）+ RoomEnvironment 程序环境贴图 + 三盏灯 + 地面（假反射：镜像副本 + 渐隐）。
// 一切按帧：相机由 CameraState 每帧写进去（没有 useFrame），没有任何墙钟。
import React, { createContext, useContext, useLayoutEffect, useMemo } from "react";
import { AbsoluteFill } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { GradientTexture, GradientType } from "@react-three/drei";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { AccentContext, FONT, PAL, rgba, useAccent, useStage } from "../theme";
import { CAM_FAR, CAM_NEAR, CameraState, applyCamera } from "./camera";

/** 整片转场时垫在最底下的底色（Root 用；也是雾和地面远处的颜色） */
export const BACKDROP = "#06070b";

// ---------- 画布内的上下文：当前相机、强调色、是否在镜像副本里 ----------
type StageCtx = { cam: CameraState; accent: string; mirrored: boolean; mirrorOpacity: number; shadows: boolean };
export const StageContext = createContext<StageCtx>({ cam: { position: [0, 3, 12], target: [0, 2, 0], fov: 35 }, accent: "#FFB347", mirrored: false, mirrorOpacity: 0.35, shadows: true });
export const useStageCtx = () => useContext(StageContext);
/** 组件在镜像副本里时：k 是不透明度系数（正本 1），阴影一律关 */
export const useMirror = () => {
  const c = useStageCtx();
  return { mirrored: c.mirrored, k: c.mirrored ? c.mirrorOpacity : 1, shadows: c.shadows && !c.mirrored };
};

// ---------- 镜头外壳（DOM 根）：底色、字体、强调色 ----------
export type StageShotProps = { accent?: string; children?: React.ReactNode };
/** 镜头外壳：垫底色、字体、强调色上下文。里面放 Stage3D（3D 层）、Overlay 组件（DOM 层）、StageCaptions */
export const StageShot: React.FC<StageShotProps> = ({ accent, children }) => {
  const inherited = useAccent();
  return (
    <AccentContext.Provider value={accent ?? inherited}>
      <AbsoluteFill style={{ background: PAL.bg, fontFamily: FONT.ui, color: PAL.text, overflow: "hidden" }}>{children}</AbsoluteFill>
    </AccentContext.Provider>
  );
};

// ---------- 画布内部件 ----------
/** 程序环境贴图：RoomEnvironment → PMREM，一次生成，挂到 scene.environment（零外部文件） */
const Env: React.FC<{ intensity: number }> = ({ intensity }) => {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useLayoutEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = intensity;
    pmrem.dispose();
    return () => { scene.environment = null; env.dispose(); };
  }, [gl, scene, intensity]);
  return null;
};

/** 相机：每帧把 CameraState 写进默认相机（layout effect 在 ThreeCanvas 的 advance 之前跑） */
const CameraRig: React.FC<{ cam: CameraState }> = ({ cam }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const [px, py, pz] = cam.position, [tx, ty, tz] = cam.target;
  useLayoutEffect(() => {
    applyCamera(camera, cam, size.width / size.height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, size.width, size.height, px, py, pz, tx, ty, tz, cam.fov]);
  return null;
};

/** 三盏灯：冷色主光（唯一投影）、暖色强调光（后侧逆光）、弱环境光 */
const Lights: React.FC<{ accent: string; shadows: boolean }> = ({ accent, shadows }) => (
  <>
    <ambientLight intensity={0.45} color="#5a6a96" />
    <directionalLight
      color={PAL.key} intensity={2.4} position={[7, 12, 9]} castShadow={shadows}
      shadow-mapSize={[1024, 1024]} shadow-camera-left={-16} shadow-camera-right={16} shadow-camera-top={16} shadow-camera-bottom={-16}
      shadow-camera-near={1} shadow-camera-far={60} shadow-bias={-0.0004} shadow-normalBias={0.03}
    />
    <directionalLight color={accent} intensity={1.3} position={[-10, 5, -9]} />
  </>
);

export type MirrorProps = { floorY?: number; opacity?: number; children?: React.ReactNode };
/**
 * 假反射：children 画两遍，第二遍关于地面镜像（scale y = −1），不投影不接收阴影、不透明度降到 opacity。
 * 镜像副本在地面之下，透过半透明地面看见（Floor 的径向 alphaMap 让反射只在舞台中心出现、往外渐隐）。
 * Beam / Dust 在副本里自动不画。
 */
export const Mirror: React.FC<MirrorProps> = ({ floorY = 0, opacity = 0.35, children }) => {
  const ctx = useStageCtx();
  const mirrored = useMemo(() => ({ ...ctx, mirrored: true, mirrorOpacity: opacity }), [ctx, opacity]);
  return (
    <>
      {children}
      <group scale={[1, -1, 1]} position-y={2 * floorY}>
        <StageContext.Provider value={mirrored}>{children}</StageContext.Provider>
      </group>
    </>
  );
};

export type FloorProps = {
  /** 地面边长（世界单位），默认 160 */
  size?: number;
  color?: string;
  /** 反射强度 0~1（舞台中心处透出镜像副本的比例），false 不透明 */
  reflection?: number | false;
  /** 反射区半径（世界单位），默认 22：舞台在它里面；外面是不透明地面 */
  radius?: number;
};
/** 带圆洞的大方板（不透明地面）；洞里放半透明的反射盘 */
function holedPlane(size: number, r: number): THREE.ShapeGeometry {
  const sq = new THREE.Shape();
  sq.moveTo(-size / 2, -size / 2); sq.lineTo(size / 2, -size / 2); sq.lineTo(size / 2, size / 2); sq.lineTo(-size / 2, size / 2); sq.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, r, 0, Math.PI * 2, true);
  sq.holes.push(hole);
  return new THREE.ShapeGeometry(sq, 48);
}
/**
 * 地面：大平面、暗色（Lambert，省全屏 PBR 的成本）、接收阴影。
 * 开反射时只有舞台中心一个圆盘是半透明的（径向 alphaMap：中心透出镜像副本、到盘边完全不透明），外面的地面不透明；
 * 深处垫一块同材质底板，透出来的不是 CSS 底色而是同样被打光的地面，接缝看不出来。半透明像素只有盘的面积，不是全屏。
 */
export const Floor: React.FC<FloorProps> = ({ size = 160, color = PAL.floor, reflection = 0.45, radius = 22 }) => {
  const { mirrored } = useMirror();
  const r = reflection === false ? 0 : reflection;
  const ring = useMemo(() => (r > 0 ? holedPlane(size, radius) : null), [size, radius, r > 0]);
  if (mirrored) return null;
  if (r <= 0) {
    return (
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[size, size]} />
        <meshLambertMaterial color={color} />
      </mesh>
    );
  }
  const a = Math.round((1 - r) * 255).toString(16).padStart(2, "0");
  const inner = `#${a}${a}${a}`;
  return (
    <>
      <mesh rotation-x={-Math.PI / 2} geometry={ring!} receiveShadow>
        <meshLambertMaterial color={color} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} receiveShadow renderOrder={-1}>
        <circleGeometry args={[radius, 48]} />
        <meshLambertMaterial color={color} transparent depthWrite>
          <GradientTexture attach="alphaMap" type={GradientType.Radial} stops={[0, 0.4, 1]} colors={[inner, inner, "#ffffff"]} size={256} width={256} outerCircleRadius={128} />
        </meshLambertMaterial>
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={-40}>
        <planeGeometry args={[size * 3, size * 3]} />
        <meshLambertMaterial color={color} />
      </mesh>
    </>
  );
};

// ---------- 舞台 ----------
export type Stage3DProps = {
  /** 相机（每帧算出来的 CameraState；DOM 层投影用同一个对象） */
  camera: CameraState;
  /** 强调色；不传用 StageShot 的 */
  accent?: string;
  /** 地面反射（默认开，0.45）。false 关掉：省约 20% */
  reflection?: boolean | number;
  /** 雾：远处融进底色（默认开） */
  fog?: boolean;
  /** 主光阴影 1024（默认开；+30% 成本） */
  shadows?: boolean;
  /** 不要地面（默认有） */
  floor?: boolean;
  /** 环境贴图强度（金属、玻璃的反光），默认 0.8 */
  envIntensity?: number;
  /** 3D 内容：GlassPanel、LogoWall、Beam、Dust、Podium、Timeline3D…… */
  children?: React.ReactNode;
};
/**
 * 舞台：AbsoluteFill CSS 背景（近黑 + 上中部冷色提亮）+ ThreeCanvas（dpr 1、antialias 关）。
 * children 是 3D 内容；文字、数据卡在它外面的 DOM 层（Overlay.tsx）用同一个 camera 投影贴合。
 */
export const Stage3D: React.FC<Stage3DProps> = ({ camera, accent, reflection = true, fog = true, shadows = true, floor = true, envIntensity = 0.8, children }) => {
  const { W, H } = useStage();
  const inherited = useAccent();
  const acc = accent ?? inherited;
  const refl = reflection === false ? 0 : reflection === true ? 0.45 : reflection;
  const ctx = useMemo<StageCtx>(() => ({ cam: camera, accent: acc, mirrored: false, mirrorOpacity: 0.35, shadows }), [camera, acc, shadows]);
  const bg = `radial-gradient(ellipse 70% 55% at 50% 32%, ${PAL.lift} 0%, ${PAL.bg} 70%), radial-gradient(circle at 80% 10%, ${rgba(PAL.cool, 0.18)} 0%, ${rgba(PAL.cool, 0)} 45%), ${PAL.bg}`;
  return (
    <AbsoluteFill style={{ background: bg }}>
      <ThreeCanvas
        width={W} height={H} dpr={1} flat={false} linear={false}
        gl={{ antialias: false, alpha: true, powerPreference: "high-performance", stencil: false }}
        shadows={shadows ? "percentage" : false}
        camera={{ fov: camera.fov, near: CAM_NEAR, far: CAM_FAR, position: camera.position }}
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <StageContext.Provider value={ctx}>
          <Env intensity={envIntensity} />
          <CameraRig cam={camera} />
          {fog ? <fog attach="fog" args={[BACKDROP, 14, 62]} /> : null}
          <Lights accent={acc} shadows={shadows} />
          {floor ? <Floor reflection={refl > 0 ? refl : false} /> : null}
          {refl > 0 ? <Mirror>{children}</Mirror> : children}
        </StageContext.Provider>
      </ThreeCanvas>
    </AbsoluteFill>
  );
};
