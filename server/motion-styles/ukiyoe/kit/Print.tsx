// 版画核心：镜头外壳、手卷裱纸、纸张、色版（套色错位 + 木纹 + 馬連 + 胡麻摺 + 吃墨显现）、ぼかし、霞带、刻刀墨线
import React, { useId } from "react";
import { AbsoluteFill } from "remotion";
import { PAL, REG, SHIFT, BlockId, clamp, ss, lerp } from "./theme";
import { useSheet } from "./sheet";
import { TEX, usePrintTextures } from "./textures";
import { carve, CarveOpts, Pt } from "./paths";

const sid = (s: string) => "uk" + s.replace(/[^a-zA-Z0-9]/g, "");
export const useUid = () => sid(useId());

export type Cam = { cx: number; cy: number; z: number; rot: number };

/** 镜头外壳：深色底 + 一张 SVG（设计坐标）。children 在世界坐标（手卷坐标）里，camera 决定看哪里；screen 在屏幕坐标里（字幕、洗白）。 */
export const PrintShot: React.FC<{ camera?: Partial<Cam>; children?: React.ReactNode; screen?: React.ReactNode; bg?: string }> = ({ camera, children, screen, bg = PAL.night }) => {
  usePrintTextures();
  const { W, H } = useSheet();
  const c: Cam = { cx: W / 2, cy: H / 2, z: 1, rot: 0, ...camera };
  return (
    <AbsoluteFill style={{ backgroundColor: bg }}>
      <svg width="100%" height="100%" viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", inset: 0 }}>
        <defs>
          <filter id="uk-white" colorInterpolationFilters="sRGB">
            <feFlood floodColor="#fff" />
            <feComposite in2="SourceAlpha" operator="in" />
          </filter>
          {/* 刻版毛边：字和细线边缘微微不平 */}
          <filter id="uk-carve" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={1} seed={3} />
            <feDisplacementMap in="SourceGraphic" scale={1.6} xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
        <g transform={`translate(${W / 2} ${H / 2}) rotate(${(c.rot * 180) / Math.PI}) scale(${c.z}) translate(${-c.cx} ${-c.cy})`}>{children}</g>
        {screen}
      </svg>
    </AbsoluteFill>
  );
};

/** 手卷裱纸：比画纸深的黄褐色长条，上下细边，可选左端木轴。x0～x1 是世界坐标 */
export const Mount: React.FC<{ x0: number; x1: number; roller?: boolean }> = ({ x0, x1, roller = true }) => {
  const { W, H } = useSheet();
  const id = useUid();
  const b0 = -0.4 * H, b1 = 1.4 * H;
  return (
    <g>
      <defs>
        <pattern id={id} patternUnits="userSpaceOnUse" x={0} y={0} width={W} height={H}>
          <image href={TEX.paper} width={W} height={H} preserveAspectRatio="none" />
        </pattern>
      </defs>
      <rect x={x0 - 60} y={b0} width={x1 - x0 + 120} height={b1 - b0} fill={PAL.mount} />
      <rect x={x0 - 60} y={b0} width={x1 - x0 + 120} height={b1 - b0} fill={`url(#${id})`} opacity={0.55} style={{ mixBlendMode: "multiply" }} />
      <rect x={x0 - 60} y={b0} width={x1 - x0 + 120} height={34} fill={PAL.mountD} />
      <rect x={x0 - 60} y={b1 - 34} width={x1 - x0 + 120} height={34} fill={PAL.mountD} />
      {roller ? (
        <g>
          <defs>
            <linearGradient id={id + "r"} x1="0" x2="1" y1="0" y2="0">
              <stop offset="0" stopColor="#8f7a55" /><stop offset="0.35" stopColor="#d8c69c" /><stop offset="1" stopColor="#8a744e" />
            </linearGradient>
          </defs>
          <rect x={x0 - 160} y={b0 - 30} width={150} height={b1 - b0 + 60} fill={`url(#${id}r)`} />
          <rect x={x0 - 130} y={b0 - 120} width={90} height={90} fill="#3a2a1c" />
          <rect x={x0 - 130} y={b1 + 30} width={90} height={90} fill="#3a2a1c" />
        </g>
      ) : null}
    </g>
  );
};

/** 版画的墨线边框：粗线 3.4 + 外细线 1.3（外扩 9） */
export const SheetBorder: React.FC<{ reveal?: number }> = ({ reveal = 1 }) => {
  const { FR } = useSheet();
  return (
    <Block g={0} reveal={reveal} speck={0.12} grain={0} baren={0}>
      <rect x={FR.x0} y={FR.y0} width={FR.x1 - FR.x0} height={FR.y1 - FR.y0} fill="none" stroke={PAL.sumi} strokeWidth={3.4} />
      <rect x={FR.x0 - 9} y={FR.y0 - 9} width={FR.x1 - FR.x0 + 18} height={FR.y1 - FR.y0 + 18} fill="none" stroke={PAL.sumi} strokeWidth={1.3} />
    </Block>
  );
};

