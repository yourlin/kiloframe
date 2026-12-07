// 蓝图舞台：每个镜头一个 <ThreeCanvas>，里面依次是晒图纸（全屏着色器）、地面制图格和中心线、灯光、模型。
// 纸和地面从第 0 帧就在，镜头不会从空白画面开始。相机由 useBlueprint() 每帧算好，这里只同步给 R3F。
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { useVideoConfig } from "remotion";
import { applyCamSpec, CamSpec } from "./camera";
import { makePaperMaterial } from "./shaders";
import { BP } from "./theme";
import type { Blueprint, PaperView } from "./useBlueprint";

/** 把算好的相机同步给 R3F 默认相机（渲染时同步，不用 useFrame） */
const CameraSync: React.FC<{ cam: THREE.PerspectiveCamera }> = ({ cam }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  camera.position.copy(cam.position);
  camera.quaternion.copy(cam.quaternion);
  camera.up.copy(cam.up);
  camera.fov = cam.fov;
  camera.aspect = cam.aspect;
  camera.near = cam.near;
  camera.far = cam.far;
  if (cam.view?.enabled) {
    const v = cam.view;
    camera.setViewOffset(v.fullWidth, v.fullHeight, v.offsetX, v.offsetY, v.width, v.height);
  } else camera.clearViewOffset();
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  return null;
};

/** 晒图纸：全屏四边形，最先画，不写深度 */
const Paper: React.FC<{ view: PaperView; grid: number; seed: number }> = ({ view, grid, seed }) => {
  const mat = useMemo(() => makePaperMaterial(), []);
  const geo = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  useEffect(
    () => () => {
      mat.dispose();
      geo.dispose();
    },
    [mat, geo],
  );
  mat.uniforms.uView.value.set(view.x, view.y, view.zoom);
  mat.uniforms.uGrid.value = grid;
  mat.uniforms.uSeed.value = seed;
  const res = useMemo(() => new THREE.Vector2(), []);
  return (
    <mesh
      geometry={geo}
      material={mat}
      frustumCulled={false}
      renderOrder={-1000}
      onBeforeRender={(renderer) => {
        renderer.getDrawingBufferSize(res);
        mat.uniforms.uRes.value.copy(res);
      }}
    />
  );
};

const niceStep = (x: number) => {
  const p = Math.pow(10, Math.floor(Math.log10(x)));
  const m = x / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
};

