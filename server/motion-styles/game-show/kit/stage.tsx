// 舞台：一个全屏 SVG（像素坐标 = 画面像素），外面包镜头冲击、切点白闪和结尾淡出。
// 布景：底色 + 同色图案（斜条纹 / 圆点 / 放射）+ 地面带。
import React from "react";
import { AbsoluteFill, useVideoConfig } from "remotion";
import { cutFlash, punchZoom, useT, type Punch } from "./beat";
import { FONT, K, OW, SETS, type SetLook, type SetName } from "./theme";

/** 版位（像素）。横屏、竖屏都按画面宽高算，镜头里不要自己写死坐标 */
export const useStage = () => {
  const { width: W, height: H } = useVideoConfig();
  const portrait = H > W;
  return {
    W,
    H,
    portrait,
    cx: W / 2,
    cy: H / 2,
    /** 地面带上沿：横屏 81.5%，竖屏 75% */
    floorY: Math.round(H * (portrait ? 0.75 : 0.815)),
    /** 年份横幅左上角 */
    banner: { x: Math.round(W * (portrait ? 0.05 : 0.04)), y: Math.round(H * (portrait ? 0.06 : 0.05)) },
    /** 判定字中心高度：横屏 28%，竖屏 30% */
    judgeY: Math.round(H * (portrait ? 0.3 : 0.28)),
    /** 安全区边距（5%） */
    safe: { x: Math.round(W * 0.05), y: Math.round(H * 0.05) },
    /** 底部字幕区上沿（字幕开着时，这条线以下只放字幕） */
    captionTop: Math.round(H * (portrait ? 0.86 : 0.85)),
  };
};

export type GameStageProps = {
  /** 镜头冲击（秒, 幅度） */
  punches?: Punch[];
  /** 硬切点（秒）：每个切点 0.08 秒白闪 */
  cuts?: number[];
  /** 淡出到藏青：[开始秒, 结束秒]。整片只在最后 0.8 秒用 */
  fadeOut?: [number, number];
  /** 字幕等不跟镜头冲击的 HTML/SVG 层 */
  overlay?: React.ReactNode;
  children?: React.ReactNode;
};

/** 镜头外壳：一个镜头的全部 SVG 画面放进 children */
export const GameStage: React.FC<GameStageProps> = ({ punches = [], cuts = [], fadeOut, overlay, children }) => {
  const t = useT();
  const { W, H } = useStage();
  const z = punchZoom(t, punches);
  const fl = cutFlash(t, cuts);
  const fo = fadeOut ? Math.max(0, Math.min(1, (t - fadeOut[0]) / (fadeOut[1] - fadeOut[0]))) : 0;
  return (
    <AbsoluteFill style={{ background: K.ol, fontFamily: FONT.sans }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }}>
        <g transform={`translate(${(W / 2) * (1 - z)} ${(H / 2) * (1 - z)}) scale(${z})`}>{children}</g>
      </svg>
      {overlay}
      {fl > 0 ? <AbsoluteFill style={{ background: "#FFFFFF", opacity: fl }} /> : null}
      {fo > 0 ? <AbsoluteFill style={{ background: K.navy, opacity: fo }} /> : null}
    </AbsoluteFill>
  );
};

/** 斜条纹：宽 w 的条，间隔 w，旋转 angle 度；scroll 像素/秒（常用 300，0 = 不动） */
export const Stripes: React.FC<{ color: string; w?: number; angle?: number; scroll?: number }> = ({
  color,
  w = 60,
  angle = -25,
  scroll = 0,
}) => {
  const t = useT();
  const { W, H } = useStage();
  const R = Math.hypot(W, H);
  let d = "";
  for (let x = -R; x < W + R; x += w * 2) d += `M${x} ${-R} h${w} v${H + 2 * R} h${-w} Z`;
  const off = scroll ? (t * scroll) % (w * 2) : 0;
  return (
    <g transform={`rotate(${angle} ${W / 2} ${H / 2}) translate(${off} 0)`}>
      <path d={d} fill={color} />
    </g>
  );
};

