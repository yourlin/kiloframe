// 舞台：米色地面 + 极淡等距点阵、整片外框（字体就绪、安全区参考线）、镜头尾部淡到米色。
import React, { useEffect, useState } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { onFontsReady, fontsReady } from "./fonts";
import { C30, CAPTION_TOP, GROUND, H, SAFE, U, W } from "./theme";
import { EASE, TIMING, prog } from "./motion";

export type IsoGroundProps = {
  /** 点阵间距（U 倍数，默认 4.2） */
  spacing?: number;
  /** 点阵平移（px），镜头平移时可让点阵跟着走一点，做出“地面在动”的感觉 */
  offset?: [number, number];
  /** 地面色，默认 #F2E6D0 */
  color?: string;
};
/** 米色地面 + 极淡等距点阵。<IsoFrame> 已自带一层；单独用时放在最底层 */
export const IsoGround: React.FC<IsoGroundProps> = ({ spacing = 4.2, offset = [0, 0], color = GROUND }) => {
  const sp = spacing * U, dx = sp * C30 * 2, dy = sp;
  const ox = ((offset[0] % dx) + dx) % dx, oy = ((offset[1] % dy) + dy) % dy;
  const dot = "rgba(46,37,34,.10)", r = U * 0.16;
  return (
    <AbsoluteFill style={{ backgroundColor: color }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <pattern id="iso-ground-dots" x={ox} y={oy} width={dx} height={dy} patternUnits="userSpaceOnUse">
            <circle cx={0} cy={0} r={r} fill={dot} />
            <circle cx={dx} cy={0} r={r} fill={dot} />
            <circle cx={0} cy={dy} r={r} fill={dot} />
            <circle cx={dx} cy={dy} r={r} fill={dot} />
            <circle cx={dx / 2} cy={dy / 2} r={r} fill={dot} />
          </pattern>
        </defs>
        <rect x={0} y={0} width={W} height={H} fill="url(#iso-ground-dots)" />
      </svg>
    </AbsoluteFill>
  );
};

export type IsoFrameProps = {
  children?: React.ReactNode;
  /** 显示安全区（5%）和字幕区参考线，只在调试时打开 */
  guides?: boolean;
  ground?: IsoGroundProps;
};
/**
 * 整片的根容器：地面常驻在最底层（镜头之间不会露出空白），字体就绪后才渲染内容。
 * 每个 Composition 的最外层放一个；镜头组件本身背景透明。
 */
export const IsoFrame: React.FC<IsoFrameProps> = ({ children, guides = false, ground }) => {
  const [ok, setOk] = useState(fontsReady());
  useEffect(() => onFontsReady(() => setOk(true)), []);
  return (
    <AbsoluteFill style={{ backgroundColor: GROUND, overflow: "hidden" }}>
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <IsoGround {...ground} />
      {ok ? children : null}
      {guides ? <SafeGuides /> : null}
    </AbsoluteFill>
  );
};

/** 安全区（红虚线）和字幕区（蓝底）参考线 */
export const SafeGuides: React.FC = () => (
  <AbsoluteFill style={{ pointerEvents: "none" }}>
    <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
      <rect x={SAFE.x} y={SAFE.y} width={SAFE.w} height={SAFE.h} fill="none" stroke="#E0457B" strokeWidth={2} strokeDasharray="12 8" />
      <rect x={0} y={CAPTION_TOP} width={W} height={H - CAPTION_TOP} fill="rgba(60,127,177,.12)" />
      <line x1={0} y1={CAPTION_TOP} x2={W} y2={CAPTION_TOP} stroke="#3C7FB1" strokeWidth={2} strokeDasharray="6 6" />
    </svg>
  </AbsoluteFill>
);

export type FadeCreamProps = {
  /** 从第几秒开始淡（默认 = 镜头时长 − 0.6 s） */
  at?: number;
  dur?: number;
  /** 也可以反过来：从米色淡入（镜头开头用，一般不需要） */
  reverse?: boolean;
};
/** 整帧淡到米色（章末最后一镜的最后 0.6 秒）。放在镜头内容最上层 */
export const FadeCream: React.FC<FadeCreamProps> = ({ at, dur = TIMING.fadeCream, reverse = false }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const t = frame / fps;
  const start = at ?? durationInFrames / fps - dur;
  const p = prog(t, start, dur, EASE.inOut);
  const a = reverse ? 1 - p : p;
  if (a <= 0) return null;
  return <AbsoluteFill style={{ backgroundColor: GROUND, opacity: a }} />;
};
