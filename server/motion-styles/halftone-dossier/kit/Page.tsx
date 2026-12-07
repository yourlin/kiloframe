// 纸页：DossierShot 是一镜的根（滤镜、纸张、灰尘斑点盖在最上面）；Page 是一个画面（底色 + 二维相机）。
import React from "react";
import { AbsoluteFill, Img, random, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C } from "./theme";
import { E, beatPulse, lerp, seg, shakeAt, Shake, useBox, useT } from "./motion";

/** 全局滤镜：hd-boil（角色线条抖动 + 油墨颗粒，每 0.1 秒换种子）、hd-stamp（印章墨色）、hd-ink（只吃一点墨） */
const Filters: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const seed = 1 + (Math.floor((f / fps) * 10) % 40);
  return (
    <svg width={0} height={0} style={{ position: "absolute" }}>
      <defs>
        <filter id="hd-boil" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency={0.022} numOctaves={2} seed={seed} result="w" />
          <feDisplacementMap in="SourceGraphic" in2="w" scale={5} xChannelSelector="R" yChannelSelector="G" result="d" />
          <feTurbulence type="fractalNoise" baseFrequency={0.75} numOctaves={2} seed={4} result="g" />
          <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -22 15.2" result="gm" />
          <feComposite in="d" in2="gm" operator="in" />
        </filter>
        <filter id="hd-stamp" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency={0.04} numOctaves={3} seed={11} result="w" />
          <feDisplacementMap in="SourceGraphic" in2="w" scale={7} xChannelSelector="R" yChannelSelector="G" result="d" />
          <feTurbulence type="fractalNoise" baseFrequency={0.55} numOctaves={3} seed={21} result="g" />
          <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -9 5.9" result="gm" />
          <feComposite in="d" in2="gm" operator="in" />
        </filter>
        <filter id="hd-ink" x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency={0.7} numOctaves={2} seed={9} result="g" />
          <feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -22 15.4" result="gm" />
          <feComposite in="SourceGraphic" in2="gm" operator="in" />
        </filter>
      </defs>
    </svg>
  );
};

/** 纸张：斑驳 + 暗角 + 中缝折痕（一张图）和细噪点（平铺），正片叠底盖在一切之上，夜景也盖 */
export const Paper: React.FC = () => (
  <AbsoluteFill style={{ mixBlendMode: "multiply", pointerEvents: "none" }}>
    <Img src={staticFile("halftone-dossier/paper-base.webp")} style={{ width: "100%", height: "100%", objectFit: "fill" }} />
    <AbsoluteFill
      style={{ backgroundImage: `url(${staticFile("halftone-dossier/paper-noise.png")})`, backgroundRepeat: "repeat", mixBlendMode: "multiply" }}
    />
  </AbsoluteFill>
);

/** 灰尘斑点：每 2 帧换种子；520 个奶油色 + 90 个藏青色（按面积换算） */
export const Grain: React.FC<{ amount?: number }> = ({ amount = 1 }) => {
  const f = useCurrentFrame();
  const { W, H, u } = useBox();
  const k = Math.floor(f / 2);
  const area = (W * H) / (1920 * 1080);
  const n1 = Math.round(520 * area * amount);
  const n2 = Math.round(90 * area * amount);
  const dots: React.ReactNode[] = [];
  for (let i = 0; i < n1; i++) {
    const s = `g${k}-${i}`;
    dots.push(<circle key={s} cx={random(s + "x") * W} cy={random(s + "y") * H} r={(0.6 + random(s + "r") * 1.8) * u} fill="rgba(255,248,235,0.75)" />);
  }
  for (let i = 0; i < n2; i++) {
    const s = `n${k}-${i}`;
    dots.push(<circle key={s} cx={random(s + "x") * W} cy={random(s + "y") * H} r={(0.6 + random(s + "r") * 1.3) * u} fill="rgba(29,35,64,0.25)" />);
  }
  return (
    <AbsoluteFill style={{ pointerEvents: "none" }}>
      <svg width={W} height={H}>{dots}</svg>
    </AbsoluteFill>
  );
};

/** 一镜的根：放滤镜，里面一层层叠 Page / HUD / 字幕 / 转场，最上面盖纸张和灰尘 */
export const DossierShot: React.FC<{ children: React.ReactNode; bg?: string; grain?: number }> = ({ children, bg = C.paper, grain = 1 }) => (
  <AbsoluteFill style={{ background: bg, overflow: "hidden" }}>
    <Filters />
    {children}
    <Paper />
    {grain > 0 ? <Grain amount={grain} /> : null}
  </AbsoluteFill>
);

export type Zoom = { from?: number; to: number; start: number; end: number; ease?: "io" | "in" | "out"; cx?: number; cy?: number };

export type PageProps = {
  /** 底色：C.paper（亮）、C.night（夜景/秘密）、C.blue / C.pink（标题、高潮） */
  bg?: string;
  /** 震屏表：[秒, 振幅 px(1080p), 时长]，和印章、撞击、落地同一帧 */
  shakes?: Shake[];
  /** 鼓点脉冲：每多少秒一拍（0.5 = 120 BPM 的四分音符）；不给就不脉冲 */
  pulse?: number;
  /** 慢推：from→to（1→1.05～1.08），start～end 秒 */
  zoom?: Zoom;
  /** 横移（钉板横移）：[秒, x 偏移 px] 关键帧，io 缓动 */
  pan?: [number, number][];
  children?: React.ReactNode;
};

/** 一个画面：全屏 SVG，底色 + 二维相机组（震屏、脉冲、慢推、横移）。children 是 SVG 元素 */
export const Page: React.FC<PageProps> = ({ bg = C.paper, shakes = [], pulse, zoom, pan, children }) => {
  const t = useT();
  const { W, H, u } = useBox();
  const { dx, dy } = shakeAt(t, shakes, u);
  const p = pulse ? beatPulse(t, pulse) : 1;
  let z = 1;
  let zx = W / 2;
  let zy = H * 0.52;
  if (zoom) {
    // nosemgrep: unsafe-dynamic-method -- fixed easing table keyed by a typed EaseName; scene code is trusted render code
    const e = E[zoom.ease ?? "io"];
    z = lerp(zoom.from ?? 1, zoom.to, e(seg(t, zoom.start, zoom.end)));
    zx = zoom.cx ?? zx;
    zy = zoom.cy ?? zy;
  }
  let px = 0;
  if (pan && pan.length) {
    px = pan[0][1];
    for (let i = 1; i < pan.length; i++) if (t >= pan[i - 1][0]) px = lerp(pan[i - 1][1], pan[i][1], E.io(seg(t, pan[i - 1][0], pan[i][0])));
  }
  const s = z * p;
  const tx = dx + zx * (1 - s) + px;
  const ty = dy + zy * (1 - s);
  return (
    <AbsoluteFill>
      <svg width={W} height={H} style={{ overflow: "hidden" }}>
        <rect x={-80} y={-80} width={W + 160} height={H + 160} fill={bg} />
        <g transform={`translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(4)})`}>{children}</g>
      </svg>
    </AbsoluteFill>
  );
};

/** 全屏 SVG 层（HUD、字幕、转场之外自己画东西时用；不跟相机动） */
export const Layer: React.FC<{ children?: React.ReactNode; blend?: "multiply" | "normal" }> = ({ children, blend = "normal" }) => {
  const { W, H } = useBox();
  return (
    <AbsoluteFill style={{ pointerEvents: "none", mixBlendMode: blend }}>
      <svg width={W} height={H}>{children}</svg>
    </AbsoluteFill>
  );
};
