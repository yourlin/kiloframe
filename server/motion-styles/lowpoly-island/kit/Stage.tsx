// 舞台：一个 <ThreeCanvas>（正交相机），里面依次是渐变天空、海面、六边形地块、灯光，再放镜头自己的道具（children）。
// 画布外面叠一层“镜头”：调色（饱和、柔对比）、上下边缘的移轴模糊、暗角。天空和海从第 0 帧就在。
import React, { useMemo } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { applyIso, camBack, DEG, frustumH, IsoCam } from "./camera";
import { IslandContext, IslandCtx } from "./context";
import { hex2w, HexCell } from "./hex";
import { ISLAND_U, SKY_GLSL } from "./materials";
import { clamp01 } from "./motion";
import { makeSeaMaterial, MAX_BLOBS, SEA_U } from "./sea";
import { gradeOf, RGB, SkyState } from "./sky";
import { HexTiles } from "./Tiles";

const setRGB = (c: THREE.Color, v: RGB) => c.setRGB(v[0], v[1], v[2], THREE.SRGBColorSpace);

/** 正交相机同步（渲染时同步，不用 useFrame） */
const CamSync: React.FC<{ cam: IsoCam }> = ({ cam }) => {
  const camera = useThree((s) => s.camera) as THREE.OrthographicCamera & { manual?: boolean };
  const { width, height } = useVideoConfig();
  camera.manual = true;
  applyIso(camera, cam, width, height);
  return null;
};

/** 天空：全屏四边形，最先画，不写深度 */
const SkyDome: React.FC = () => {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: ISLAND_U,
        vertexShader: "void main(){ gl_Position = vec4(position.xy, .99999, 1.); }",
        fragmentShader: SKY_GLSL + "\nvoid main(){ gl_FragColor = vec4(lpSky(gl_FragCoord.xy, 1.), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
        depthWrite: false,
        depthTest: false,
      }),
    [],
  );
  const geo = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  const res = useMemo(() => new THREE.Vector2(), []);
  return (
    <mesh
      geometry={geo}
      material={mat}
      frustumCulled={false}
      renderOrder={-1000}
      onBeforeRender={(renderer) => {
        renderer.getDrawingBufferSize(res);
        ISLAND_U.uRes.value.copy(res);
      }}
    />
  );
};

/** 海：近处一张 220×220 的密网格（200×200 段），下面 0.55 处一张 5000 的粗网格给拉远用 */
const Sea: React.FC<{ size: number; segs: number; center: [number, number] }> = ({ size, segs, center }) => {
  const nearGeo = useMemo(() => new THREE.PlaneGeometry(size, size, segs, segs).toNonIndexed(), [size, segs]);
  const farGeo = useMemo(() => new THREE.PlaneGeometry(5000, 5000, 180, 180), []);
  const nearMat = useMemo(() => makeSeaMaterial(true), []);
  const farMat = useMemo(() => makeSeaMaterial(false), []);
  return (
    <group>
      <mesh geometry={nearGeo} material={nearMat} rotation-x={-Math.PI / 2} position={[center[0], 0, center[1]]} receiveShadow={false} />
      <mesh geometry={farGeo} material={farMat} rotation-x={-Math.PI / 2} position={[0, -0.55, 0]} receiveShadow={false} />
    </group>
  );
};

