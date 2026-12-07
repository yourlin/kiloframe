// 舞台：近黑渐变底 + 冷光 + 发丝网格 + 暗角。舞台和网格自己不动，只跟摄影机走。
import React from "react";
import { AbsoluteFill } from "remotion";
import { AccentContext, ACCENTS, FONT, GRID, PAL, rgba, useStage } from "./theme";

export type KeynoteShotProps = {
  /** 唯一强调色，默认青柠 #B7F34A。一支片只用一种 */
  accent?: string;
  children?: React.ReactNode;
};
/** 镜头外壳：底色、默认字体、强调色。每个镜头最外层包它 */
export const KeynoteShot: React.FC<KeynoteShotProps> = ({ accent = ACCENTS.lime, children }) => (
  <AccentContext.Provider value={accent}>
    <AbsoluteFill style={{ background: PAL.bg0, fontFamily: FONT.ui, color: PAL.text, overflow: "hidden" }}>{children}</AbsoluteFill>
  </AccentContext.Provider>
);

/** 柔和径向光池。x, y, r 像素；a 中心不透明度 */
export const Glow: React.FC<{ x: number; y: number; r: number; color: string; a: number; blend?: boolean }> = ({ x, y, r, color, a, blend }) =>
  a <= 0 || r <= 0 ? null : (
    <div
      style={{
        position: "absolute", left: x - r, top: y - r, width: r * 2, height: r * 2, borderRadius: "50%",
        background: `radial-gradient(circle closest-side, ${rgba(color, a)} 0%, ${rgba(color, a * 0.35)} 45%, ${rgba(color, 0)} 100%)`,
        mixBlendMode: blend ? "screen" : undefined, pointerEvents: "none",
      }}
    />
  );

export type StageBgProps = {
  /** 上中部提亮 0~1.3（默认 1） */
  lift?: number;
  /** 右上冷光强度 0~1（默认 1 = 8%） */
  cool?: number;
  /** 整体压暗 0~1（冻结、片尾） */
  dark?: number;
};
/** 近黑舞台：#0A0B0F 底，上中（50%, 34%）径向提亮到 #151822，右上（78%, 12%）冷光 #3B4CCA 8% */
export const StageBg: React.FC<StageBgProps> = ({ lift = 1, cool = 1, dark = 0 }) => {
  const { W, H, u } = useStage();
  const cx = W * 0.5, cy = H * 0.34, R = Math.max(W, H) * 0.75;
  return (
    <AbsoluteFill style={{ background: PAL.bg0 }}>
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(circle ${R}px at ${cx}px ${cy}px, ${rgba(PAL.bg1, Math.min(1, 0.95 * lift))} 0%, ${rgba(PAL.bg0, 0)} 100%)` }} />
      <Glow x={W * 0.78} y={H * 0.12} r={900 * u} color={PAL.cool} a={0.08 * cool} />
      {dark > 0 ? <div style={{ position: "absolute", inset: 0, background: `rgba(4,5,7,${dark})` }} /> : null}
    </AbsoluteFill>
  );
};

export type GridProps = {
  /** 网格原点在屏幕上的位置（跟摄影机走时用 cam.proj 得到） */
  ox?: number;
  oy?: number;
  /** 缩放（摄影机放大倍数） */
  scale?: number;
  /** 整体透明度倍率 */
  alpha?: number;
  /** 模块（世界像素，默认 48 × u） */
  module?: number;
  /** 只画在这个矩形里 [x, y, w, h] */
  rect?: [number, number, number, number];
  /** 荷兰角（弧度），和摄影机一致 */
  rot?: number;
};
/** 发丝细网格：48px 一格，白 3.2%，每第 4 根 6% */
export const Grid: React.FC<GridProps> = ({ ox, oy, scale = 1, alpha = 1, module, rect, rot = 0 }) => {
  const { W, H, u } = useStage();
  const step = (module ?? GRID.module * u) * scale;
  if (step < 4 || alpha <= 0) return null;
  const [rx, ry, rw, rh] = rect ?? [-W * 0.25, -H * 0.25, W * 1.5, H * 1.5];
  const x0 = ox ?? W / 2, y0 = oy ?? H / 2;
  const minor: string[] = [], major: string[] = [];
  const i0 = Math.floor((rx - x0) / step), i1 = Math.ceil((rx + rw - x0) / step);
  const j0 = Math.floor((ry - y0) / step), j1 = Math.ceil((ry + rh - y0) / step);
  for (let i = i0; i <= i1; i++) {
    const x = Math.round(x0 + i * step) + 0.5;
    (i % GRID.major === 0 ? major : minor).push(`M${x} ${ry}V${ry + rh}`);
  }
  for (let j = j0; j <= j1; j++) {
    const y = Math.round(y0 + j * step) + 0.5;
    (j % GRID.major === 0 ? major : minor).push(`M${rx} ${y}H${rx + rw}`);
  }
  return (
    <svg width={W} height={H} style={{ position: "absolute", left: 0, top: 0, overflow: "visible" }}>
      <g transform={rot ? `rotate(${(rot * 180) / Math.PI} ${W / 2} ${H / 2})` : undefined}>
        <path d={minor.join("")} stroke={`rgba(255,255,255,${GRID.minorA * alpha})`} strokeWidth={1} fill="none" />
        <path d={major.join("")} stroke={`rgba(255,255,255,${GRID.majorA * alpha})`} strokeWidth={1} fill="none" />
      </g>
    </svg>
  );
};

/** 四角暗角（默认 0.55） */
export const Vignette: React.FC<{ a?: number }> = ({ a = 0.55 }) => {
  const { W, H } = useStage();
  const m = Math.min(W, H);
  return (
    <div
      style={{
        position: "absolute", inset: 0, pointerEvents: "none",
        background: `radial-gradient(circle ${m * 1.05}px at ${W / 2}px ${H / 2}px, rgba(0,0,0,0) ${(0.35 / 1.05) * 100}%, rgba(0,0,0,${a}) 100%)`,
      }}
    />
  );
};

/** 标准舞台：底 + 网格 + （内容）+ 暗角。网格要跟摄影机时自己画 <Grid>，这里关掉 grid */
export const Stage: React.FC<StageBgProps & { grid?: GridProps | false; vignette?: number; children?: React.ReactNode }> = ({ grid = {}, vignette = 0.55, children, ...bg }) => (
  <>
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    <StageBg {...bg} />
    {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
    {grid ? <Grid {...grid} /> : null}
    {children}
    {vignette > 0 ? <Vignette a={vignette} /> : null}
  </>
);