/** 地面：一张向外渐隐的制图格 + 两条点划中心线（过模型中心） */
const Ground: React.FC<{ center: THREE.Vector3; y: number; size: number; opacity: number }> = ({
  center,
  y,
  size,
  opacity,
}) => {
  const obj = useMemo(() => {
    const step = niceStep(size / 9);
    const R = Math.ceil((size * 1.35) / step) * step;
    const c = new THREE.Color(BP.line);
    const pos: number[] = [];
    const col: number[] = [];
    const a = (x: number, z: number) => Math.max(0, 1 - Math.hypot(x, z) / R) ** 1.6 * 0.26;
    const seg = 28;
    for (let k = -R; k <= R + 1e-9; k += step) {
      for (let s = 0; s < seg; s++) {
        const u0 = -R + (2 * R * s) / seg;
        const u1 = -R + (2 * R * (s + 1)) / seg;
        pos.push(k, 0, u0, k, 0, u1, u0, 0, k, u1, 0, k);
        col.push(c.r, c.g, c.b, a(k, u0), c.r, c.g, c.b, a(k, u1), c.r, c.g, c.b, a(u0, k), c.r, c.g, c.b, a(u1, k));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
    const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false });
    const grid = new THREE.LineSegments(g, m);
    // 中心线：长-短点划（34-7-6-7 的比例）
    const cp: number[] = [];
    const cc: number[] = [];
    const unit = step / 9;
    const pat = [34, 7, 6, 7].map((v) => v * unit * 0.12);
    const L = R * 1.15;
    for (const axis of [0, 1]) {
      let t = -L;
      let i = 0;
      while (t < L) {
        const d = pat[i % 4];
        if (i % 2 === 0) {
          const t1 = Math.min(L, t + d);
          const al0 = Math.max(0, 1 - Math.abs(t) / L) * 0.55;
          const al1 = Math.max(0, 1 - Math.abs(t1) / L) * 0.55;
          if (axis === 0) cp.push(t, 0, 0, t1, 0, 0);
          else cp.push(0, 0, t, 0, 0, t1);
          cc.push(c.r, c.g, c.b, al0, c.r, c.g, c.b, al1);
        }
        t += d;
        i++;
      }
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute("position", new THREE.Float32BufferAttribute(cp, 3));
    cg.setAttribute("color", new THREE.Float32BufferAttribute(cc, 4));
    const cl = new THREE.LineSegments(cg, m);
    const group = new THREE.Group();
    group.add(grid, cl);
    group.renderOrder = -10;
    grid.renderOrder = -10;
    cl.renderOrder = -10;
    return { group, dispose: () => (g.dispose(), cg.dispose(), m.dispose()), m };
  }, [size]);
  useEffect(() => () => obj.dispose(), [obj]);
  obj.group.position.set(center.x, y, center.z);
  obj.m.opacity = opacity;
  return <primitive object={obj.group} />;
};

export type BlueprintStageProps = {
  /** useBlueprint() 的结果；不放模型的镜头（片头、字卡）不传，改传 camera */
  bp?: Blueprint;
  /** 没有模型时的相机 */
  camera?: CamSpec;
  /** 地面制图格：true（默认）/ false / 不透明度 0~1 */
  ground?: boolean | number;
  /** 地面高度（默认模型装好时的底面） */
  groundY?: number;
  /** 纸面视图（默认跟着相机轻微移动） */
  paper?: Partial<PaperView>;
  /** 纸面上的淡制图格 0~1（默认 0，原画风纸面不画格） */
  paperGrid?: number;
  /** 纸张随机种子（同一部片子保持一致） */
  seed?: number;
  /** 额外的 3D 元素（画布内的 <Sequence> 必须写 layout="none"） */
  children?: React.ReactNode;
};

export const BlueprintStage: React.FC<BlueprintStageProps> = ({
  bp,
  camera,
  ground = true,
  groundY,
  paper,
  paperGrid = 0,
  seed = 3,
  children,
}) => {
  const { width, height } = useVideoConfig();
  const fallbackCam = useMemo(() => new THREE.PerspectiveCamera(), []);
  const cam = bp?.cam ?? applyCamSpec(fallbackCam, camera ?? { target: [0, 0, 0], dist: 3, az: 30, el: 20 }, width, height);
  const view: PaperView = { x: 1600, y: 1100, zoom: 0.8, ...(bp?.paperView ?? {}), ...(paper ?? {}) };
  const center = bp ? bp.rig.assembledBox.getCenter(new THREE.Vector3()) : new THREE.Vector3();
  const gOpacity = ground === false ? 0 : ground === true ? 1 : ground;
  return (
    <ThreeCanvas
      width={width}
      height={height}
      style={{ position: "absolute", left: 0, top: 0 }}
      flat
      gl={{ antialias: true, alpha: false, preserveDrawingBuffer: true }}
      onCreated={({ gl }) => {
        gl.setClearColor(BP.desk, 1);
      }}
    >
      <CameraSync cam={cam} />
      <Paper view={view} grid={paperGrid} seed={seed} />
      {gOpacity > 0 ? (
        <Ground
          center={center}
          y={groundY ?? bp?.rig.groundY ?? 0}
          size={bp?.rig.size ?? 1}
          opacity={gOpacity}
        />
      ) : null}
      {/* 灯光：蓝图平涂不受光照影响；给镜头里额外加的标准材质物体用 */}
      <ambientLight intensity={0.9} />
      <directionalLight position={[2, 3, 2.5]} intensity={0.8} />
      {bp ? <primitive object={bp.rig.model} /> : null}
      {children}
    </ThreeCanvas>
  );
};
