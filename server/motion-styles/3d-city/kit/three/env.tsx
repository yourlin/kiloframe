// 舞台：CSS 夜空背景 + ThreeCanvas（dpr 1、不开抗锯齿、alpha 透明）+ RoomEnvironment 程序环境贴图 + 两盏方向光 + 雾。
// 后处理（Bloom/DoF/SMAA/Vignette/Noise）单独在 <CityEffects> 里，按需加在 children 的最后一个。
//
// 坑 1——合成器必须在 useMemo 里同步建好，渲染时再手动 advance() 一次：
//   Remotion 的 ThreeCanvas 用 frameloop="never"，每一帧只 advance() 一次。@react-three/postprocessing 的
//   <EffectComposer> 是在 useEffect + setState 里才真正创建合成器的，这一轮 advance() 早跑完了，首帧什么都不画
//   （截图在合成器出现之前就拍了）。这里反过来：composer 在 useMemo 里就地 new 好、useFrame(priority 1) 里
//   `composer.render(delta)`，再用一个 useEffect 在 mount 后 `advance(performance.now())` 补一帧，保证这一帧真的
//   经过了合成器再被截图。
// 坑 2——uniforms 要用 `new THREE.ShaderMaterial(...)` 建一次、按帧改 `.value`，不要在 JSX 里写 `uniforms={{...}}`：
//   JSX 每次渲染都会创建新的 uniforms 对象，three.js 靠引用判断要不要重新绑定，引用变了 GPU 侧就再也追不上。
import React, { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { AbsoluteFill } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import { useFrame, useThree } from "@react-three/fiber";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  BlendFunction, BloomEffect, DepthOfFieldEffect, type Effect, EdgeDetectionMode, EffectComposer, EffectPass, KernelSize,
  NoiseEffect, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode, VignetteEffect,
} from "postprocessing";
import { PAL, useStage } from "../theme";
import { CAM_FAR, CAM_NEAR, CameraState, applyCamera } from "./camera";

/** 整片垫底色（Root 用；也是雾和画布 alpha 透出的颜色） */
export const BACKDROP = PAL.bg;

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

const CameraRig: React.FC<{ cam: CameraState }> = ({ cam }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const size = useThree((s) => s.size);
  const [px, py, pz] = cam.position, [tx, ty, tz] = cam.target;
  useLayoutEffect(() => {
    applyCamera(camera, cam, size.width / size.height);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, size.width, size.height, px, py, pz, tx, ty, tz, cam.fov, cam.roll]);
  return null;
};

const Lights: React.FC<{ warmIntensity: number; shadows: boolean }> = ({ warmIntensity, shadows }) => (
  <>
    <hemisphereLight args={[PAL.windowCool, "#05060a", 0.55]} />
    <directionalLight
      color="#8fa6e0" intensity={0.95} position={[-220, 320, -140]} castShadow={shadows}
      shadow-mapSize={[1024, 1024]} shadow-camera-left={-240} shadow-camera-right={240} shadow-camera-top={240} shadow-camera-bottom={-240}
      shadow-camera-near={1} shadow-camera-far={760} shadow-bias={-0.0004} shadow-normalBias={0.03}
    />
    <directionalLight color={PAL.windowWarm} intensity={warmIntensity} position={[180, 120, 220]} />
  </>
);

