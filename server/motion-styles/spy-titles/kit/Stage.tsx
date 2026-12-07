// 舞台：一张全屏 SVG（单位 = 像素），底色 + 纸片 + 纸纹。纸片、剪影、摄像机都在这里。
import React, { createContext, useContext, useId } from "react";
import { AbsoluteFill, Img, random, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C, InkSet, PAPER } from "./theme";
import { Poly, toD } from "./rough";

type Ctx = { inks: InkSet; ground: string; inLayer: boolean };
const SpyCtx = createContext<Ctx>({ inks: C, ground: C.paper, inLayer: false });
/** 当前的四色墨和底色（切缝颜色 = 底色） */
export const useSpy = () => useContext(SpyCtx);

/** 画面尺寸：W、H、u = 以 1080 为基准的比例（竖屏按宽 1080 算），portrait */
export const useStage = () => {
  const { width: W, height: H } = useVideoConfig();
  const u = Math.min(W, H) / 1080;
  return { W, H, u, portrait: H > W, cx: W / 2, cy: H / 2 };
};

/** 安全的 SVG id */
export const useUid = (p: string) => p + useId().replace(/[^a-zA-Z0-9]/g, "");

export type SpyShotProps = {
  /** 这一场的主导底色（一场一种，随场景换） */
  ground?: string;
  inks?: InkSet;
  /** 纸纹强度 0～1（默认 1） */
  texture?: number;
  /** 胶片颗粒强度 0～1（默认 0.5） */
  grain?: number;
  children?: React.ReactNode;
};

/** 镜头外壳：底色 + 一张全屏 SVG + 整屏纸纹（multiply）+ 深色墨上的漏印白点（screen）+ 颗粒 */
export const SpyShot: React.FC<SpyShotProps> = ({ ground, inks = C, texture = 1, grain = 0.5, children }) => {
  const { W, H } = useStage();
  const frame = useCurrentFrame();
  const bg = ground ?? inks.paper;
  // 颗粒按一拍二换位
  const gk = Math.floor(frame / 2.5);
  const gx = Math.round(random("gx" + gk) * 200) - 200, gy = Math.round(random("gy" + gk) * 120) - 120;
  return (
    <SpyCtx.Provider value={{ inks, ground: bg, inLayer: false }}>
      <AbsoluteFill style={{ backgroundColor: bg, overflow: "hidden" }}>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }}>
          <PaperDefs />
          <rect x={-10} y={-10} width={W + 20} height={H + 20} fill={bg} />
          {children}
        </svg>
        {texture > 0 && (
          <>
            <Img src={staticFile("spy-titles/paper.webp")} style={{ position: "absolute", inset: 0, width: W, height: H, objectFit: "cover", mixBlendMode: "multiply", opacity: texture }} />
            <Img src={staticFile("spy-titles/speck.webp")} style={{ position: "absolute", inset: 0, width: W, height: H, objectFit: "cover", mixBlendMode: "screen", opacity: 0.55 * texture }} />
          </>
        )}
        {grain > 0 && (
          <Img
            src={staticFile(`spy-titles/grain-${gk % 2}.webp`)}
            style={{ position: "absolute", left: gx, top: gy, width: W + 400, height: H + 240, mixBlendMode: "overlay", opacity: 0.22 * grain }}
          />
        )}
      </AbsoluteFill>
    </SpyCtx.Provider>
  );
};

/** 共用滤镜：纸影 spy-shadow；字母剪边 spy-cut-0…3（固定种子，跟着字走） */
const PaperDefs: React.FC = () => (
  <defs>
    <filter id="spy-shadow" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
      <feDropShadow dx={PAPER.shadowX} dy={PAPER.shadowY} stdDeviation={PAPER.shadowBlur / 2} floodColor="rgb(20,12,6)" floodOpacity={PAPER.shadowAlpha} />
    </filter>
    {[0, 1, 2, 3].map((k) => (
      <filter key={k} id={`spy-cut-${k}`} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency={0.035} numOctaves={3} seed={7 + k * 13} result="n" />
        <feDisplacementMap in="SourceGraphic" in2="n" scale={6.5} xChannelSelector="R" yChannelSelector="G" />
      </filter>
    ))}
  </defs>
);

/** 换一层的底色（切缝颜色）：比如红底场景里的一块黑地面上再贴纸片 */
export const Ground: React.FC<{ color: string; children?: React.ReactNode }> = ({ color, children }) => {
  const c = useSpy();
  return <SpyCtx.Provider value={{ ...c, ground: color }}>{children}</SpyCtx.Provider>;
};

