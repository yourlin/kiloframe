// 木刻版画组件库 · Remotion 组件：每帧按 useCurrentFrame() 整版重画一张画布（刻版 → 印刷），不留跨帧状态
import React, { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { canvas } from "./lib";
import { Press, layoutOf, Cam, Caption, Draw, Layout, captionAt, jolt, regJolt, pullTo, peelTo, PULL } from "./stage";
import { PAPER } from "./carve";
import { SAFE, safeCenterX } from "../../slate/captions";
import type { PrintOpts } from "./print";

/** 镜头里常用的量：W、H、版面 L（图幅 IMG、字幕位置、倍数 k）、帧号 f、秒 t、fps */
export function useWoodcut(): { W: number; H: number; L: Layout; f: number; t: number; fps: number; dur: number } {
  const f = useCurrentFrame();
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const lay = useMemo(() => layoutOf(width, height), [width, height]);
  return { W: width, H: height, L: lay, f, t: f / fps, fps, dur: durationInFrames / fps };
}

export type PaintCtx = { press: Press; g: CanvasRenderingContext2D; t: number; f: number; fps: number; W: number; H: number; L: Layout };

/** 最底层：给你一台印刷工作台和目标画布，每帧调用 paint 自己合成（多张印张、揭纸、自定义转场时用） */
export const WoodcutCanvas: React.FC<{ paint: (ctx: PaintCtx) => void; style?: React.CSSProperties }> = ({ paint, style }) => {
  const f = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  const press = useMemo(() => new Press(W, H), [W, H]);
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const g = cv.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    g.fillStyle = PAPER; g.fillRect(0, 0, W, H);
    paint({ press, g, t: f / fps, f, fps, W, H, L: press.L });
  });
  return (
    <AbsoluteFill style={{ backgroundColor: PAPER, ...style }}>
      <canvas ref={ref} width={W} height={H} style={{ width: "100%", height: "100%" }} />
    </AbsoluteFill>
  );
};

export type PlateDraw = (m: CanvasRenderingContext2D, c: CanvasRenderingContext2D, t: number) => void;
type Common = {
  /** 版面坐标里画这一帧：m = 刻版蒙版（底已经是黑木版，画白 = 刻掉），c = 色版（alpha），t = 镜头内秒数 */
  draw: PlateDraw;
  /** 相机（版面坐标），或按秒数给出 */
  cam?: Cam | ((t: number) => Cam);
  /** 版面大小（默认 = 图幅 L.IMG 的宽高） */
  pw?: number; ph?: number;
  /** 字幕（startMs/endMs 相对镜头开头） */
  captions?: Caption[];
};
const camAt = (cam: Common["cam"], t: number): Cam => (typeof cam === "function" ? cam(t) : cam || {});

/**
 * 印好的一张（纸面模式）：纸边 + 图幅 + 底边字幕。默认镜头头两帧有"新的一次印刷"的错位（impression）。
 * plate = 这一片唯一的颜色（色版只印在刻白的地方）
 */
export const WoodcutPrint: React.FC<Common & Omit<PrintOpts, "mode"> & { impression?: boolean; mirror?: boolean; full?: boolean }> = (p) => {
  const { draw, cam, captions, impression = true, ...o } = p;
  return (
    <WoodcutCanvas paint={({ press, g, t }) => {
      press.printTo(g, (m, c) => draw(m, c, t), {
        ...o, cam: camAt(cam, t), caption: captionAt(captions, t),
        jolt: impression ? jolt(t) : [0, 0], reg: impression ? (o.reg ? (t < 2 / 24 ? regJolt(t) : o.reg) : regJolt(t)) : o.reg,
      });
    }} />
  );
};

