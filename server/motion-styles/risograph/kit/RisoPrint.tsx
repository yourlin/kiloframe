// <RisoPrint>：一镜一个。每帧调用 draw 在分版画布上画好，再交给印刷着色器"印"出来。
// 画面只由帧决定：draw 收到的 t = frame / fps，不要在 draw 里累加跨帧状态。
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { _bind, clear } from "./plate";
import { makeRisoMaterial } from "./shader";
import { INK_SETS, PAPER, PRINT, RGB } from "./theme";
import type { Offsets } from "./registration";
import { printSeed } from "./ease";

/** 水面倒影：y = 水面线，b = 水面下边界（px）；amp 摆幅、sep 倒影里的分版错位（0..1.7）、refl 倒影强度 */
export type Water = { y: number; b?: number; amp: number; t: number; sep: number; refl: number };

/** 这一帧怎么印（draw 的返回值，全部可选） */
export type PrintOpts = {
  /** 三版错位（px）；用 registration() 算 */
  off?: Offsets;
  /** 每版微旋转（rad） */
  rot?: [number, number, number];
  /** 上版开关 0..1、刷墨位置（px）；用 plates() 算 */
  gate?: [number, number, number];
  sweep?: [number, number, number];
  /** 印张序号（墨粒沸腾），默认 floor(t·12) */
  seed?: number;
  /** 纸张级随机（条纹、浓淡）：一镜一个值，只在换镜时变 */
  sheet?: number;
  boil?: number;
  grain?: number;
  /** 网点周期（1080p 下的 px），默认 7 */
  period?: number;
  angles?: [number, number, number];
  water?: Water | null;
};

export type DrawCtx = { t: number; frame: number; fps: number; W: number; H: number; /** 画面短边 / 1080 */ u: number };

export type RisoPrintProps = {
  /** 每帧在画版上作画；返回本帧的印刷参数 */
  draw: (c: DrawCtx) => PrintOpts | void;
  /** 三种油墨（RGB 0..255），默认 INK_SETS.classic（蓝 / 黄 / 荧光粉） */
  inks?: [RGB, RGB, RGB];
  /** 纸色，默认 #F6F1E6 */
  paper?: RGB;
  /** 本镜的纸张号（默认 0）：同一片子里每镜给不同的数，纸纹和墨色条纹就会换一张 */
  sheet?: number;
};

export const RisoPrint: React.FC<RisoPrintProps> = ({ draw, inks, paper, sheet = 0 }) => {
  const frame = useCurrentFrame();
  const { fps, width: W, height: H } = useVideoConfig();
  const u = Math.min(W, H) / 1080;
  const canvas = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    return c;
  }, [W, H]);
  const tex = useMemo(() => {
    const tx = new THREE.CanvasTexture(canvas);
    tx.flipY = false;
    tx.colorSpace = THREE.NoColorSpace;
    tx.minFilter = THREE.LinearFilter; tx.magFilter = THREE.LinearFilter; tx.generateMipmaps = false;
    return tx;
  }, [canvas]);
  const mat = useMemo(() => makeRisoMaterial(tex), [tex]);
  const geo = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  useEffect(() => () => { mat.dispose(); geo.dispose(); tex.dispose(); }, [mat, geo, tex]);

  // 本帧作画（同步，在渲染期间完成）
  const ctx = canvas.getContext("2d", { alpha: false }) as CanvasRenderingContext2D;
  _bind(ctx, W, H);
  clear();
  const t = frame / fps;
  const o = (draw({ t, frame, fps, W, H, u }) || {}) as PrintOpts;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  tex.needsUpdate = true;

  const U = mat.uniforms;
  const ik = inks || INK_SETS.classic;
  const pp = paper || PAPER;
  U.uRes.value.set(W, H);
  U.uPx.value = u;
  const off = o.off || [[0, 0], [0, 0], [0, 0]];
  (U.uOff.value as THREE.Vector2[]).forEach((v, i) => v.set(off[i][0], off[i][1]));
  U.uRot.value = o.rot || PRINT.rot;
  U.uAng.value = o.angles || PRINT.angles;
  (U.uInk.value as THREE.Vector3[]).forEach((v, i) => v.set(ik[i][0] / 255, ik[i][1] / 255, ik[i][2] / 255));
  U.uPaper.value.set(pp[0] / 255, pp[1] / 255, pp[2] / 255);
  U.uSeed.value = o.seed ?? printSeed(t);
  U.uSheet.value = o.sheet ?? sheet * 3.7;
  U.uBoil.value = o.boil ?? PRINT.boil;
  U.uGrain.value = o.grain ?? PRINT.grain;
  U.uPeriod.value = (o.period ?? PRINT.period) * u;
  U.uGate.value = o.gate || [1, 1, 1];
  U.uSweep.value = o.sweep || [1e5, 1e5, 1e5];
  const w = o.water || null;
  U.uWaterY.value = w ? w.y : -1;
  U.uWaterAmp.value = w ? w.amp : 0;
  U.uWaterT.value = w ? w.t : 0;
  U.uWaterSep.value = w ? w.sep : 0;
  U.uRefl.value = w ? w.refl : 0;
  U.uWaterB.value = w ? w.b ?? 1e5 : 0;

  return (
    <ThreeCanvas width={W} height={H} gl={{ antialias: false, preserveDrawingBuffer: true }} flat linear style={{ position: "absolute", inset: 0 }}>
      <mesh geometry={geo} material={mat} frustumCulled={false} />
    </ThreeCanvas>
  );
};
