// 磁带画布：唯一的 <ThreeCanvas>。空间先渲到 720×540 的"磁带"上，依次过：景深（自动对焦）→ 泛光 → 色调映射 →
// VHS 摄像机后期（最后一道，放大到整张画布，磁带画面只占 rect，其余黑边）。
// 后期链挂在全屏四边形的 onBeforeRender 里（three.js 支持的嵌套渲染），不用 useFrame。
import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { useThree } from "@react-three/fiber";
import { useVideoConfig } from "remotion";
import { BR } from "./theme";
import { bloomSumPass, blurPass, brightPass, compositePass, dofPass, vhsPass } from "./shaders";
import type { CamPose } from "./camera";
import type { TapeState } from "./tape";
import type { World, WorldState } from "./world";

export type Rect = { x: number; y: number; w: number; h: number };

export type VhsLook = {
  /** 泛光强度，默认 0.5 */
  bloom?: number;
  /** 色调映射曝光，默认 0.85 */
  exposure?: number;
  /** 关掉 VHS（只看干净的 3D，调试用） */
  raw?: boolean;
  /** 逐项覆盖 VHS 参数（见 kit/SKILL.md） */
  vhs?: Partial<Record<"sharp" | "lumaW" | "chromaW" | "chromaShift" | "sat" | "jitter" | "barrel" | "vig" | "black" | "dropout" | "smear", number>>;
};

type Props = {
  world: World;
  pose: CamPose;
  tape: TapeState;
  rect: Rect;
  state: Omit<WorldState, "camPos" | "t" | "g" | "shoes"> & { showShoes?: boolean };
  look?: VhsLook;
};

type Chain = {
  cam: THREE.PerspectiveCamera;
  rtA: THREE.WebGLRenderTarget;
  rtB: THREE.WebGLRenderTarget;
  /** 泛光的 5 级 mip（1/2 … 1/32），每级一对 [结果, 临时] */
  mips: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget][];
  rtSum: THREE.WebGLRenderTarget;
  rtC: THREE.WebGLRenderTarget;
  fs: THREE.Scene;
  fsMesh: THREE.Mesh;
  ortho: THREE.OrthographicCamera;
  dof: THREE.ShaderMaterial;
  bright: THREE.ShaderMaterial;
  blur: THREE.ShaderMaterial;
  comp: THREE.ShaderMaterial;
  vhs: THREE.ShaderMaterial;
  sum: THREE.ShaderMaterial;
};

function makeChain(): Chain {
  const W = BR.tapeW;
  const H = BR.tapeH;
  const hdr = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
  const rtA = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  rtA.depthTexture = new THREE.DepthTexture(W, H);
  rtA.depthTexture.type = THREE.UnsignedIntType;
  const fs = new THREE.Scene();
  const fsMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  fsMesh.frustumCulled = false;
  fs.add(fsMesh);
  const cam = new THREE.PerspectiveCamera(40, 4 / 3, 0.03, 160);
  cam.rotation.order = "YXZ";
  return {
    cam,
    rtA,
    rtB: new THREE.WebGLRenderTarget(W, H, hdr),
    mips: [2, 4, 8, 16, 32].map((d) => [
      new THREE.WebGLRenderTarget(Math.round(W / d), Math.round(H / d), hdr),
      new THREE.WebGLRenderTarget(Math.round(W / d), Math.round(H / d), hdr),
    ]),
    rtSum: new THREE.WebGLRenderTarget(W / 2, H / 2, hdr),
    rtC: new THREE.WebGLRenderTarget(W, H, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }),
    fs,
    fsMesh,
    ortho: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1),
    dof: dofPass(),
    bright: brightPass(),
    blur: blurPass(),
    comp: compositePass(),
    vhs: vhsPass(),
    sum: bloomSumPass(),
  };
}

type Live = { props: Props; compW: number; compH: number };