export type SheetProps = {
  /** 世界坐标里这张纸左上角的位置（手卷上用 sheetX(i)） */
  x?: number; y?: number;
  /** 画框以内的内容（各色版 Block） */
  children?: React.ReactNode;
  /** 画框以上的东西：题签、印章、片名签（仍在纸内） */
  top?: React.ReactNode;
  /** 冲出上边框、进到裱纸里的东西（只裁左右和下边） */
  breakout?: React.ReactNode;
  /** 空白纸（还没印、或者洗回白纸后） */
  blank?: boolean;
  /** 边框的吃墨进度 */
  border?: number;
  /** 纸张左右镜像（相邻两张纸纹理不重复） */
  flip?: boolean;
};
/** 一张版画：和纸 + 画框内的色版 + 墨线边框 + 题签层 + 压在最上面的纸纤维 */
export const Sheet: React.FC<SheetProps> = ({ x = 0, y = 0, children, top, breakout, blank = false, border = 1, flip = false }) => {
  const { W, H, FR } = useSheet();
  const id = useUid();
  return (
    <g transform={`translate(${x} ${y})`}>
      <defs>
        <clipPath id={id + "s"}><rect x={0} y={0} width={W} height={H} /></clipPath>
        <clipPath id={id + "f"}><rect x={FR.x0} y={FR.y0} width={FR.x1 - FR.x0} height={FR.y1 - FR.y0} /></clipPath>
        <clipPath id={id + "b"}><rect x={FR.x0} y={-4 * H} width={FR.x1 - FR.x0} height={4 * H + FR.y1} /></clipPath>
      </defs>
      <g clipPath={`url(#${id}s)`}>
        <image href={TEX.paper} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" transform={flip ? `translate(${W} 0) scale(-1 1)` : undefined} />
        {blank ? null : <g clipPath={`url(#${id}f)`}>{children}</g>}
        {blank ? null : <SheetBorder reveal={border} />}
        {blank ? null : top}
        <image href={TEX.fiber} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" />
      </g>
      {breakout ? <g clipPath={`url(#${id}b)`}>{breakout}</g> : null}
    </g>
  );
};