/** 太阳：方向光 + 软阴影，阴影范围跟着镜头目标走 */
const Sun: React.FC<{ sky: SkyState; cam: IsoCam; fh: number }> = ({ sky, cam, fh }) => {
  const light = useMemo(() => {
    const l = new THREE.DirectionalLight("#ffffff", 1);
    l.castShadow = true;
    l.shadow.mapSize.set(4096, 4096);
    l.shadow.bias = -0.0006;
    l.shadow.normalBias = 0.02;
    l.shadow.radius = 3;
    return l;
  }, []);
  const [tx, , tz] = cam.target;
  const se = Math.max(1, sky.el) * DEG;
  const sa = sky.az * DEG;
  const R = Math.max(13, fh * 0.9);
  setRGB(light.color, sky.sun);
  light.intensity = sky.sunI;
  light.position.set(tx + Math.cos(se) * Math.sin(sa) * 60, Math.sin(se) * 60, tz + Math.cos(se) * Math.cos(sa) * 60);
  light.target.position.set(tx, 0, tz);
  light.target.updateMatrixWorld();
  Object.assign(light.shadow.camera, { left: -R, right: R, top: R, bottom: -R, near: 1, far: 160 });
  light.shadow.camera.updateProjectionMatrix();
  return (
    <>
      <primitive object={light} />
      <primitive object={light.target} />
    </>
  );
};

export type IslandStageProps = {
  /** 这一帧的镜头（camKeys / turntable 算出来） */
  cam: IsoCam;
  /** 这一帧的天色（sky / skyKeys 算出来） */
  sky: SkyState;
  /** 六边形地块（自动画升起、浪花圈、水花，并在海里画浅水） */
  cells?: HexCell[];
  /** 额外的浅水斑 [x, z, 半径, 强度 0~1]（比如道具周围） */
  shallows?: [number, number, number, number][];
  /** 海：false 不画；amp 海浪振幅倍数（默认夜里自动 ×1.35） */
  sea?: false | { amp?: number; size?: number; segs?: number };
  /** 镜头后期：tilt 移轴最大模糊（像素 @1080，默认 3），vignette 暗角覆盖值，grade false 关调色 */
  lens?: { tilt?: number; vignette?: number; grade?: boolean };
  children?: React.ReactNode;
};

