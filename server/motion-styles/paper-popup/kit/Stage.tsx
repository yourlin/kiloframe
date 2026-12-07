// 舞台：一个 <ThreeCanvas>，里面是真实书桌、灯光、你放的书和纸片，最后经过手写景深 → 辉光 → 暗角/暖色/颗粒。
// 相机每帧由 camera（CamSpec）给定；画布里的子组件用 useStage() 拿到当前相机和秒数。
import React, { createContext, useContext, useEffect, useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { ThreeCanvas } from '@remotion/three';
import { useThree, useStore } from '@react-three/fiber';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { applyCam, CamSpec, focusOf } from './camera';
import { LightSpec, LIGHTS } from './lights';
import { makePost } from './post';
import { makeRoom, RoomOpts, LAMP_HEAD } from './room';
import { FONT } from './theme';

type StageCtx = { cam: THREE.PerspectiveCamera; t: number; frame: number; fps: number };
const Ctx = createContext<StageCtx | null>(null);
/** 画布里的组件用：当前相机、秒、帧 */
export const useStage = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('useStage() 只能在 <PopupStage> 里面用');
  return c;
};

export type PostOpts = {
  /** 景深最大模糊半径（1080p 像素），默认 14；0 = 关掉景深 */
  maxCoc?: number;
  /** 辉光强度，默认 0.22（开书时可以短暂加到 0.37） */
  bloom?: number;
  /** 暗角，默认 0.35 */
  vignette?: number;
  /** 暖色 0～1，默认 0.3 */
  warm?: number;
  /** 胶片颗粒，默认 0.02 */
  grain?: number;
  /** 整体亮度（淡入淡出用）0～1，默认 1 */
  fade?: number;
};

export type PopupStageProps = {
  /** 这一帧的相机（camTrack(...)(t) 的结果） */
  camera: CamSpec;
  /** 这一帧的灯光，默认 LIGHTS.day */
  lights?: LightSpec;
  /** 真实书桌和房间；false = 不要 */
  room?: RoomOpts | false;
  post?: PostOpts;
  children?: React.ReactNode;
};

/** 接管 R3F 的最终绘制：只在渲染那一刻把已经算好的场景交给后期链，不读时间、不累计状态 */
const PostFX: React.FC<{ cam: THREE.PerspectiveCamera; spec: CamSpec; post: PostOpts; frame: number; w: number; h: number }> = ({ cam, spec, post, frame, w, h }) => {
  const { gl, scene } = useThree();
  const store = useStore();
  const fx = useMemo(() => {
    const size = gl.getDrawingBufferSize(new THREE.Vector2());
    return makePost(gl, scene, cam, size.x, size.y);
  }, [gl, scene, cam]);
  const k = gl.getDrawingBufferSize(new THREE.Vector2()).y / 1080;
  fx.dof.focus = focusOf(spec);
  fx.dof.aper = spec.aperture * k;
  fx.dof.maxCoc = (post.maxCoc ?? 14) * k;
  fx.bloom.strength = post.bloom ?? 0.22;
  const u = fx.vig.uniforms;
  u.amt.value = post.vignette ?? 0.35;
  u.warm.value = post.warm ?? 0.3;
  u.grain.value = post.grain ?? 0.02;
  u.fade.value = post.fade ?? 1;
  u.seed.value = frame % 97;
  useLayoutEffect(() => {
    const ref = { current: () => fx.composer.render() };
    return store.getState().internal.subscribe(ref as never, 1, store);
  }, [fx, store]);
  useEffect(() => () => fx.composer.dispose(), [fx]);
  void w; void h;
  return null;
};

