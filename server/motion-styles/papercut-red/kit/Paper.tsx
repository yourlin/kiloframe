// 纸：底纸、剪纸片（填充 + 镂空 + 内刻线 + 刀口亮暗边 + 纸纹 + 纸影）、叠纸厚度。
// 一片 = <Piece box={[x0,y0,x1,y1]} color> 里面用 <Add>/<Cut>/<Inset>… 描述"留下什么、剪掉什么"（按顺序叠，后写的盖前写的）。
import React, { createContext, useContext, useId } from "react";
import { AbsoluteFill, Img, staticFile } from "remotion";
import { CN, GROUND_COLOR, Ground, PAL, useU } from "./theme";

const sid = (s: string) => "pc" + s.replace(/[^a-zA-Z0-9]/g, "");
export const usePaperId = () => sid(useId());

// ---------- 底纸 ----------
export type PaperGroundProps = {
  kind?: Ground;
  /** 纹理跟着世界走：镜头平移时传同样的偏移（px） */
  offset?: [number, number];
  /** 纹理缩放（镜头推近时一起放大） */
  zoom?: number;
  /** 盖一层色（例 "rgba(120,90,60,.2)"，翻到纸背面时用） */
  tint?: string;
  /** 桌面暖晕暗角：0 关；1 = 旧版折纸桌面（中心暖 .10、四角暗 .45） */
  vignette?: number;
  style?: React.CSSProperties;
};
/** 整屏底纸：宣纸 rice / 靛蓝夜色纸 indigo / 墨色夜空 ink / 翡翠 jade / 黑 black（kit-public 贴图平铺） */
export const PaperGround: React.FC<PaperGroundProps> = ({ kind = "rice", offset = [0, 0], zoom = 1, tint, vignette = 0, style }) => {
  const { W, H, u } = useU();
  const T = 768 * u * zoom;
  const ox = ((offset[0] % T) + T) % T - T, oy = ((offset[1] % T) + T) % T - T;
  const nx = Math.ceil((W - ox) / T) + 1, ny = Math.ceil((H - oy) / T) + 1;
  const tiles: React.ReactNode[] = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    tiles.push(<Img key={i + "_" + j} src={staticFile(`papercut-red/paper-${kind}.webp`)} style={{ position: "absolute", left: ox + i * T, top: oy + j * T, width: T + 1, height: T + 1 }} />);
  return (
    <AbsoluteFill style={{ backgroundColor: GROUND_COLOR[kind], overflow: "hidden", ...style }}>
      {tiles}
      {tint ? <AbsoluteFill style={{ backgroundColor: tint }} /> : null}
      {vignette > 0 ? (
        <AbsoluteFill style={{ background: `radial-gradient(ellipse at 38% 30%, rgba(255,200,120,${0.1 * vignette}) 0%, rgba(60,20,10,0) 35%, rgba(60,20,10,${0.45 * vignette}) 100%)` }} />
      ) : null}
    </AbsoluteFill>
  );
};

/** 镜头外框：底纸 + 字体。children 是 <PaperSvg> 层、光照层和字幕 */
export const PaperShot: React.FC<{ ground?: Ground; groundOffset?: [number, number]; groundZoom?: number; vignette?: number; children?: React.ReactNode }> = ({ ground = "rice", groundOffset, groundZoom, vignette, children }) => (
  <AbsoluteFill style={{ fontFamily: CN, backgroundColor: GROUND_COLOR[ground] }}>
    <PaperGround kind={ground} offset={groundOffset} zoom={groundZoom} vignette={vignette} />
    {children}
  </AbsoluteFill>
);

/** 整屏 SVG 层（坐标 = 画面像素）。剪纸片都放在它里面；可以叠多层做视差 */
export const PaperSvg: React.FC<{ children?: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => {
  const { W, H } = useU();
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} style={{ position: "absolute", left: 0, top: 0, overflow: "visible", ...style }}>
      {children}
    </svg>
  );
};

// ---------- 蒙版操作（只能放在 <Piece> 里） ----------
/** 反相：在 <InvertInk> 里 Add 画黑、Cut 画白（做"孔"蒙版用） */
const Ink = createContext({ add: "#fff", cut: "#000" });
export const InvertInk: React.FC<{ children: React.ReactNode }> = ({ children }) => <Ink.Provider value={{ add: "#000", cut: "#fff" }}>{children}</Ink.Provider>;
/** 留下（填白） */
export const Add: React.FC<{ d: string; rule?: "nonzero" | "evenodd"; transform?: string }> = ({ d, rule, transform }) => <path d={d} fill={useContext(Ink).add} fillRule={rule} transform={transform} />;
/** 剪掉（填黑） */
export const Cut: React.FC<{ d: string; rule?: "nonzero" | "evenodd"; transform?: string }> = ({ d, rule, transform }) => <path d={d} fill={useContext(Ink).cut} fillRule={rule} transform={transform} />;
/** 留一条红线（阳刻的线） */
export const AddLine: React.FC<{ d: string; w: number }> = ({ d, w }) => <path d={d} fill="none" stroke={useContext(Ink).add} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
/** 剪一条等宽缝（锥形缝用 motifs 的 taper） */
export const CutLine: React.FC<{ d: string; w: number }> = ({ d, w }) => <path d={d} fill="none" stroke={useContext(Ink).cut} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />;
/** 内刻线：沿轮廓 d 内侧 ins 处剪一道 gap 宽的缝（双线轮廓；旧版 ins 3.5～4、gap 1.5～1.6） */
export const Inset: React.FC<{ d: string; ins?: number; gap?: number }> = ({ d, ins = 4, gap = 1.6 }) => {
  const id = usePaperId();
  const ink = useContext(Ink);
  return (
    <>
      <clipPath id={id}><path d={d} /></clipPath>
      <g clipPath={`url(#${id})`}>
        <path d={d} fill="none" stroke={ink.cut} strokeWidth={2 * (ins + gap)} strokeLinejoin="round" />
        <path d={d} fill="none" stroke={ink.add} strokeWidth={2 * ins} strokeLinejoin="round" />
      </g>
    </>
  );
};
/** 剪字：文字形状。cut = true 时把字剪成孔（印章），否则字本身是红纸（阳刻剪字，字里的空洞是真孔） */
export const PaperText: React.FC<{ x: number; y: number; size: number; weight?: number; anchor?: "start" | "middle" | "end"; cut?: boolean; spacing?: number; children: string }> = ({ x, y, size, weight = 900, anchor = "middle", cut, spacing = 0, children }) => {
  const ink = useContext(Ink);
  return <text x={x} y={y} fontSize={size} fontWeight={weight} fontFamily={CN} textAnchor={anchor} letterSpacing={spacing} fill={cut ? ink.cut : ink.add}>{children}</text>;
};