/** 上了墨的木版本身（木版模式）：黑亮的版面、刻槽里露出木色，放在深色木桌上。画面左右镜像（木版是反的），反字也是这样来的 */
export const WoodcutBlock: React.FC<Common & { sheen?: number; mirror?: boolean; wetX?: number }> = ({ draw, cam, pw, ph, captions, sheen, mirror, wetX }) => (
  <WoodcutCanvas paint={({ press, g, t, L }) => {
    press.blockTo(g, (m, c) => draw(m, c, t), { cam: camAt(cam, t), pw, ph, sheen, mirror, wetX });
    const cp = captionAt(captions, t);
    if (cp) blockCaption(g, L, cp.text, cp.a);
  }} />
);
/** 木版镜头里的字幕：没有纸边，用纸色字压在底部的桌面上 */
function blockCaption(g: CanvasRenderingContext2D, L: Layout, text: string, a: number) {
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  g.font = `500 ${L.cap.size}px "Noto Sans CJK SC"`; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillStyle = `rgba(239,232,216,${0.9 * a})`; g.shadowColor = "rgba(0,0,0,.8)"; g.shadowBlur = 12 * L.k;
  // Inside a short-video app's safe zone when one is set
  const y = SAFE.bottom ? Math.min(L.cap.y, L.H - SAFE.bottom - 24 * L.k - L.cap.size / 2) : L.cap.y;
  if (SAFE.left + SAFE.right) g.fillText(text, safeCenterX(L.W), y, L.W - SAFE.left - SAFE.right - 24 * L.k);
  else g.fillText(text, L.W / 2, y);
  g.restore();
}

/**
 * 揭印：先是木版（block，镜像），at 秒起 2 秒：墨辊 → 落纸 → 木刷子 → 揭纸，之后是印张（print，正像）。
 * block 和 print 通常画同一套内容；print 的 t 从揭完开始继续走（可以接着推镜）
 */
export const PrintPull: React.FC<{
  block: PlateDraw; print: PlateDraw; at: number;
  blockCam?: Cam | ((t: number) => Cam); cam?: Cam | ((t: number) => Cam);
  captions?: Caption[]; plate?: string; sheen?: number; inkSeed?: number;
}> = ({ block, print, at, blockCam, cam, captions, plate, sheen, inkSeed }) => {
  const { width: W, height: H } = useVideoConfig();
  const front = useMemo(() => canvas(W, H), [W, H]);
  return (
    <WoodcutCanvas paint={({ press, g, t, L }) => {
      const lt = t - at;
      if (lt < 0) {
        press.blockTo(g, (m, c) => block(m, c, t), { cam: camAt(blockCam, t), sheen: sheen ?? 0.16 });
        const cp = captionAt(captions, t);
        if (cp) blockCaption(g, L, cp.text, cp.a);
        return;
      }
      const pt = Math.max(0, lt - PULL.dur);
      const [fc, fq] = front;
      fq.setTransform(1, 0, 0, 1, 0, 0);
      press.printTo(fq, (m, c) => print(m, c, pt), { cam: camAt(cam, pt), plate, inkSeed: inkSeed ?? 5, seed: 5, caption: lt >= PULL.dur ? captionAt(captions, t) : null });
      if (lt < PULL.dur) pullTo(press, g, lt, (m, c) => block(m, c, at), fc, { cam: camAt(blockCam, at), sheen });
      else g.drawImage(fc, 0, 0);
    }} />
  );
};

/**
 * 两张印张之间揭纸：from 那张从右边揭起翻走，露出 to。at 秒开始，dur 秒（默认 0.7）。
 * to 的 t 从揭完开始算。全片唯一的"软"转场；别的都用硬切（新的一次印刷）
 */
export const PlatePeel: React.FC<{
  from: PlateDraw; to: PlateDraw; at: number; dur?: number;
  fromCam?: Cam | ((t: number) => Cam); toCam?: Cam | ((t: number) => Cam);
  captions?: Caption[]; plate?: string; fromPlate?: string;
}> = ({ from, to, at, dur = 0.7, fromCam, toCam, captions, plate, fromPlate }) => {
  const { width: W, height: H } = useVideoConfig();
  const bufs = useMemo(() => [canvas(W, H), canvas(W, H)], [W, H]);
  return (
    <WoodcutCanvas paint={({ press, g, t }) => {
      const cp = captionAt(captions, t);
      if (t < at) { press.printTo(g, (m, c) => from(m, c, t), { cam: camAt(fromCam, t), plate: fromPlate ?? plate, caption: cp, jolt: jolt(t) }); return; }
      const bt = Math.max(0, t - at - dur);
      const [bc, bq] = bufs[1];
      press.printTo(bq, (m, c) => to(m, c, bt), { cam: camAt(toCam, bt), plate, caption: cp, inkSeed: 7, seed: 7 });
      if (t >= at + dur) { g.drawImage(bc, 0, 0); return; }
      const [ac, aq] = bufs[0];
      press.printTo(aq, (m, c) => from(m, c, at), { cam: camAt(fromCam, at), plate: fromPlate ?? plate, caption: null });
      peelTo(press, g, (t - at) / dur, ac, bc);
    }} />
  );
};

export type { Cam, Caption, Draw, Layout };
