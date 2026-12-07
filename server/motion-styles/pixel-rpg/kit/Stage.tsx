// Stage.tsx — 像素舞台：每帧在原生分辨率（横屏 320×180、竖屏 180×320）的索引缓冲上画，
// 过查找表转成 RGB，再 ×6 最近邻放大到成片尺寸。画面只由 useCurrentFrame() 决定。
import React, { useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FB, LUT, Lut, Region, T, layer, presentFB } from "./px";
import { CJK_FONT } from "./font";
import { Caption, CaptionOpts, captionBox } from "./ui";
import { SAFE, safeCenterX } from "../../slate/captions";

/** 每帧交给 draw 的东西 */
export type PixelFrame = {
  /** 本帧的索引缓冲（已清成 C.ink） */
  fb: FB;
  /** 镜头内秒数 = frame / fps */
  t: number;
  frame: number; fps: number;
  /** 镜头总秒数 */
  dur: number;
  /** 原生宽高（横屏 320×180，竖屏 180×320） */
  W: number; H: number;
  portrait: boolean;
};
/** draw 的返回值：怎么把索引变成颜色。什么都不返回 = 全片 LUT.full */
export type Present = {
  /** 查找表（LUT.full / faded / gb4 / nes / c16 …，或 darken / whiten 的结果） */
  lut?: Lut;
  /** 第二张表 + 逐像素选择（颜色回涨的抖动波：floodPick） */
  lutB?: Lut; pick?: (x: number, y: number) => boolean;
  /** 区域换表（存档缩略图、字幕框） */
  regions?: Region[];
  /** RGB 级后期（马赛克、震动）：原地改 u32 */
  post?: (u32: Uint32Array, W: number, H: number) => void;
  /** 直接给出整帧 RGB（转场：thumbExpand / encounterSwirl / mosaicCross 的结果）；给了就忽略上面几项 */
  u32?: Uint32Array;
  /** 字幕要不要画在这一帧（转场的白闪里可以 false） */
  captions?: boolean;
};
export type PixelStageProps = {
  draw: (p: PixelFrame) => Present | void;
  /** 字幕分句（captionsOf("01")）；有就在底部画常驻对话框 */
  captions?: Caption[];
  /** 字幕框的样式：皮肤、头像、名字牌、单独的查找表 */
  caption?: CaptionOpts;
  /** 放大倍数，默认按短边 180 原生像素算（1080p = 6） */
  scale?: number;
  /** 只在预览竖屏排版时用：覆盖画布尺寸（默认用 useVideoConfig 的宽高） */
  size?: { width: number; height: number };
};

let fontsReady = false;
/** 像素舞台：唯一的画布。所有场景、UI、字幕都画进 draw 里的 fb */
export const PixelStage: React.FC<PixelStageProps> = ({ draw, captions, caption, scale, size }) => {
  const frame = useCurrentFrame();
  const vc = useVideoConfig();
  const { fps, durationInFrames } = vc;
  const width = size?.width ?? vc.width, height = size?.height ?? vc.height;
  const ref = useRef<HTMLCanvasElement>(null);
  const lo = useRef<HTMLCanvasElement | null>(null);
  const [handle] = useState(() => (fontsReady ? null : delayRender("pixel-rpg fonts")));
  const [ready, setReady] = useState(fontsReady);
  useLayoutEffect(() => {
    if (fontsReady) return;
    const fin = () => { fontsReady = true; setReady(true); if (handle !== null) continueRender(handle); };
    if (typeof document === "undefined" || !document.fonts) { fin(); return; }
    document.fonts.load(`bold 12px ${CJK_FONT}`, "中文字幕").then(fin, fin);
  }, [handle]);

  const S = scale ?? Math.max(1, Math.round(Math.min(width, height) / 180));
  const W = Math.ceil(width / S), H = Math.ceil(height / S);
  useLayoutEffect(() => {
    if (!ready || !ref.current) return;
    const fb = new FB(W, H); fb.clear(C.ink);
    const t = frame / fps;
    const pr = draw({ fb, t, frame, fps, dur: durationInFrames / fps, W, H, portrait: H > W }) || {};
    let u32: Uint32Array;
    if (pr.u32) u32 = pr.u32.slice();
    else {
      u32 = presentFB(fb, pr.lut || LUT.full, pr.lutB || null, pr.pick || null, pr.regions || []);
      if (pr.post) pr.post(u32, W, H);
    }
    // 字幕框画在单独一层、最后叠上（不受马赛克和震动影响）；颜色跟画面的表，或 caption.lut
    if (captions && pr.captions !== false) {
      const cap = layer(W, H);
      // 设了安全区时：框底抬到 SAFE.bottom + 24u 以上、宽度收进左右安全边、按安全区中线居中（换算成原生像素）
      const co: CaptionOpts = { ...(caption || {}), lut: null };
      const u = Math.min(width, height) / 1080, offX = Math.floor((width - W * S) / 2), offY = Math.floor((height - H * S) / 2);
      if (SAFE.bottom && co.y === undefined) co.bottom = Math.ceil(H - (height - SAFE.bottom - 24 * u - offY) / S);
      if (SAFE.left + SAFE.right && co.x === undefined && co.w === undefined) {
        const X0 = co.skin === "gb" ? 3 : 8;
        co.w = Math.min(W - 2 * X0, Math.floor((width - SAFE.left - SAFE.right - 24 * u) / S));
        co.x = Math.round((safeCenterX(width) - offX) / S - co.w / 2);
      }
      captionBox(cap, captions, t, co);
      const L = caption?.lut || pr.lut || LUT.full;
      for (let i = 0; i < cap.d.length; i++) if (cap.d[i] !== T) u32[i] = L[cap.d[i]];
    }
    if (!lo.current) lo.current = document.createElement("canvas");
    const c = lo.current; c.width = W; c.height = H;
    const g = c.getContext("2d")!;
    const img = g.createImageData(W, H);
    new Uint32Array(img.data.buffer).set(u32);
    g.putImageData(img, 0, 0);
    const o = ref.current.getContext("2d")!;
    o.imageSmoothingEnabled = false;
    o.fillStyle = "#000"; o.fillRect(0, 0, width, height);
    o.drawImage(c, Math.floor((width - W * S) / 2), Math.floor((height - H * S) / 2), W * S, H * S);
  });
  return (
    <AbsoluteFill style={{ backgroundColor: "#000", width, height }}>
      <canvas ref={ref} width={width} height={height} style={{ width, height, imageRendering: "pixelated" }} />
    </AbsoluteFill>
  );
};

/** 把一个画面单独画一遍得到 RGB（转场的 A、B 两边用）：paint 可以返回区域换表（存档缩略图） */
export function snap(W: number, H: number, paint: (fb: FB) => Region[] | void, lut: Lut = LUT.full): Uint32Array {
  const fb = new FB(W, H); fb.clear(C.ink);
  const regs = paint(fb) || [];
  return presentFB(fb, lut, null, null, regs);
}
