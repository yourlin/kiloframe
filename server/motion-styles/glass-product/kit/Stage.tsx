// 玻璃影棚舞台：一个 <ThreeCanvas>，自己接管渲染（每帧：写布光 → 烘环境贴图 → 更新地面反射 → 景深 → 辉光 → Neutral 色调映射）。
// 场景对象在 useGlassWorld 里建一次；镜头每帧在渲染函数体里摆姿态（纯函数，不累加），再把这一帧的 view 交给 <GlassStage>。
import React, { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { useStore } from "@react-three/fiber";
import { useVideoConfig } from "remotion";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { makeStudio, Studio, StudioFloor, StudioLight } from "./studio";
import { GP } from "./theme";

type V3 = [number, number, number] | THREE.Vector3;
const v3 = (v: V3) => (Array.isArray(v) ? new THREE.Vector3(v[0], v[1], v[2]) : v.clone());

/** 一帧的镜头参数 */
export type GlassView = {
  /** 相机位置、看向的点（mm）、竖直视场角（度，默认 28；原片 27～34） */
  camera: { pos: V3; look: V3; fov?: number };
  /** 布光（灯条倍数、光扫、反光卡、背景渐变） */
  light?: StudioLight;
  /** 地面（反射、焦散、声波环） */
  floor?: StudioFloor;
  /**
   * 物理景深：focus 对焦点（世界坐标）或对焦距离（mm）；aper 光圈（原片的数：微距 700～900、正面 300、全景 160～300、爆炸视图 70）。
   * 不写 = 不虚化
   */
  dof?: { focus: V3 | number; aper: number } | null;
  /** 辉光强度（只作用在亮度 > 1.1 的地方），原片 0.16～0.3，发光时 + 闪光量 × 0.05 */
  bloom?: number;
  /** 曝光，默认 1.1 */
  exposure?: number;
};

export type GlassWorld<T> = { scene: THREE.Scene; studio: Studio; camera: THREE.PerspectiveCamera; objs: T };

/**
 * 建场景（只建一次）。build 里 new 产品、加进 scene，返回要在镜头里摆的对象。
 * 例：const w = useGlassWorld((scene) => { const pod = makeLensPod(); scene.add(pod.root); return { pod }; });
 */
export function useGlassWorld<T>(build: (scene: THREE.Scene, studio: Studio) => T, accent: readonly [string, string] = [GP.accentA, GP.accentB]): GlassWorld<T> {
  const world = useMemo(() => {
    const scene = new THREE.Scene();
    const studio = makeStudio(scene, accent);
    const camera = new THREE.PerspectiveCamera(28, 16 / 9, 1, 3000);
    const objs = build(scene, studio);
    return { scene, studio, camera, objs };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(
    () => () => {
      world.studio.dispose();
      world.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) {
          m.geometry?.dispose();
          const mats = Array.isArray(m.material) ? m.material : [m.material];
          mats.forEach((x) => x?.dispose());
        }
      });
    },
    [world],
  );
  return world;
}

type Post = { composer: EffectComposer; bokeh: BokehPass; bloom: UnrealBloomPass; w: number; h: number };

const Renderer: React.FC<{ world: GlassWorld<unknown>; view: GlassView; width: number; height: number; ssaa: number }> = ({ world, view, width, height, ssaa }) => {
  const store = useStore();
  const viewRef = useRef(view);
  viewRef.current = view;
  const postRef = useRef<Post | null>(null);
  const cb = useRef((state: { gl: THREE.WebGLRenderer }) => {
    const gl = state.gl;
    const v = viewRef.current;
    const { scene, studio, camera } = world;
    const W = Math.round(width * ssaa), H = Math.round(height * ssaa);
    gl.setPixelRatio(ssaa);
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = v.exposure ?? 1.1;
    if (!postRef.current || postRef.current.w !== W) {
      const composer = new EffectComposer(gl);
      composer.setPixelRatio(ssaa);
      composer.setSize(width, height);
      composer.addPass(new RenderPass(scene, camera));
      const bokeh = new BokehPass(scene, camera, { focus: 100, aperture: 0, maxblur: 0.012 });
      composer.addPass(bokeh);
      const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.2, 0.4, 1.1);
      composer.addPass(bloom);
      composer.addPass(new OutputPass());
      postRef.current = { composer, bokeh, bloom, w: W, h: H };
    }
    const post = postRef.current;
    camera.aspect = width / height;
    camera.fov = v.camera.fov ?? 28;
    camera.near = 1;
    camera.far = 3000;
    camera.position.copy(v3(v.camera.pos));
    camera.up.set(0, 1, 0);
    camera.lookAt(v3(v.camera.look));
    camera.updateProjectionMatrix();
    studio.apply(v.light ?? {}, v.floor ?? {}, camera);
    studio.bake(gl);
    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    studio.reflect(gl, camera, W, H);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const bu = (post.bokeh as any).uniforms;
    const d = v.dof;
    post.bokeh.enabled = !!d && d.aper > 0;
    if (d) {
      bu.focus.value = typeof d.focus === "number" ? d.focus : camera.position.distanceTo(v3(d.focus));
      bu.aperture.value = d.aper * 0.7e-6;
      bu.maxblur.value = 0.008;
    }
    post.bloom.strength = v.bloom ?? 0.2;
    post.composer.render();
  });
  useLayoutEffect(() => store.getState().internal.subscribe(cb, 1, store), [store]);
  useEffect(() => () => postRef.current?.composer.dispose(), []);
  return null;
};

export type GlassStageProps = {
  world: GlassWorld<unknown>;
  view: GlassView;
  /** 超采样倍数，默认 2（玻璃细边需要） */
  ssaa?: number;
};

/** 玻璃影棚画布（全屏，最底层） */
export const GlassStage: React.FC<GlassStageProps> = ({ world, view, ssaa = 2 }) => {
  const { width, height } = useVideoConfig();
  return (
    <ThreeCanvas
      width={width}
      height={height}
      style={{ position: "absolute", left: 0, top: 0 }}
      gl={{ antialias: false, alpha: false, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => gl.setClearColor("#000000", 1)}
    >
      <Renderer world={world} view={view} width={width} height={height} ssaa={ssaa} />
    </ThreeCanvas>
  );
};