export const IslandStage: React.FC<IslandStageProps> = ({ cam, sky, cells = [], shallows = [], sea = {}, lens = {}, children }) => {
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;
  const fh = frustumH(cam, width, height);
  const night = sky.night;
  const amp = (sea ? sea.amp ?? 1 : 1) * (1 + night * 0.35);
  const g = gradeOf(sky);

  // —— 共享 uniform：天空、雾带、星星 ——
  setRGB(ISLAND_U.uZen.value, sky.zen);
  setRGB(ISLAND_U.uHor.value, sky.hor);
  const D = Math.max(300, fh * 3);
  const cot = 1 / Math.tan(Math.max(5, cam.el) * DEG);
  const hz = cam.hz ?? [0.1, 0.52];
  ISLAND_U.uCamDist.value = D;
  ISLAND_U.uHz0.value = hz[0] * fh * cot;
  ISLAND_U.uHz1.value = Math.max(hz[0] + 0.01, hz[1]) * fh * cot;
  ISLAND_U.uStars.value = clamp01((night - 0.3) / 0.7) ** 2 * (3 - 2 * clamp01((night - 0.3) / 0.7));
  ISLAND_U.uStarOff.value = cam.az / 60;
  ISLAND_U.uTime.value = t;

  // —— 海 ——
  SEA_U.uSeaT.value = t;
  SEA_U.uAmp.value = amp;
  setRGB(SEA_U.uDeep.value, sky.deep);
  setRGB(SEA_U.uShal.value, sky.shal);
  SEA_U.uFoam.value.set(night > 0.5 ? "#9fb0e0" : "#ffffff");
  SEA_U.uNight.value = night;
  const back = camBack(cam);
  const fl = Math.hypot(back.x, back.z) || 1;
  SEA_U.uFwd.value.set(-back.x / fl, -back.z / fl);
  SEA_U.uTgt.value.set(cam.target[0], cam.target[2]);
  SEA_U.uSpanF.value = (fh / Math.tan(Math.max(5, cam.el) * DEG)) * 0.5;
  SEA_U.uBeam.value.y = 0; // 光束组件（Beam）在后面渲染时再写
  const blobs: [number, number, number, number][] = [];
  for (const c of cells) {
    const [x, z] = hex2w(c.q, c.r);
    const s = c.at === undefined ? 1 : t - c.at;
    const a = clamp01((s + 0.3) / 0.6);
    if (a > 0) blobs.push([x, z, 2.5, a]);
  }
  blobs.push(...shallows);
  const n = Math.min(MAX_BLOBS, blobs.length);
  for (let i = 0; i < n; i++) SEA_U.uBlobs.value[i].set(...blobs[i]);
  SEA_U.uBlobN.value = n;

  const ctx: IslandCtx = { t, cam, sky, night, amp, px: fh / height, back, glow: g.glow };
  const tilt = (lens.tilt ?? 3) * (height / 1080);
  const vig = lens.vignette ?? g.vignette;
  const seaCenter: [number, number] = [Math.round(cam.target[0] / 20) * 20, Math.round(cam.target[2] / 20) * 20];

  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ filter: lens.grade === false ? undefined : `saturate(${g.sat}) contrast(${1 + g.contrast * 0.5})` }}>
        <ThreeCanvas
          width={width}
          height={height}
          orthographic
          shadows
          style={{ position: "absolute", left: 0, top: 0 }}
          gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.NeutralToneMapping;
            gl.toneMappingExposure = 1;
            gl.shadowMap.enabled = true;
            gl.shadowMap.type = THREE.PCFSoftShadowMap;
          }}
        >
          <IslandContext.Provider value={ctx}>
            <CamSync cam={cam} />
            <SkyDome />
            <hemisphereLight args={["#ffffff", "#ffffff", 1]} color={new THREE.Color().setRGB(...sky.hs, THREE.SRGBColorSpace)} groundColor={new THREE.Color().setRGB(...sky.hg, THREE.SRGBColorSpace)} intensity={sky.hI} />
            <Sun sky={sky} cam={cam} fh={fh} />
            {sea === false ? null : <Sea size={sea.size ?? 220} segs={sea.segs ?? 200} center={seaCenter} />}
            <HexTiles cells={cells} />
            {children}
          </IslandContext.Provider>
        </ThreeCanvas>
      </AbsoluteFill>
      <Lens tilt={tilt} vignette={vig} night={night} />
    </AbsoluteFill>
  );
};

/** 移轴（画面上下各约 20% 轻微模糊，像微缩模型）+ 暗角 */
const Lens: React.FC<{ tilt: number; vignette: number; night: number }> = ({ tilt, vignette, night }) => (
  <AbsoluteFill style={{ pointerEvents: "none" }}>
    {tilt > 0.3
      ? [
          { top: 0, mask: "linear-gradient(to bottom, black 0%, transparent 100%)" },
          { bottom: 0, mask: "linear-gradient(to top, black 0%, transparent 100%)" },
        ].map((b, i) => (
          <div
            key={i}
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              height: "22%",
              top: b.top,
              bottom: b.bottom,
              backdropFilter: `blur(${(tilt * 0.6).toFixed(2)}px)`,
              WebkitBackdropFilter: `blur(${(tilt * 0.6).toFixed(2)}px)`,
              maskImage: b.mask,
              WebkitMaskImage: b.mask,
            }}
          />
        ))
      : null}
    {/* 暗部提亮（夜里偏蓝）：lift + c·(1 − lift)，用滤色混合 */}
    <AbsoluteFill style={{ background: `rgb(${(0.018 + (0.012 - 0.018) * night) * 255}, ${0.016 * 255}, ${(0.024 + (0.045 - 0.024) * night) * 255})`, mixBlendMode: "screen" }} />
    <AbsoluteFill
      style={{
        background: `radial-gradient(ellipse 77% 100% at 50% 50%, rgba(0,0,0,0) 38%, rgba(10,14,30,${(vignette * 0.9).toFixed(3)}) 100%)`,
      }}
    />
  </AbsoluteFill>
);