/** 错位圆点：每行错开半格；常用白色 18～25% 透明 */
export const Dots: React.FC<{ color: string; step?: number; r?: number; scroll?: number }> = ({
  color,
  step = 90,
  r = 12,
  scroll = 0,
}) => {
  const t = useT();
  const { W, H } = useStage();
  const off = scroll ? (t * scroll) % (step * 2) : 0;
  let d = "";
  for (let y = -step * 2; y < H + step * 2; y += step) {
    const row = Math.round(y / step);
    for (let x = (((row % 2) + 2) % 2) * (step / 2) - step * 2; x < W + step * 2; x += step)
      d += `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  }
  return <path d={d} fill={color} transform={`translate(${off} ${off / 2})`} />;
};

/** 放射光芒：n 条（一半上色），中心 (x, y)，每秒转 spin 度（常用 8～14） */
export const Rays: React.FC<{ color: string; n?: number; x?: number; y?: number; spin?: number }> = ({
  color,
  n = 28,
  x,
  y,
  spin = 14,
}) => {
  const t = useT();
  const { W, H } = useStage();
  const R = Math.hypot(W, H);
  let d = "";
  for (let i = 0; i < n; i += 2) {
    const a = (i / n) * Math.PI * 2;
    const da = Math.PI / n;
    d += `M0 0 L${Math.cos(a - da) * R} ${Math.sin(a - da) * R} L${Math.cos(a + da) * R} ${Math.sin(a + da) * R} Z`;
  }
  return (
    <g transform={`translate(${x ?? W / 2} ${y ?? H * 0.52}) rotate(${t * spin})`}>
      <path d={d} fill={color} />
    </g>
  );
};

/** 地面带：从 y 到画面底，深一档颜色，上沿一条 8px 墨线 */
export const Floor: React.FC<{ color: string; y?: number }> = ({ color, y }) => {
  const s = useStage();
  const fy = y ?? s.floorY;
  return (
    <g>
      <rect x={0} y={fy} width={s.W} height={s.H - fy} fill={color} />
      <line x1={0} y1={fy} x2={s.W} y2={fy} stroke={K.ol} strokeWidth={OW} />
    </g>
  );
};

export type GameSetProps = {
  /** 预设名或自定义 SetLook */
  set: SetName | SetLook;
  /** 换图案：不填用预设的 */
  kind?: SetLook["kind"];
  /** 要不要地面带（字卡类画面可以不要） */
  floor?: boolean;
  /** 条纹滚动速度（像素/秒），默认 0 */
  scroll?: number;
  /** 放射中心 */
  raysAt?: [number, number];
  /** 放射上叠一层白点（标题场常用） */
  dotsOver?: boolean;
};

/** 布景：底色 + 图案 + 地面带。一镜一个，相邻镜换色相 */
export const GameSet: React.FC<GameSetProps> = ({ set, kind, floor = true, scroll = 0, raysAt, dotsOver = false }) => {
  const s = useStage();
  const look: SetLook = typeof set === "string" ? SETS[set] : set;
  const k = kind ?? look.kind;
  return (
    <g>
      <rect x={0} y={0} width={s.W} height={s.H} fill={look.bg} />
      {k === "stripes" ? <Stripes color={look.pattern} w={55} angle={-20} scroll={scroll} /> : null}
      {k === "dots" ? <Dots color={look.pattern.startsWith("rgba") ? look.pattern : "rgba(255,255,255,0.22)"} /> : null}
      {k === "rays" ? <Rays color={look.pattern} x={raysAt?.[0]} y={raysAt?.[1]} /> : null}
      {dotsOver ? <Dots color="rgba(255,255,255,0.25)" /> : null}
      {floor ? <Floor color={look.floor} /> : null}
    </g>
  );
};