// ---------- 剪纸片 ----------
export type PieceProps = {
  /** 片的绘制范围（片坐标）[x0,y0,x1,y1]：纸色和纸纹只铺在这里，务必包住整个外形 */
  box: [number, number, number, number];
  color?: string;
  /** 片坐标 → 画面的变换（SVG transform 字符串） */
  transform?: string;
  /** 1 个片单位在屏幕上是几 px（用来让刀口、纸影保持旧版的屏幕像素宽度）；默认 1 */
  scale?: number;
  /** 纸离下层的高度：0 不投影，1 = 贴纸（偏移 2.6/3.6 px、模糊 5 px），飞起时 3～5 */
  z?: number;
  /** 刀口亮暗边宽度（屏幕 px），默认 1.2，0 关 */
  edge?: number;
  /** 纸纹强度（0 关，1 = 旧版 ±7% 斑驳） */
  grain?: number;
  seed?: number;
  /** 叠纸厚度：下面露出 n 层错开的暗边（2～6） */
  stack?: number;
  opacity?: number;
  /** 纸影颜色（夜景可用更深的蓝黑） */
  shadowColor?: string;
  children: React.ReactNode;
};
export const Piece: React.FC<PieceProps> = ({ box, color = PAL.red, transform, scale = 1, z = 1, edge = 1.2, grain = 1, seed = 1, stack = 0, opacity, shadowColor = PAL.shadow, children }) => {
  const id = usePaperId();
  const { u } = useU();
  const [x0, y0, x1, y1] = box;
  const k = u / scale; // 屏幕 px → 片单位
  const m = (8 + 34 * z) * k;
  const e = edge * k;
  return (
    <g transform={transform} opacity={opacity}>
      <defs>
        <mask id={id + "m"} maskUnits="userSpaceOnUse" x={x0 - 2} y={y0 - 2} width={x1 - x0 + 4} height={y1 - y0 + 4}>{children}</mask>
        <filter id={id + "f"} filterUnits="userSpaceOnUse" x={x0 - m} y={y0 - m} width={x1 - x0 + 2 * m} height={y1 - y0 + 2 * m} colorInterpolationFilters="sRGB">
          {grain > 0 ? (
            <>
              <feTurbulence type="fractalNoise" baseFrequency={0.0078 / k} numOctaves={3} seed={seed} result="n" />
              <feColorMatrix in="n" type="matrix" result="g" values={`${0.5 * grain} 0 0 0 ${0.5 - 0.25 * grain} ${0.5 * grain} 0 0 0 ${0.5 - 0.25 * grain} ${0.5 * grain} 0 0 0 ${0.5 - 0.25 * grain} 0 0 0 0 1`} />
              <feBlend in="g" in2="SourceGraphic" mode="soft-light" result="t0" />
              <feComposite in="t0" in2="SourceAlpha" operator="in" result="paper" />
            </>
          ) : (
            <feOffset in="SourceGraphic" dx={0} dy={0} result="paper" />
          )}
          {e > 0 ? (
            <>
              <feOffset in="SourceAlpha" dx={e} dy={e} result="o1" />
              <feComposite in="SourceAlpha" in2="o1" operator="out" result="r1" />
              <feFlood floodColor={PAL.rimLight} />
              <feComposite in2="r1" operator="in" result="L" />
              <feOffset in="SourceAlpha" dx={-e} dy={-e} result="o2" />
              <feComposite in="SourceAlpha" in2="o2" operator="out" result="r2" />
              <feFlood floodColor={PAL.rimDark} />
              <feComposite in2="r2" operator="in" result="D" />
            </>
          ) : null}
          {z > 0 ? (
            <>
              <feGaussianBlur in="SourceAlpha" stdDeviation={2.5 * z * k} />
              <feOffset dx={2.6 * z * k} dy={3.6 * z * k} result="sb" />
              <feFlood floodColor={shadowColor} />
              <feComposite in2="sb" operator="in" result="S" />
            </>
          ) : null}
          <feMerge>
            {z > 0 ? <feMergeNode in="S" /> : null}
            <feMergeNode in="paper" />
            {e > 0 ? <feMergeNode in="L" /> : null}
            {e > 0 ? <feMergeNode in="D" /> : null}
          </feMerge>
        </filter>
      </defs>
      {Array.from({ length: stack }, (_, i) => stack - i).map((i) => (
        <g key={i} transform={`translate(${i * 1.1 * k} ${i * 1.4 * k})`} mask={`url(#${id}m)`}>
          <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={i % 2 ? "#9c1418" : "#b51a1c"} />
        </g>
      ))}
      <g filter={`url(#${id}f)`}>
        <g mask={`url(#${id}m)`}>
          <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} fill={color} />
        </g>
      </g>
    </g>
  );
};