export type BlockProps = {
  /** 版号：0 墨线、1 蓝、2 绿/次色、3 红/人物，决定套色错位方向 */
  g: BlockId;
  /** 吃墨显现进度 0～1（1 = 印好） */
  reveal?: number;
  /** 木纹强度（source-atop），天空水面 0.1～0.17，其他 0.03～0.07 */
  grain?: number;
  /** 馬连擦痕强度（擦掉），默认色版 0.38、墨线版 0 */
  baren?: number;
  /** 胡麻摺斑点强度（擦掉），默认 0.3，墨线版 0.12 */
  speck?: number;
  /** 贴图偏移的种子：不同的版用不同的值，纹理不重叠 */
  seed?: number;
  /** 套色错位，默认 REG[g] */
  reg?: [number, number];
  /** 显现时滑入的起始偏移，默认 SHIFT[g] */
  shift?: [number, number];
  children?: React.ReactNode;
};
/** 一块色版：同一种颜色的所有形状放在一起，自动加套色错位、木纹、馬連擦痕、胡麻摺斑点；reveal < 1 时斜向吃墨显现并滑入套位 */
export const Block: React.FC<BlockProps> = ({ g, reveal = 1, grain, baren, speck, seed = 0, reg, shift, children }) => {
  const { W, H } = useSheet();
  const id = useUid();
  if (reveal <= 0) return null;
  const gr = grain ?? (g === 0 ? 0 : 0.06), br = baren ?? (g === 0 ? 0 : 0.38), sp = speck ?? (g === 0 ? 0.12 : 0.3);
  const R = reg ?? REG[g], S = shift ?? SHIFT[g];
  const e = 1 - ss(clamp(reveal * 1.6));
  const ox = R[0] + S[0] * e, oy = R[1] + S[1] * e;
  const k1 = ((seed * 0.6180339 + g * 0.37) % 1) - 0.5, k2 = ((seed * 0.4142 + g * 0.71) % 1) - 0.5;
  const thr = 1.35 - reveal * 1.75, b = (-0.4 - thr) / 0.06;
  const partial = reveal < 1;
  const erase = br > 0 || sp > 0;
  const big = { x: -W, y: -H, width: 3 * W, height: 3 * H };
  return (
    <g transform={`translate(${ox} ${oy})`}>
      <defs>
        {erase ? (
          // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
          <mask id={id + "e"} maskUnits="userSpaceOnUse" {...big}>
            {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
            <rect {...big} fill="#fff" />
            {br > 0 ? <image href={TEX.baren} x={k1 * 300} y={k2 * 200} width={W} height={H} preserveAspectRatio="xMidYMid slice" opacity={br} /> : null}
            {sp > 0 ? <image href={TEX.speck} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" opacity={sp} /> : null}
          </mask>
        ) : null}
        {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
        {gr > 0 ? <mask id={id + "g"} maskUnits="userSpaceOnUse" {...big}><g filter="url(#uk-white)">{children}</g></mask> : null}
        {partial ? (
          <>
            <filter id={id + "t"} colorInterpolationFilters="sRGB" x="0" y="0" width="1" height="1">
              <feColorMatrix type="matrix" values={`30 0 0 0 ${b} 30 0 0 0 ${b} 30 0 0 0 ${b} 0 0 0 0 1`} />
            </filter>
            {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
            <mask id={id + "r"} maskUnits="userSpaceOnUse" {...big}>
              <image href={TEX.reveal} x={-ox} y={-oy} width={W} height={H} preserveAspectRatio="none" filter={`url(#${id}t)`} />
            </mask>
          </>
        ) : null}
      </defs>
      <g mask={partial ? `url(#${id}r)` : undefined}>
        <g mask={erase ? `url(#${id}e)` : undefined}>
          {children}
          {gr > 0 ? (
            <g mask={`url(#${id}g)`}>
              <image href={TEX.grain} x={k1 * 400} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" opacity={Math.min(1, gr * 1.7)} />
              <image href={TEX.grain} x={k1 * 400 - W} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" opacity={Math.min(1, gr * 1.7)} />
            </g>
          ) : null}
        </g>
      </g>
    </g>
  );
};

export type BokashiProps = {
  x0: number; y0: number; x1: number; y1: number;
  /** 颜色；col2 给了就从 color 渐变到 col2 */
  color: string; col2?: string;
  /** y0 处和 y1 处的不透明度 */
  a0: number; a1: number;
  /** 上缘按列游走的幅度（设计单位），20～30 */
  rough?: number; seed?: number;
  /** >1 时浓度集中在 y1 一侧 */
  ease?: number;
};
/** ぼかし：手擦晕染。竖向渐变，边缘按列低频错开（不留竖向接缝） */
export const Bokashi: React.FC<BokashiProps> = ({ x0, y0, x1, y1, color, col2, a0, a1, rough = 22, seed = 3, ease = 1 }) => {
  const id = useUid();
  const top = Math.min(y0, y1) - rough * 1.4, bot = Math.max(y0, y1) + rough * 1.4;
  const stops = [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1];
  const c2 = col2 ?? color;
  return (
    <g>
      <defs>
        <linearGradient id={id + "l"} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={y0} y2={y1}>
          {stops.map((s) => { const u = ease === 1 ? s : Math.pow(s, ease); return <stop key={s} offset={s} stopColor={mixHex(color, c2, u)} stopOpacity={lerp(a0, a1, u)} />; })}
        </linearGradient>
        <filter id={id + "f"} filterUnits="userSpaceOnUse" x={x0 - 10} y={top - rough * 2} width={x1 - x0 + 20} height={bot - top + rough * 4} colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.004 0" numOctaves={3} seed={seed} result="n" />
          <feColorMatrix in="n" type="matrix" values="1 0 0 0 0  0 0 0 0 0.5  0 0 0 0 0  0 0 0 0 1" result="m" />
          <feDisplacementMap in="SourceGraphic" in2="m" scale={rough * 3.4} xChannelSelector="G" yChannelSelector="R" />
        </filter>
      </defs>
      <rect x={x0} y={top} width={x1 - x0} height={bot - top} fill={`url(#${id}l)`} filter={`url(#${id}f)`} />
    </g>
  );
};
const mixHex = (a: string, b: string, t: number) => {
  if (a === b) return a;
  const p = (s: string) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const A = p(a), B = p(b);
  return "#" + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, "0")).join("");
};

/** すやり霞：两端圆头、两头淡出的横向霞带。cx,cy 中心，w 长，h 厚 */
export const Kasumi: React.FC<{ cx: number; cy: number; w: number; h: number; color: string; a?: number }> = ({ cx, cy, w, h, color, a = 1 }) => {
  const id = useUid();
  return (
    <g>
      <defs>
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={cx - w / 2} x2={cx + w / 2} y1={0} y2={0}>
          <stop offset="0" stopColor={color} stopOpacity={0} />
          <stop offset="0.12" stopColor={color} stopOpacity={a} />
          <stop offset="0.88" stopColor={color} stopOpacity={a} />
          <stop offset="1" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={h / 2} fill={`url(#${id})`} />
    </g>
  );
};

/** 刻刀墨线（变宽填充，两端收尖）。pts 是控制点，w 线宽 */
export const Carve: React.FC<{ pts: Pt[]; w: number; color?: string; opts?: CarveOpts }> = ({ pts, w, color = PAL.sumi, opts }) => (
  <path d={carve(pts, w, opts)} fill={color} />
);

/** 动态大色块（浪身、海）里压一层木纹和纸色擦痕，放在 clipPath 内用 */
export const PrintTexture: React.FC<{ grain?: number; baren?: number }> = ({ grain = 0.1, baren = 0.5 }) => {
  const { W, H } = useSheet();
  return (
    <g>
      <image href={TEX.grain} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" opacity={grain} />
      <image href={TEX.barenPaper} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" opacity={baren} />
    </g>
  );
};

/** 洗回白纸：屏幕坐标里盖一层和纸，p 0～1 */
export const WashToPaper: React.FC<{ p: number }> = ({ p }) => {
  const { W, H } = useSheet();
  if (p <= 0) return null;
  return <image href={TEX.paper} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" opacity={clamp(p)} />;
};

