// 镜头外壳：两张 2D 画布（画面 g + 发光层 e）→ 辉光金字塔 → ThreeCanvas 里的录像带 + CRT 合成。
// 每帧按 useCurrentFrame() 重画，画面只由帧号决定。
import React, { useMemo } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { ThreeCanvas } from "@remotion/three";
import * as THREE from "three";
import { setSize } from "./cel";
import { FRAG, VERT, makeBloom, renderBloom, POST_DEFAULTS, PostParams } from "./post";
import { CelCaption, drawCaptions } from "./captions";
import { assets, CelAssets } from "./assets";

/** 镜头函数拿到的东西 */
export type CelScene = {
  /** 时间（秒）= t0 + 镜头内时间 */ t: number;
  /** 镜头内时间（秒） */ lt: number;
  /** 镜头进度 0→1 */ u: number;
  /** 镜头内帧号 */ f: number;
  /** 画面层（颜色） */ g: CanvasRenderingContext2D;
  /** 发光层（只画发光体：霓虹、灯、透过光文字、光斑；黑 = 不发光） */ e: CanvasRenderingContext2D;
  /** 预先画好的大背景（懒加载，第一次用到时画） */ A: CelAssets;
  W: number; H: number; fps: number;
};
/** 镜头函数：在 g、e 上画这一帧；可以返回几项后期参数覆盖（比如冲击帧时 { bloom: 1.1 }） */
export type CelDraw = (S: CelScene) => Partial<PostParams> | void | undefined | null;

export type CelFrameProps = {
  /** 每帧的绘制函数 */ draw: CelDraw;
  /** 时间偏移（秒）：S.t = t0 + 镜头内时间。照旧时间轴写的镜头函数用它对齐 */ t0?: number;
  /** 这一镜的时长（秒），决定 S.u。放在 <Sequence> 里时要写（默认 = 整个组件的时长） */ dur?: number;
  /** 后期参数覆盖（静态值，或按 S 每帧算） */ post?: Partial<PostParams> | ((S: CelScene) => Partial<PostParams>);
  /** 字幕（录在带子上，经过扫描线和光栅）。时间相对镜头开头 */ captions?: CelCaption[];
  /** 叠在 CRT 画面之上的 React 内容（一般不需要） */ children?: React.ReactNode;
};

type Runtime = {
  sc: HTMLCanvasElement; g: CanvasRenderingContext2D;
  gc: HTMLCanvasElement; e: CanvasRenderingContext2D;
  ov: HTMLCanvasElement; o: CanvasRenderingContext2D;
  bloom: ReturnType<typeof makeBloom>;
  tex: THREE.CanvasTexture[];
  mat: THREE.RawShaderMaterial;
  geo: THREE.PlaneGeometry;
};

const mk = (W: number, H: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  return [c, c.getContext("2d", { willReadFrequently: false })];
};

function makeRuntime(W: number, H: number): Runtime {
  const [sc, g] = mk(W, H), [gc, e] = mk(W, H), [ov, o] = mk(W, H);
  const bloom = makeBloom(W, H);
  const srcs = [sc, ...bloom.map((b) => b.c), ov];
  const tex = srcs.map((c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    return t;
  });
  const P = POST_DEFAULTS;
  const uniforms: Record<string, THREE.IUniform> = {
    scene: { value: tex[0] }, b1: { value: tex[1] }, b2: { value: tex[2] }, b3: { value: tex[3] }, b4: { value: tex[4] }, subs: { value: tex[5] },
    res: { value: new THREE.Vector2(W, H) }, frame: { value: 0 }, hasSubs: { value: 0 },
    tint: { value: new THREE.Vector3(...P.tint) }, shadowTint: { value: new THREE.Vector3(...P.shadowTint) },
  };
  for (const k of ["bloom", "halo", "soft", "sat", "lift", "contrast", "flick", "expo", "fade", "scan", "grille", "bleed", "rshift", "glow", "corner", "noiseA", "power", "track"])
    uniforms[k] = { value: (P as any)[k] };
  const mat = new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: FRAG, uniforms, depthTest: false, depthWrite: false });
  const geo = new THREE.PlaneGeometry(2, 2);
  return { sc, g, gc, e, ov, o, bloom, tex, mat, geo };
}

function resetCtx(x: CanvasRenderingContext2D, W: number, H: number) {
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = "source-over"; x.filter = "none";
  x.fillStyle = "#000"; x.fillRect(0, 0, W, H);
}

export const CelFrame: React.FC<CelFrameProps> = ({ draw, t0 = 0, dur, post, captions, children }) => {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps, durationInFrames } = useVideoConfig();
  const rt = useMemo(() => makeRuntime(W, H), [W, H]);
  // 同步画好这一帧的 2D 画布（在 ThreeCanvas 提交渲染之前）
  useMemo(() => {
    setSize(W, H);
    const lt = frame / fps;
    const S: CelScene = { t: t0 + lt, lt, u: Math.min(1, dur ? lt / dur : durationInFrames > 1 ? frame / (durationInFrames - 1) : 0), f: frame, g: rt.g, e: rt.e, A: assets(), W, H, fps };
    resetCtx(rt.g, W, H); resetCtx(rt.e, W, H);
    const over = draw(S) || {};
    const extra = typeof post === "function" ? post(S) : post || {};
    const o: PostParams = { ...POST_DEFAULTS, ...extra, ...over };
    renderBloom(rt.bloom, rt.sc, rt.gc, o);
    const hasSubs = captions && captions.length ? drawCaptions(rt.o, W, H, lt, captions) : false;
    const U = rt.mat.uniforms;
    for (const k of Object.keys(o)) {
      if (k === "tint" || k === "shadowTint") (U[k].value as THREE.Vector3).set(...o[k]);
      else if (U[k]) U[k].value = (o as any)[k];
    }
    U.frame.value = Math.round(lt * 24);   // 噪声按 24 fps 换花样（和原版一致）
    U.hasSubs.value = hasSubs ? 1 : 0;
    rt.tex.forEach((t) => { t.needsUpdate = true; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, W, H, rt, t0, dur, captions]);
  return (
    <AbsoluteFill style={{ backgroundColor: "#000" }}>
      <ThreeCanvas width={W} height={H} linear flat orthographic camera={{ position: [0, 0, 1], near: 0.1, far: 10 }} gl={{ antialias: false, alpha: false }}>
        <mesh geometry={rt.geo} material={rt.mat} frustumCulled={false} />
      </ThreeCanvas>
      {children}
    </AbsoluteFill>
  );
};
