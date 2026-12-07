// <ImpastoShot>：一个镜头唯一的画布。
// 第 1 遍：把 layers 里的底色和笔触按顺序画进 2 倍超采样的两张图（颜色 + 颜料高度）；
// 第 2 遍：侧光照高度场、露画布纹、暗角和调色，画到屏幕。全部在一个 <ThreeCanvas> 里，按帧决定，不用 useFrame。
import React, { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { F, SEGS, STROKE_VS, STROKE_FS, UNDER_VS, UNDER_FS, COMP_VS, COMP_FS, RGB } from "./engine";
import type { Layer, Cam, Plate } from "./painter";
import type { Affine } from "./math";
import { FONT } from "./theme";

/** 后期（光和调色）参数 */
export interface Post {
  /** 光的方向 [x 向右, y 向下, z 朝外] */
  light: [number, number, number];
  /** 浮雕强度（掠射光时 7.5） */
  norm: number;
  amb: number;
  dif: number;
  spec: number;
  shin: number;
  ao: number;
  /** 露出的画布底色 */
  ground: RGB;
  lift: RGB;
  gain: RGB;
  sat: number;
  expo: number;
  vig: number;
  contrast: number;
  /** 薄处的画布纹 */
  weave: number;
  lightCol: RGB;
}
export const POST_DEFAULT: Post = {
  light: [-0.55, -0.6, 0.7], norm: 3.2, amb: 0.8, dif: 0.28, spec: 0.16, shin: 30, ao: 1.2,
  ground: [0.46, 0.4, 0.33], lift: [0, 0, 0], gain: [1, 1, 1], sat: 1, expo: 1, vig: 0.22, contrast: 1, weave: 0.12, lightCol: [1, 0.97, 0.9],
};
/** 两种基础调子：grey 灰色雨天（湿、高光略强），warm 暖色 */
export const LOOK: Record<"grey" | "warm", Partial<Post>> = {
  grey: { expo: 1.0, sat: 1, contrast: 1.04, vig: 0.3, spec: 0.3, shin: 26, lift: [0.02, 0.02, 0.03] },
  warm: { expo: 1.02, sat: 1.06, contrast: 1.04, vig: 0.26, spec: 0.26, shin: 26 },
};
/** 掠射侧光：k=0 时太阳压到很低、每道刀脊都亮起来，k→1 回落到常态。k 一般是 seg(t, 高潮, 高潮 + 2.2) */
export function rakingLight(k: number): Partial<Post> {
  const e = k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k);
  const l = (a: number, b: number) => a + (b - a) * e;
  return { light: [l(-0.95, -0.55), l(-0.15, -0.6), l(0.22, 0.7)], norm: l(7.5, 3.4), expo: l(1.16, 1.05), lightCol: [1, 0.9, 0.74], spec: 0.3 };
}

