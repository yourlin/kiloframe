// 移轴舞台：一个 <ThreeCanvas>。世界（小城、车、人……）放进 children，渲染到 SSAA 离屏缓冲；
// 再经过移轴后期（清晰带 + 物理景深 + 辉光 + 调色 + 暗角）输出。相机、光照、清晰带全部按帧由 props 决定。
import React, { createContext, useContext, useEffect, useMemo } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { createPortal, useThree } from "@react-three/fiber";
import { useVideoConfig } from "remotion";
import { CamSpec, screenY, toCamera, V3 } from "./camera";
import { applySkyUniforms, makeSkyMaterial, skyState, SkyState } from "./sky";
import { makeCocMaterial, makeFinalMaterial } from "./post";
import { TOWN_U } from "./town-data";
import { clamp } from "./lib";

/** 清晰带：y 中心（0 底 ~ 1 顶），w 半宽，amp 带外最大虚化（像素 @1080p），mix 屏幕带与物理景深的混合（1 = 全用屏幕带），tilt 倾斜，pow 增长指数 */
export type Band = { y: number; w: number; amp: number; mix: number; tilt: number; pow: number };
/** 调色：sat 饱和倍数，contrast 柔和对比，warm 暖高光，vignette 暗角，expo 曝光倍数，lift 提暗部，bloom 辉光强度，fade 整体亮度（淡入淡出用） */
export type Grade = { sat: number; contrast: number; warm: number; vignette: number; expo: number; lift: number; bloom: number; fade: number };

export const DEFAULT_BAND: Band = { y: 0.5, w: 0.055, amp: 30, mix: 0.55, tilt: 0, pow: 1.2 };

type Ctx = { sky: SkyState; night: number };
const StageCtx = createContext<Ctx>({ sky: skyState(20), night: 0 });
/** 在舞台里的组件读取当前光照（夜间系数决定车灯、路灯、亮窗） */
export const useStage = () => useContext(StageCtx);

export type TiltShiftStageProps = {
  cam: CamSpec;
  /** 清晰带；follow 给世界坐标时清晰带每帧跟着它在画面上的位置（限制在 0.25~0.75），对焦距离也取它 */
  band?: Partial<Band> & { follow?: V3 };
  /** 物理景深"光圈"（像素·米）：越大带外越糊，默认 5000；特写用 700～1500 */
  aper?: number;
  /** 对焦距离（米），默认相机到 look 或 follow 的距离 */
  focus?: number;
  /** 最大虚化半径（像素 @1080p），默认 30；0 = 关掉移轴 */
  maxCoc?: number;
  /** 太阳高度（度）：-6 夜、-3.5 黎明蓝调、1 日出、12 上午、25+ 白天。用 sunElevAt(clock) 跟着时钟走 */
  elev: number;
  /** 太阳方位（度，0 北 90 东）：每个镜头单独"作弊"，让看得见的立面受光，默认 140 */
  sunAz?: number;
  /** 雾密度，默认 0.00022（高空镜头自动减弱） */
  fog?: number;
  /** 阴影范围半径（米），默认按相机高度 */
  shadowSpan?: number;
  grade?: Partial<Grade>;
  /** 超采样倍数，默认 2 */
  ssaa?: number;
  /** gather 采样数，默认 96 */
  taps?: number;
  children?: React.ReactNode;
};

const CameraSync: React.FC<{ cam: THREE.PerspectiveCamera }> = ({ cam }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  camera.position.copy(cam.position); camera.quaternion.copy(cam.quaternion); camera.up.copy(cam.up);
  camera.fov = cam.fov; camera.aspect = cam.aspect; camera.near = cam.near; camera.far = cam.far;
  camera.updateProjectionMatrix(); camera.updateMatrixWorld(true);
  return null;
};

type PostProps = { world: THREE.Scene; W: number; H: number; ssaa: number; coc: Record<string, number>; fin: Record<string, number>; elevKey: number };

