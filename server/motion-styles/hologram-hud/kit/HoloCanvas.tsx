// 画布组件：每一帧按 useCurrentFrame() 整张重画（不累加跨帧状态）。甩镜时可以开运动模糊（子帧平均）。
import React, { useLayoutEffect, useMemo, useRef } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { Holo } from "./holo";
import { theme, Theme } from "./theme";

export type HoloFrame = {
  /** 这一镜的秒数（子帧时带小数偏移） */
  t: number;
  /** 这一镜的帧号（子帧时也是主帧号：乱码按它换） */
  frame: number;
  fps: number;
  W: number;
  H: number;
  /** 主题（颜色、u） */
  T: Theme;
  /** 主画面用的线框绘制器 */
  holo: Holo;
  /** 第二个绘制器（放大镜用） */
  holo2: Holo;
};

/**
 * <HoloCanvas hue={188} accent={38} draw={(ctx, f) => …} blur={(t) => 0~1} />
 * - draw：画一整帧（背景 → 投影台 → 主体 → 界面 → 暗角 → 故障）。只用 f 里的时间，不要存状态；
 * - blur：返回 0~1 的甩镜强度；> 0.05 时取 5 个子帧（180° 快门 = 半帧）平均成运动模糊。界面也会一起糊，原片只在甩镜那 0.5 秒里开。
 */
export const HoloCanvas: React.FC<{
  draw: (ctx: CanvasRenderingContext2D, f: HoloFrame) => void;
  hue?: number;
  accent?: number;
  blur?: (t: number) => number;
  subFrames?: number;
  style?: React.CSSProperties;
}> = ({ draw, hue = 188, accent = 38, blur, subFrames = 5, style }) => {
  const frame = useCurrentFrame();
  const { width: W, height: H, fps } = useVideoConfig();
  const ref = useRef<HTMLCanvasElement>(null);
  const kit = useMemo(() => {
    const mk = () => Object.assign(document.createElement("canvas"), { width: W, height: H });
    return { holo: new Holo(W, H), holo2: new Holo(W, H), acc: mk(), sub: mk() };
  }, [W, H]);
  const T = useMemo(() => theme(hue, accent, W, H), [hue, accent, W, H]);
  useLayoutEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    const t = frame / fps;
    const base: HoloFrame = { t, frame, fps, W, H, T, holo: kit.holo, holo2: kit.holo2 };
    const k = blur ? blur(t) : 0;
    if (k < 0.05) { draw(ctx, base); return; }
    const a = kit.acc.getContext("2d")!, sg = kit.sub.getContext("2d")!;
    const shutter = 0.5 / fps;
    a.globalCompositeOperation = "source-over";
    for (let i = 0; i < subFrames; i++) {
      const tk = t + (i / (subFrames - 1) - 0.5) * shutter;
      sg.setTransform(1, 0, 0, 1, 0, 0); sg.globalAlpha = 1; sg.globalCompositeOperation = "source-over";
      draw(sg, { ...base, t: tk });
      a.globalAlpha = 1 / (i + 1); a.drawImage(kit.sub, 0, 0);
    }
    a.globalAlpha = 1;
    ctx.drawImage(kit.acc, 0, 0);
  });
  return (
    <AbsoluteFill style={style}>
      <canvas ref={ref} width={W} height={H} style={{ width: "100%", height: "100%" }} />
    </AbsoluteFill>
  );
};