export type CityStageProps = {
  /** 相机（每帧算出来的 CameraState；DOM 层投影用同一个对象） */
  camera: CameraState;
  fogNear?: number;
  fogFar?: number;
  /** 主光阴影（默认开；追车镜一般关掉省成本，俯视镜建议开） */
  shadows?: boolean;
  /** 环境贴图强度（车漆、玻璃塔的反光），默认 0.18——RoomEnvironment 本身很亮，调太高地面/立面会被环境漫反射和高光糊成一片白 */
  envIntensity?: number;
  /** 暖色侧光强度，默认 0.3 */
  warmIntensity?: number;
  /** 3D 内容：CityGround、CityBuildings、CityLamps、RouteTube/RouteRibbon、Vehicle、Traffic、Dust…… */
  children?: React.ReactNode;
};
/** 舞台：CSS 夜空背景 + ThreeCanvas；children 是 3D 内容，文字在它外面的 DOM 层。 */
export const CityStage: React.FC<CityStageProps> = ({ camera, fogNear = 140, fogFar = 900, shadows = true, envIntensity = 0.18, warmIntensity = 0.3, children }) => {
  const { W, H } = useStage();
  const bg = `radial-gradient(ellipse 85% 55% at 50% 78%, ${PAL.bgLift} 0%, ${PAL.bg} 62%), ${PAL.bg}`;
  return (
    <AbsoluteFill style={{ background: bg }}>
      <ThreeCanvas
        width={W} height={H} dpr={1} flat={false} linear={false}
        gl={{ antialias: false, alpha: true, powerPreference: "high-performance", stencil: false }}
        shadows={shadows ? "percentage" : false}
        camera={{ fov: camera.fov, near: CAM_NEAR, far: CAM_FAR, position: camera.position }}
        style={{ position: "absolute", left: 0, top: 0 }}
      >
        <Env intensity={envIntensity} />
        <CameraRig cam={camera} />
        <fog attach="fog" args={[BACKDROP, fogNear, fogFar]} />
        <Lights warmIntensity={warmIntensity} shadows={shadows} />
        {children}
      </ThreeCanvas>
    </AbsoluteFill>
  );
};

// ---------------- 后处理 ----------------
export type CityEffectsProps = {
  /** Bloom（窗、路灯、路线发光），默认开 */
  bloom?: boolean;
  /** 景深（焦点清楚、远近虚化），默认关（追车镜不需要；俯视定场可以开） */
  dof?: boolean;
  /** 焦点距离 / 范围（世界单位），dof 开时用 */
  focusDistance?: number;
  focusRange?: number;
  bokehScale?: number;
  vignette?: boolean;
  /** 胶片颗粒强度 0~1，默认 0.08 */
  grain?: number;
  /** 抗锯齿（SMAA，放在最后一道），默认开 */
  smaa?: boolean;
};
/**
 * 后处理链：放在 <CityStage> 的 children 最后一项。合成器在 useMemo 里同步建好，SMAA 放最后一道
 * （在已经做过色调映射的图像上做，省掉发光窗、斑马线的锯齿闪烁）。
 */
export const CityEffects: React.FC<CityEffectsProps> = ({ bloom = true, dof = false, focusDistance = 40, focusRange = 24, bokehScale = 2.4, vignette = true, grain = 0.08, smaa = true }) => {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const advance = useThree((s) => s.advance);

  const composer = useMemo(() => {
    gl.toneMapping = THREE.NoToneMapping;
    gl.autoClear = false;
    const c = new EffectComposer(gl, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    c.addPass(new RenderPass(scene, camera));
    const mainEffects: Effect[] = [];
    if (dof) mainEffects.push(new DepthOfFieldEffect(camera, { focusDistance, focusRange, bokehScale }));
    if (bloom) mainEffects.push(new BloomEffect({ luminanceThreshold: 0.86, luminanceSmoothing: 0.35, intensity: 0.9, mipmapBlur: true, radius: 0.72, levels: 7, kernelSize: KernelSize.LARGE }));
    if (vignette) mainEffects.push(new VignetteEffect({ eskil: false, offset: 0.26, darkness: 0.68 }));
    if (grain > 0) { const n = new NoiseEffect({ premultiply: true, blendFunction: BlendFunction.SOFT_LIGHT }); n.blendMode.opacity.value = grain; mainEffects.push(n); }
    mainEffects.push(new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC }));
    c.addPass(new EffectPass(camera, ...mainEffects));
    if (smaa) c.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH, edgeDetectionMode: EdgeDetectionMode.COLOR })));
    return c;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);

  useEffect(() => { composer.setSize(size.width, size.height); }, [composer, size.width, size.height]);
  useFrame((_, delta) => { composer.render(delta); }, 1);
  useEffect(() => { advance(performance.now()); }, [advance, composer]);
  useEffect(() => () => composer.dispose(), [composer]);
  return null;
};