const Post: React.FC<PostProps> = ({ world, W, H, ssaa, coc, fin, elevKey }) => {
  const gl = useThree((s) => s.gl);
  const P = useMemo(() => {
    const SW = Math.round(W * ssaa), SH = Math.round(H * ssaa);
    const rt = new THREE.WebGLRenderTarget(SW, SH, { samples: 4, type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(SW, SH, THREE.FloatType) });
    rt.texture.minFilter = rt.texture.magFilter = THREE.LinearFilter;
    const rtC = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType });
    const cocM = makeCocMaterial(); cocM.uniforms.srcRes.value.set(SW, SH);
    const finM = makeFinalMaterial(); finM.uniforms.res.value.set(W, H); finM.uniforms.tIn.value = rtC.texture;
    const geo = new THREE.PlaneGeometry(2, 2);
    const cocScene = new THREE.Scene(); const q = new THREE.Mesh(geo, cocM); q.frustumCulled = false; cocScene.add(q);
    const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    return { rt, rtC, cocM, finM, geo, cocScene, ortho, env: new Map<number, THREE.Texture>(), pm: null as THREE.PMREMGenerator | null, envScene: null as THREE.Scene | null };
  }, [W, H, ssaa]);
  useEffect(() => () => { P.rt.dispose(); P.rtC.dispose(); P.cocM.dispose(); P.finM.dispose(); P.geo.dispose(); P.pm?.dispose(); P.env.forEach((t) => t.dispose()); }, [P]);
  for (const k in coc) P.cocM.uniforms[k].value = coc[k];
  for (const k in fin) P.finM.uniforms[k].value = fin[k];
  return (
    <mesh
      geometry={P.geo}
      material={P.finM}
      frustumCulled={false}
      onBeforeRender={(renderer, _s, camera) => {
        // 环境贴图：只有天空的小场景，按太阳高度缓存
        if (!P.pm) {
          P.pm = new THREE.PMREMGenerator(renderer);
          P.envScene = new THREE.Scene();
          const dome = world.getObjectByName("ts-sky") as THREE.Mesh | undefined;
          if (dome) P.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), dome.material as THREE.Material));
        }
        if (!P.env.has(elevKey)) P.env.set(elevKey, P.pm.fromScene(P.envScene!, 0, 0.1, 200).texture);
        world.environment = P.env.get(elevKey)!;
        const prev = renderer.getRenderTarget();
        renderer.setRenderTarget(P.rt); renderer.clear(); renderer.render(world, camera);
        P.cocM.uniforms.tColor.value = P.rt.texture; P.cocM.uniforms.tDepth.value = P.rt.depthTexture;
        const pc = camera as THREE.PerspectiveCamera;
        P.cocM.uniforms.near.value = pc.near; P.cocM.uniforms.far.value = pc.far;
        renderer.setRenderTarget(P.rtC); renderer.render(P.cocScene, P.ortho);
        renderer.setRenderTarget(prev);
      }}
    />
  );
};

