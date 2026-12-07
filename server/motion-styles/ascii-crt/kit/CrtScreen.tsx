// 一台 CRT：每帧先在离屏画布上画字符（draw 回调），再经过单色磷光着色器显示。
// 一个镜头一块 <CrtScreen>，整个画面就是这块屏；字幕（logStrip）也在 draw 里画，和画面同一层扫描线和辉光。
import React, { useEffect, useMemo } from "react";
import * as THREE from "three";
import { ThreeCanvas } from "@remotion/three";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { makeCrtMaterial } from "./shader";
import { Term } from "./term";
import { CRT_DEFAULT, CrtParams, Phosphor, PHOSPHOR, RGB, SECOND } from "./theme";
import { seg } from "./motion";

export type CrtScreenProps = {
  /** 每帧画一次：term 是已经清成黑屏的网格画笔，t = 镜头内秒数，frame = 镜头内帧号 */
  draw: (term: Term, t: number, frame: number) => void;
  /** 磷光：'amber'（默认）/ 'green' / 'white'，或自定义 */
  phosphor?: keyof typeof PHOSPHOR | Phosphor;
  /** 第二色（G 通道的颜色），默认冰蓝白 #B8E0FF */
  second?: RGB;
  /** 开机进度 0~1（点 → 横线 → 全屏），默认 1；可以传函数按 t 算 */
  power?: number | ((t: number) => number);
  /** 关机进度 0~1（全屏 → 横线 → 点），默认 0 */
  off?: number | ((t: number) => number);
  /** 其余 CRT 参数（可以传函数按 t 算，比如推到屏幕外时改 zoom） */
  crt?: Partial<CrtParams> | ((t: number) => Partial<CrtParams>);
};

export const CrtScreen: React.FC<CrtScreenProps> = ({ draw, phosphor = "amber", second = SECOND.ice, power = 1, off = 0, crt }) => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const t = frame / fps;
  const { canvas, term, tex, mat, geo } = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d") as CanvasRenderingContext2D;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return { canvas, term: new Term(g, width, height), tex, mat: makeCrtMaterial(tex), geo: new THREE.PlaneGeometry(2, 2) };
  }, [width, height]);
  useEffect(
    () => () => {
      tex.dispose();
      mat.dispose();
      geo.dispose();
    },
    [tex, mat, geo],
  );

  // 画这一帧
  term.begin();
  draw(term, t, frame);
  term.g.globalCompositeOperation = "source-over";
  term.g.globalAlpha = 1;
  tex.needsUpdate = true;

  const P = typeof phosphor === "string" ? PHOSPHOR[phosphor] : phosphor;
  const o: CrtParams = { ...CRT_DEFAULT, ...(typeof crt === "function" ? crt(t) : crt ?? {}) };
  const u = mat.uniforms;
  u.res.value.set(width, height);
  u.frame.value = frame;
  u.scanPx.value = 3 * Math.max(1, Math.min(width, height) / 1080);
  u.curv.value = o.curv;
  u.zoom.value = o.zoom;
  u.scan.value = o.scan;
  u.glow.value = o.glow;
  u.halo.value = o.halo;
  u.beam.value = o.beam;
  u.noiseA.value = o.noise;
  u.flick.value = o.flick;
  u.corner.value = o.corner;
  u.refl.value = o.refl;
  u.expo.value = o.expo;
  u.secondSat.value = o.secondSat;
  u.power.value = typeof power === "function" ? power(t) : power;
  u.off.value = typeof off === "function" ? off(t) : off;
  u.pMid.value.set(...P.mid);
  u.pLo.value.set(...P.lo);
  u.pHi.value.set(...P.hi);
  u.glass.value.set(...P.glass);
  u.second.value.set(...second);
  void canvas;

  return (
    <ThreeCanvas
      width={width}
      height={height}
      style={{ position: "absolute", left: 0, top: 0, background: "#050403" }}
      flat
      linear
      gl={{ antialias: false, alpha: false, preserveDrawingBuffer: true }}
    >
      <mesh geometry={geo} material={mat} frustumCulled={false} />
    </ThreeCanvas>
  );
};

/** 开机曲线：t0 起 dur 秒从 0 到 1（旧版 .35 s → 1.05 s，dur = .7）。开机前曝光也要是 0：crt={{ expo: powerExpo(t, t0) }} */
export const powerOn = (t: number, t0 = 0.35, dur = 0.7) => seg(t, t0, t0 + dur);
/** 关机曲线：t0 起 dur 秒从 0 到 1（旧版 .6 s） */
export const powerOff = (t: number, t0: number, dur = 0.6) => seg(t, t0, t0 + dur);
/** 开机前整屏不亮（否则中心亮点会提前出现） */
export const powerExpo = (t: number, t0 = 0.35) => (t < t0 ? 0 : 1);