// ---- 画板缓存：同一个 id 在一个渲染页里只建一次
const plateCache = new Map<string, Plate>();
/** 建画板（很慢，只建一次）。id 要全片唯一，build 返回 buildPlate()/makePlate() 的结果 */
export function usePlate(id: string, build: () => Plate): Plate {
  return useMemo(() => {
    let p = plateCache.get(id);
    if (!p) {
      p = build();
      plateCache.set(id, p);
    }
    return p;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
}

// ---- GL 资源
const STRIP = (() => {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= SEGS; i++) {
    const u = i / SEGS;
    pos.push(u, -1, u, 1);
  }
  for (let i = 0; i < SEGS; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
  }
  return { pos: new Float32Array(pos), idx };
})();

const premulBlend = {
  transparent: true,
  depthTest: false,
  depthWrite: false,
  side: THREE.DoubleSide,
  blending: THREE.CustomBlending,
  blendEquation: THREE.AddEquation,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
  blendSrcAlpha: THREE.OneFactor,
  blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
} as const;

const setM = (m: THREE.Matrix3, M?: Affine) => {
  const a = M || [1, 0, 0, 1, 0, 0];
  m.set(a[0], a[2], a[4], a[1], a[3], a[5], 0, 0, 1);
};
const setCam = (v: THREE.Vector4, cam: Cam | undefined, W: number, H: number) => {
  const c = cam || { x: W / 2, y: H / 2, zoom: 1, rot: 0 };
  v.set(c.x, c.y, c.zoom, c.rot || 0);
};

interface StrokeEntry {
  kind: "strokes";
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
  geo: THREE.InstancedBufferGeometry;
  buf: THREE.InstancedInterleavedBuffer;
  cap: number;
  last: Float32Array | null;
}
interface UnderEntry {
  kind: "under";
  mesh: THREE.Mesh;
  mat: THREE.RawShaderMaterial;
}
type Entry = StrokeEntry | UnderEntry;

function strokeGeo(cap: number) {
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(STRIP.pos, 2));
  geo.setIndex(STRIP.idx);
  const buf = new THREE.InstancedInterleavedBuffer(new Float32Array(cap * F), F, 1);
  buf.setUsage(THREE.DynamicDrawUsage);
  for (let i = 0; i < 5; i++) geo.setAttribute("a" + i, new THREE.InterleavedBufferAttribute(buf, 4, i * 4));
  geo.instanceCount = 0;
  return { geo, buf };
}
function makeStroke(ss: number): StrokeEntry {
  const { geo, buf } = strokeGeo(1024);
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: STROKE_VS,
    fragmentShader: STROKE_FS,
    uniforms: {
      uM: { value: new THREE.Matrix3() }, uCam: { value: new THREE.Vector4() }, uView: { value: new THREE.Vector2() }, uWidMul: { value: 1 },
      uT: { value: 0 }, uReveal: { value: -1e6 }, uAppear: { value: -1e6 }, uAppDur: { value: 0.15 }, uRevDur: { value: 0.2 }, uAlpha: { value: 1 },
      uHgt: { value: 1 }, uGrey: { value: 1 }, uWet: { value: 0.3 }, uRun: { value: 1 }, uSS: { value: ss }, uTint: { value: new THREE.Vector3() },
    },
    ...premulBlend,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { kind: "strokes", mesh, mat, geo, buf, cap: 1024, last: null };
}
const UNDER_GEO = (() => {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 2, 1, 3]);
  return g;
})();
function makeUnder(): UnderEntry {
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: UNDER_VS,
    fragmentShader: UNDER_FS,
    uniforms: {
      uM: { value: new THREE.Matrix3() }, uCam: { value: new THREE.Vector4() }, uView: { value: new THREE.Vector2() }, uSize: { value: new THREE.Vector2() },
      uImg: { value: null }, uT: { value: 0 }, uReveal: { value: -1e6 }, uGrey: { value: 1 }, uAlpha: { value: 1 }, uTint: { value: new THREE.Vector3() }, uRevC: { value: new THREE.Vector3() },
    },
    ...premulBlend,
  });
  const mesh = new THREE.Mesh(UNDER_GEO, mat);
  mesh.frustumCulled = false;
  return { kind: "under", mesh, mat };
}
const texCache = new WeakMap<HTMLCanvasElement, THREE.Texture>();
function canvasTex(c: HTMLCanvasElement) {
  let t = texCache.get(c);
  if (!t) {
    t = new THREE.CanvasTexture(c);
    t.flipY = false;
    t.premultiplyAlpha = false;
    t.generateMipmaps = false;
    t.minFilter = THREE.LinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.colorSpace = THREE.NoColorSpace;
    texCache.set(c, t);
  }
  return t;
}