export const TiltShiftStage: React.FC<TiltShiftStageProps> = (p) => {
  const { width: W, height: H } = useVideoConfig();
  const k = H / 1080;
  const world = useMemo(() => {
    const s = new THREE.Scene();
    s.fog = new THREE.FogExp2("#c8d4e2", 0.00022);
    return s;
  }, []);
  const L = useMemo(() => {
    const skyM = makeSkyMaterial();
    const dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 16), skyM); dome.name = "ts-sky"; dome.frustumCulled = false; dome.renderOrder = -1;
    const sun = new THREE.DirectionalLight("#fff", 3); sun.castShadow = true;
    sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.4; sun.shadow.radius = 2;
    const hemi = new THREE.HemisphereLight("#9cbce6", "#6b6356", 0.9);
    const glow = new THREE.DirectionalLight("#ffb48c", 0);
    world.add(dome, sun, sun.target, hemi, glow, glow.target);
    return { skyM, dome, sun, hemi, glow };
  }, [world]);
  useEffect(() => () => { L.skyM.dispose(); L.dome.geometry.dispose(); L.sun.dispose(); }, [L]);

  const cam = useMemo(() => new THREE.PerspectiveCamera(), []);
  toCamera(p.cam, W / H, cam);
  const band = { ...DEFAULT_BAND, ...(p.band ?? {}) };
  const look = new THREE.Vector3(...p.cam.look);
  let focus = cam.position.distanceTo(look);
  if (p.band?.follow) {
    band.y = clamp(screenY(cam, p.band.follow), 0.25, 0.75);
    focus = cam.position.distanceTo(new THREE.Vector3(...p.band.follow));
  }
  if (p.focus) focus = p.focus;

  // —— 光照 ——
  const sky = skyState(p.elev, p.sunAz ?? 140);
  applySkyUniforms(L.skyM, sky);
  const d = sky.dir.clone(); if (d.y < 0.06) { d.y = 0.06; d.normalize(); }
  const span = p.shadowSpan ?? clamp(cam.position.y * 1.4, 40, 600);
  const focusPt = p.band?.follow ? new THREE.Vector3(...p.band.follow) : look;
  L.sun.color.copy(sky.sun); L.sun.intensity = sky.sunI;
  L.sun.position.copy(focusPt).addScaledVector(d, 1500); L.sun.target.position.copy(focusPt); L.sun.target.updateMatrixWorld();
  Object.assign(L.sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 100, far: 3200 });
  L.sun.shadow.camera.updateProjectionMatrix();
  L.sun.shadow.normalBias = 0.4 * Math.min(1, span / 220); L.sun.shadow.bias = -0.0003 * Math.min(1, span / 220);
  L.hemi.color.copy(sky.hemS); L.hemi.groundColor.copy(sky.hemG); L.hemi.intensity = sky.hemI;
  // 黎明：东边低角度的粉橙辅光（无阴影）
  L.glow.intensity = clamp((2.5 - sky.elev) / 3) * 1.25;
  L.glow.position.copy(focusPt).add(new THREE.Vector3(Math.sin(sky.az), 0.22, -Math.cos(sky.az)).multiplyScalar(500));
  L.glow.target.position.copy(focusPt); L.glow.target.updateMatrixWorld();
  const fog = world.fog as THREE.FogExp2;
  fog.color.copy(sky.fog); fog.density = (p.fog ?? 0.00022) * clamp(300 / cam.position.y, 0.12, 1);
  world.environmentIntensity = 0.35 + 0.25 * (1 - sky.night);
  TOWN_U.uNight.value = sky.night;
  TOWN_U.uSky.value.copy(sky.horA).lerp(sky.zen, 0.5);
  TOWN_U.uLit.value = clamp(0.35 + (sky.night - 0.7) * 2, 0.2, 1);

  const g: Grade = { sat: 1.55 - 0.25 * sky.night, contrast: 0.42, warm: 0.12 + 0.5 * (1 - sky.night), vignette: 0.3, expo: 1.1, lift: 0, bloom: 0.22, fade: 1, ...(p.grade ?? {}) };
  const maxCoc = (p.maxCoc ?? 30) * k;
  const coc = { focus, aper: (p.aper ?? 5000) * k, maxCoc, bandY: band.y, bandW: band.w, bandAmp: band.amp * k, bandMix: band.mix, bandTilt: band.tilt, bandPow: band.pow };
  const fin = { maxCoc, taps: p.taps ?? 96, bloom: g.bloom, bloomR: 40 * k, bloomThr: 1.1, expo: sky.expo * 1.08 * g.expo, vig: g.vignette, warm: g.warm, contrast: g.contrast, sat: g.sat, lift: g.lift, fade: g.fade };

  return (
    <ThreeCanvas width={W} height={H} style={{ position: "absolute", left: 0, top: 0 }} flat shadows gl={{ antialias: false, alpha: false, preserveDrawingBuffer: true }}>
      <CameraSync cam={cam} />
      {createPortal(<StageCtx.Provider value={{ sky, night: sky.night }}>{p.children}</StageCtx.Provider>, world)}
      <Post world={world} W={W} H={H} ssaa={p.ssaa ?? 2} coc={coc} fin={fin} elevKey={Math.round(sky.elev)} />
    </ThreeCanvas>
  );
};