const Pipeline: React.FC<{ live: React.MutableRefObject<Live> }> = ({ live }) => {
  const chain = useMemo(makeChain, []);
  useEffect(
    () => () => {
      for (const rt of [chain.rtA, chain.rtB, chain.rtSum, chain.rtC, ...chain.mips.flat()]) rt.dispose();
      for (const m of [chain.dof, chain.bright, chain.blur, chain.comp, chain.vhs, chain.sum]) m.dispose();
      chain.fsMesh.geometry.dispose();
    },
    [chain],
  );
  const geo = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  const buf = useMemo(() => new THREE.Vector2(), []);
  const gl = useThree((s) => s.gl);
  gl.autoClear = true;

  const run = (renderer: THREE.WebGLRenderer) => {
    const { props: p, compW, compH } = live.current;
    const c = chain;
    const ps = p.pose;
    // 相机
    c.cam.position.set(ps.x, ps.y, ps.z);
    c.cam.rotation.set(ps.pitch, ps.yaw, ps.roll);
    c.cam.fov = ps.vfov;
    c.cam.updateProjectionMatrix();
    c.cam.updateMatrixWorld();
    const pass = (m: THREE.ShaderMaterial, rt: THREE.WebGLRenderTarget | null) => {
      c.fsMesh.material = m;
      renderer.setRenderTarget(rt);
      renderer.render(c.fs, c.ortho);
    };
    // 1 空间 → 磁带
    renderer.setRenderTarget(c.rtA);
    renderer.render(p.world.scene, c.cam);
    // 2 景深
    c.dof.uniforms.tColor.value = c.rtA.texture;
    c.dof.uniforms.tDepth.value = c.rtA.depthTexture;
    c.dof.uniforms.focus.value = ps.focus;
    c.dof.uniforms.aper.value = ps.aper;
    pass(c.dof, c.rtB);
    // 3 泛光（同 UnrealBloom 的做法）：亮部 → 5 级逐级缩小、每级可分离高斯 → 按半径加权合起来
    const blur = (src: THREE.WebGLRenderTarget, tmp: THREE.WebGLRenderTarget, dst: THREE.WebGLRenderTarget, r: number) => {
      c.blur.uniforms.sigma.value = r;
      c.blur.uniforms.tColor.value = src.texture;
      (c.blur.uniforms.dir.value as THREE.Vector2).set(1 / dst.width, 0);
      pass(c.blur, tmp);
      c.blur.uniforms.tColor.value = tmp.texture;
      (c.blur.uniforms.dir.value as THREE.Vector2).set(0, 1 / dst.height);
      pass(c.blur, dst);
    };
    c.bright.uniforms.tColor.value = c.rtB.texture;
    pass(c.bright, c.rtSum);
    let src = c.rtSum;
    c.mips.forEach(([res, tmp], i) => {
      blur(src, tmp, res, 3 + 2 * i);
      src = res;
    });
    const radius = 0.3;
    const fac = [1, 0.8, 0.6, 0.4, 0.2].map((f) => f + (1.2 - f - f) * radius);
    c.mips.forEach(([res], i) => (c.sum.uniforms[`t${i}`].value = res.texture));
    (c.sum.uniforms.fac.value as number[]).splice(0, 5, ...fac);
    pass(c.sum, c.rtSum);
    // 4 合成 + 色调映射
    c.comp.uniforms.tColor.value = c.rtB.texture;
    c.comp.uniforms.tB1.value = c.rtSum.texture;
    c.comp.uniforms.bloom.value = p.look?.bloom ?? 0.8;
    c.comp.uniforms.exposure.value = p.look?.exposure ?? 1.0;
    pass(c.comp, c.rtC);
    renderer.setRenderTarget(null);
  };

  // 每次 React 渲染（= 每一帧）同步 VHS uniform
  const p = live.current.props;
  const u = chain.vhs.uniforms;
  const tp = p.tape;
  u.tDiffuse.value = chain.rtC.texture;
  u.frame.value = tp.noiseFrame;
  (u.tint.value as THREE.Vector3).set(...tp.tint);
  u.expo.value = tp.expo;
  u.gain.value = tp.gain;
  u.track.value = tp.track;
  u.roll.value = tp.roll;
  u.off.value = tp.off;
  const raw = p.look?.raw;
  const base = { sharp: 0.9, lumaW: 1.9, chromaW: 5, chromaShift: 2.4, sat: 0.88, jitter: 0.3, barrel: 0.07, vig: 0.42, black: 0.045, dropout: 1, smear: 0.35 };
  const rawV = { sharp: 0, lumaW: 0.3, chromaW: 0.01, chromaShift: 0, sat: 1, jitter: 0, barrel: 0, vig: 0, black: 0, dropout: 0, smear: 0 };
  const v = { ...(raw ? rawV : base), ...(raw ? {} : p.look?.vhs ?? {}) };
  for (const k of Object.keys(v) as (keyof typeof v)[]) u[k].value = v[k];
  if (raw) u.gain.value = 0;

  return (
    <mesh
      geometry={geo}
      material={chain.vhs}
      frustumCulled={false}
      onBeforeRender={(renderer) => {
        run(renderer);
        renderer.getDrawingBufferSize(buf);
        const { rect, } = live.current.props;
        const kx = buf.x / live.current.compW;
        const ky = buf.y / live.current.compH;
        // rect 是 CSS 坐标（左上原点）→ gl_FragCoord（左下原点）
        (u.rect.value as THREE.Vector4).set(rect.x * kx, (live.current.compH - rect.y - rect.h) * ky, rect.w * kx, rect.h * ky);
      }}
    />
  );
};

/** 磁带画布：放在镜头最底层，铺满整个画面 */
export const TapeCanvas: React.FC<Props> = (props) => {
  const { width, height } = useVideoConfig();
  const live = useRef<Live>({ props, compW: width, compH: height });
  live.current = { props, compW: width, compH: height };
  // 世界状态在渲染时写入（灯阵、门、剪影、鞋）
  const ps = props.pose;
  props.world.update({
    ...props.state,
    t: props.tape.tv,
    g: props.tape.g,
    camPos: new THREE.Vector3(ps.x, ps.y, ps.z),
    shoes: props.state.showShoes === false ? null : ps.shoes,
  });
  return (
    <ThreeCanvas
      width={width}
      height={height}
      style={{ position: "absolute", left: 0, top: 0 }}
      gl={{ antialias: false, preserveDrawingBuffer: true }}
      linear
      flat
    >
      <Pipeline live={live} />
    </ThreeCanvas>
  );
};