const Engine: React.FC<{ layers: Layer[]; post: Post; W: number; H: number; ss: number }> = ({ layers, post, W, H, ss }) => {
  const IW = Math.round(W * ss);
  const IH = Math.round(H * ss);
  const off = useMemo(() => ({ scene: new THREE.Scene(), cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1) }), []);
  const rt = useMemo(() => {
    const r = new THREE.WebGLRenderTarget(IW, IH, { count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    return r;
  }, [IW, IH]);
  const pool = useRef<Entry[]>([]);
  const comp = useMemo(
    () =>
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: COMP_VS,
        fragmentShader: COMP_FS,
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uC: { value: null }, uH: { value: null }, uTex: { value: new THREE.Vector2() }, uL: { value: new THREE.Vector3() },
          uNorm: { value: 0 }, uAmb: { value: 0 }, uDif: { value: 0 }, uSpec: { value: 0 }, uShin: { value: 30 }, uAO: { value: 1 }, uAspect: { value: 1.78 }, uSS: { value: ss },
          uGround: { value: new THREE.Vector3() }, uLift: { value: new THREE.Vector3() }, uGain: { value: new THREE.Vector3() },
          uSat: { value: 1 }, uExpo: { value: 1 }, uVig: { value: 0 }, uContrast: { value: 1 }, uWeave: { value: 0 }, uLightCol: { value: new THREE.Vector3() },
        },
      }),
    [ss],
  );
  const quad = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  useEffect(
    () => () => {
      rt.dispose();
    },
    [rt],
  );
  useEffect(
    () => () => {
      for (const e of pool.current) {
        if (e.kind === "strokes") e.geo.dispose();
        e.mat.dispose();
      }
      comp.dispose();
      quad.dispose();
    },
    [comp, quad],
  );

  // ---- 按这一帧的 layers 准备离屏场景
  const P = pool.current;
  for (let i = 0; i < layers.length; i++) {
    const L = layers[i];
    let e = P[i];
    if (!e || e.kind !== L.kind) {
      if (e) {
        off.scene.remove(e.mesh);
        if (e.kind === "strokes") e.geo.dispose();
        e.mat.dispose();
      }
      e = L.kind === "strokes" ? makeStroke(ss) : makeUnder();
      P[i] = e;
      off.scene.add(e.mesh);
    }
    e.mesh.visible = true;
    e.mesh.renderOrder = i;
    const u = e.mat.uniforms;
    if (e.kind === "strokes" && L.kind === "strokes") {
      if (e.last !== L.data) {
        const n = L.data.length / F;
        if (n > e.cap) {
          const cap = Math.ceil(n * 1.5);
          e.geo.dispose();
          const g = strokeGeo(cap);
          e.geo = g.geo;
          e.buf = g.buf;
          e.cap = cap;
          e.mesh.geometry = g.geo;
        }
        (e.buf.array as Float32Array).set(L.data);
        e.buf.needsUpdate = true;
        e.geo.instanceCount = n;
        e.last = L.data;
      }
      const o = L.o;
      setM(u.uM.value, o.M);
      setCam(u.uCam.value, o.cam, W, H);
      u.uView.value.set(W, H);
      u.uT.value = o.t ?? 0;
      u.uReveal.value = o.reveal ?? -1e6;
      u.uRevDur.value = o.revDur ?? 0.2;
      u.uAppear.value = o.appear ?? -1e6;
      u.uAppDur.value = o.appDur ?? 0.15;
      u.uAlpha.value = o.alpha ?? 1;
      u.uHgt.value = o.hgt ?? 1;
      u.uGrey.value = o.grey ?? 1;
      u.uWet.value = o.wet ?? 0.3;
      u.uWidMul.value = o.widMul ?? 1;
      u.uRun.value = o.run ?? 1;
      const tn = o.tint || [0.96, 0.99, 1.04];
      u.uTint.value.set(tn[0], tn[1], tn[2]);
    } else if (e.kind === "under" && L.kind === "under") {
      const o = L.o;
      setM(u.uM.value, o.M);
      setCam(u.uCam.value, o.cam, W, H);
      u.uView.value.set(W, H);
      u.uSize.value.set(L.w, L.h);
      u.uImg.value = canvasTex(L.tex);
      u.uT.value = o.t ?? 0;
      u.uReveal.value = o.reveal ?? -1e6;
      u.uGrey.value = o.grey ?? 1;
      u.uAlpha.value = o.alpha ?? 1;
      const tn = o.tint || [0.96, 0.99, 1.04];
      u.uTint.value.set(tn[0], tn[1], tn[2]);
      const rc = o.revC || [0, 0, 0];
      u.uRevC.value.set(rc[0], rc[1], rc[2]);
    }
  }
  for (let i = layers.length; i < P.length; i++) P[i].mesh.visible = false;

  // ---- 合成参数
  const cu = comp.uniforms;
  cu.uC.value = rt.textures[0];
  cu.uH.value = rt.textures[1];
  cu.uTex.value.set(1 / IW, 1 / IH);
  cu.uL.value.set(...post.light);
  cu.uNorm.value = post.norm;
  cu.uAmb.value = post.amb;
  cu.uDif.value = post.dif;
  cu.uSpec.value = post.spec;
  cu.uShin.value = post.shin;
  cu.uAO.value = post.ao;
  cu.uAspect.value = W / H;
  cu.uGround.value.set(...post.ground);
  cu.uLift.value.set(...post.lift);
  cu.uGain.value.set(...post.gain);
  cu.uSat.value = post.sat;
  cu.uExpo.value = post.expo;
  cu.uVig.value = post.vig;
  cu.uContrast.value = post.contrast;
  cu.uWeave.value = post.weave;
  cu.uLightCol.value.set(...post.lightCol);

  const cc = useMemo(() => new THREE.Color(), []);
  return (
    <mesh
      geometry={quad}
      material={comp}
      frustumCulled={false}
      onBeforeRender={(renderer) => {
        // 第 1 遍：离屏画笔触（嵌套渲染，和 three 自带的 Reflector 同一写法）
        const prevRT = renderer.getRenderTarget();
        renderer.getClearColor(cc);
        const prevA = renderer.getClearAlpha();
        const prevAuto = renderer.autoClear;
        renderer.setRenderTarget(rt);
        renderer.setClearColor(0x000000, 0);
        renderer.autoClear = true;
        renderer.render(off.scene, off.cam);
        renderer.setRenderTarget(prevRT);
        renderer.setClearColor(cc, prevA);
        renderer.autoClear = prevAuto;
      }}
    />
  );
};

export interface ImpastoShotProps {
  /** 这一帧的绘制清单（Painter.layers） */
  layers: Layer[];
  /** 光和调色，在 POST_DEFAULT 上覆盖，常用 {...LOOK.grey} */
  post?: Partial<Post>;
  /** 超采样倍数，默认 2（保住刀口；不要低于 2） */
  ss?: number;
  /** 画面上方的 DOM 层：清晰小字、字幕 */
  children?: React.ReactNode;
}
/** 一个镜头的画布 + 上方的 DOM 层（清晰小字、字幕） */
export const ImpastoShot: React.FC<ImpastoShotProps> = ({ layers, post, ss = 2, children }) => {
  const { width, height } = useVideoConfig();
  const p: Post = { ...POST_DEFAULT, ...(post || {}) };
  return (
    <AbsoluteFill style={{ backgroundColor: "#2a2630", fontFamily: FONT }}>
      <ThreeCanvas width={width} height={height} gl={{ antialias: false, alpha: false, preserveDrawingBuffer: true }}>
        <Engine layers={layers} post={p} W={width} H={height} ss={ss} />
      </ThreeCanvas>
      {children}
    </AbsoluteFill>
  );
};