const Lights: React.FC<{ L: LightSpec }> = ({ L }) => {
  const obj = useMemo(() => {
    const spot = new THREE.SpotLight('#fff0dc', 0, 3, 0.75, 0.55, 2);
    spot.position.copy(LAMP_HEAD); spot.target.position.set(0.02, 0, 0.2);
    spot.castShadow = true; spot.shadow.mapSize.set(4096, 4096); spot.shadow.bias = -0.00006; spot.shadow.normalBias = 0.0004; spot.shadow.radius = 5;
    spot.shadow.camera.near = 0.05; spot.shadow.camera.far = 2;
    const bulb = new THREE.PointLight('#ffcf94', 0, 0.6, 2); bulb.position.copy(LAMP_HEAD).add(new THREE.Vector3(0, -0.02, 0));
    const sun = new THREE.DirectionalLight('#fff3e0', 0); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.00008; sun.shadow.normalBias = 0.0003; sun.shadow.radius = 4;
    Object.assign(sun.shadow.camera, { left: -0.3, right: 0.3, top: 0.3, bottom: -0.3, near: 0.1, far: 3 });
    sun.position.set(-0.35, 0.55, 0.75); sun.target.position.set(0, 0.05, 0.12);
    const hemi = new THREE.HemisphereLight('#cfe6ff', '#caa27a', 0);
    const g = new THREE.Group(); g.add(spot, spot.target, bulb, sun, sun.target, hemi);
    return { g, spot, bulb, sun, hemi };
  }, []);
  obj.spot.intensity = L.lamp * 2.2;
  obj.bulb.intensity = L.lamp * 0.35;
  obj.sun.intensity = L.sun;
  obj.sun.color.set(L.sunColor);
  obj.hemi.intensity = L.hemi;
  return <primitive object={obj.g} />;
};

const Room: React.FC<{ o: RoomOpts; L: LightSpec }> = ({ o, L }) => {
  const { gl, scene } = useThree();
  const room = useMemo(() => makeRoom(o), [o.wood, o.lamp, o.mug, o.pencil]);
  const env = useMemo(() => {
    // 环境光来自同一张暖色房间图（旧版用室内全景照片），纸面因此偏暖、偏柔
    const pm = new THREE.PMREMGenerator(gl);
    const t = pm.fromEquirectangular(room.roomTex).texture;
    pm.dispose();
    return t;
  }, [gl, room]);
  scene.environment = env;
  scene.environmentIntensity = L.env * 3.0; // 房间图是普通画布（不是高动态范围全景），乘个系数补回亮度
  if (room.bulbMat) room.bulbMat.emissiveIntensity = 1 + L.lamp * 5;
  return <primitive object={room.root} />;
};

export const PopupStage: React.FC<PopupStageProps> = ({ camera, lights = LIGHTS.day, room = {}, post = {}, children }) => {
  const { width, height, fps } = useVideoConfig();
  const frame = useCurrentFrame();
  const cam = useMemo(() => new THREE.PerspectiveCamera(30, width / height, 0.004, 30), [width, height]);
  applyCam(cam, camera, width, height);
  const ctx: StageCtx = { cam, t: frame / fps, frame, fps };
  return (
    <ThreeCanvas
      width={width}
      height={height}
      style={{ position: 'absolute', left: 0, top: 0 }}
      camera={cam}
      shadows
      gl={{ antialias: false, alpha: false, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.NeutralToneMapping;
        gl.outputColorSpace = THREE.SRGBColorSpace;
        gl.shadowMap.enabled = true;
        gl.shadowMap.type = THREE.PCFSoftShadowMap;
        gl.setClearColor('#2a1e16', 1);
      }}
    >
      <ExposureSync v={lights.exposure} />
      <Ctx.Provider value={ctx}>
        <Lights L={lights} />
        {room ? <Room o={room} L={lights} /> : null}
        {children}
      </Ctx.Provider>
      <PostFX cam={cam} spec={camera} post={post} frame={frame} w={width} h={height} />
    </ThreeCanvas>
  );
};

const ExposureSync: React.FC<{ v: number }> = ({ v }) => {
  const gl = useThree((s) => s.gl);
  gl.toneMappingExposure = v;
  return null;
};

/** 镜头外壳：深色底 + 默认字体。把 PopupStage 和 2D 层（字幕、气泡、吊牌）都放在它里面 */
export const PopupShot: React.FC<{ children?: React.ReactNode; bg?: string }> = ({ children, bg = '#2a1e16' }) => (
  <AbsoluteFill style={{ background: bg, fontFamily: FONT, overflow: 'hidden' }}>{children}</AbsoluteFill>
);