export type PieceProps = {
  /** 一个或多个轮廓（多个轮廓 evenodd 镂空）；已经剪好边的点（rough / roughC） */
  poly?: Poly | Poly[];
  /** 或者直接给 SVG path */
  d?: string;
  fill: string;
  /** 切缝宽（屏幕像素，默认 2.4；0 = 不留缝） */
  gap?: number;
  /** 切缝颜色（默认当前底色） */
  gapColor?: string;
  /** 纸影（默认有） */
  shadow?: boolean;
  transform?: string;
  opacity?: number;
};

/** 一块纸片：底色切缝（描在下面）+ 平涂 + 纸影。在 Silhouette 里只平涂，融成一个外轮廓 */
export const Piece: React.FC<PieceProps> = ({ poly, d, fill, gap = PAPER.gap, gapColor, shadow = true, transform, opacity }) => {
  const { ground, inLayer } = useSpy();
  const path = d ?? (poly ? toD(poly) : "");
  if (inLayer) return <path d={path} fill={fill} fillRule="evenodd" transform={transform} opacity={opacity} />;
  return (
    <g transform={transform} opacity={opacity}>
      {gap > 0 && (
        <path d={path} fill="none" stroke={gapColor ?? ground} strokeWidth={gap * 2} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      )}
      <path d={path} fill={fill} fillRule="evenodd" filter={shadow ? "url(#spy-shadow)" : undefined} />
    </g>
  );
};

/**
 * 剪影图层：里面的纸片融成一个外轮廓（内部不留缝），外面整圈 outline 像素的底色切缝 + 一层纸影。
 * 这样黑色人物站在黑色字母前面也读得出来。关节处用 <Slit> 剪细缝。
 */
export const Silhouette: React.FC<{ children?: React.ReactNode; outline?: number; outlineColor?: string; shadow?: boolean; opacity?: number }> = ({
  children, outline = PAPER.gap, outlineColor, shadow = true, opacity,
}) => {
  const c = useSpy();
  const id = useUid("sil");
  const col = outlineColor ?? c.ground;
  return (
    <>
      <defs>
        <filter id={id} x="-15%" y="-15%" width="130%" height="130%" colorInterpolationFilters="sRGB">
          <feMorphology in="SourceAlpha" operator="dilate" radius={outline} result="d" />
          <feFlood floodColor={col} />
          <feComposite in2="d" operator="in" result="o" />
          <feOffset in="SourceAlpha" dx={3} dy={4} />
          <feGaussianBlur stdDeviation={2.5} />
          <feComponentTransfer result="sh">
            <feFuncA type="linear" slope={shadow ? 0.32 : 0} />
          </feComponentTransfer>
          <feMerge>
            <feMergeNode in="o" />
            <feMergeNode in="sh" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <SpyCtx.Provider value={{ ...c, ground: col, inLayer: true }}>
        <g filter={`url(#${id})`} opacity={opacity}>
          {children}
        </g>
      </SpyCtx.Provider>
    </>
  );
};

/** 关节缝：在剪影里剪一道细缝（x,y 局部坐标；ang 弧度 = 缝的方向；len 局部长度；w 宽） */
export const Slit: React.FC<{ x: number; y: number; ang: number; len: number; w?: number }> = ({ x, y, ang, len, w = 1.7 }) => {
  const { ground } = useSpy();
  return <rect x={-len / 2} y={-w / 2} width={len} height={w} fill={ground} transform={`translate(${x} ${y}) rotate(${(ang * 180) / Math.PI})`} />;
};

/** 摄像机：世界点 (cx,cy) 放到画面中心、缩放 s。摄像机按每帧动（不要一拍二，会抖） */
export const Camera: React.FC<{ cx: number; cy: number; s?: number; children?: React.ReactNode }> = ({ cx, cy, s = 1, children }) => {
  const { W, H } = useStage();
  return <g transform={`translate(${W / 2 - cx * s} ${H / 2 - cy * s}) scale(${s})`}>{children}</g>;
};

/** 平移/旋转/缩放一组子元素（rot 弧度） */
export const At: React.FC<{ x?: number; y?: number; rot?: number; s?: number; sx?: number; children?: React.ReactNode }> = ({ x = 0, y = 0, rot = 0, s = 1, sx, children }) => (
  <g transform={`translate(${x} ${y}) rotate(${(rot * 180) / Math.PI}) scale(${(sx ?? 1) * s} ${s})`}>{children}</g>
);
