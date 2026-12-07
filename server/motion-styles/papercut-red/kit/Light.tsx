// 光：夜景光照（画面 × 光照图 + 暖光池）、背光窗花（光 × 透射，孔全亮）、两级辉光、放射光、投影纹样。
// 白天的镜头不用这些：纸就是纸本色。背光是"特别时刻"，留给需要它的那一下。
import React from "react";
import { AbsoluteFill } from "remotion";
import { Tuanhua, TuanhuaHolesMask, TR } from "./Tuanhua";
import { usePaperId } from "./Paper";
import { PAL, useU } from "./theme";

export type Pool = { x: number; y: number; r: number; color?: string; a?: number };
/**
 * 夜景光照：盖在所有布景层上面（HTML 层，mix-blend multiply）。ambient 是环境光（旧版 rgb(118,120,168)～rgb(214,214,236)），
 * pools 是暖光池（窗口、灯笼、蜡烛），在光照图上相加。发光的东西（Backlit、亮窗）要画在它的上面。
 */
export const NightLight: React.FC<{ ambient?: string; pools?: Pool[]; opacity?: number }> = ({ ambient = "rgb(214,214,236)", pools = [], opacity = 1 }) => {
  const bg = pools.map((p) => `radial-gradient(circle ${p.r}px at ${p.x}px ${p.y}px, ${p.color ?? "rgba(255,196,120,1)"} 0%, rgba(0,0,0,0) 100%)`);
  return (
    <AbsoluteFill style={{ mixBlendMode: "multiply", opacity }}>
      <AbsoluteFill style={{ backgroundColor: ambient }} />
      {bg.map((b, i) => <AbsoluteFill key={i} style={{ background: b, mixBlendMode: "screen", opacity: pools[i].a ?? 1 }} />)}
    </AbsoluteFill>
  );
};

/** 背光光场的径向渐变 defs（#fff6d6 → #ffc46e → #ec782e），id 由调用者给 */
export const LightGradient: React.FC<{ id: string; cx: number; cy: number; r: number; I?: number }> = ({ id, cx, cy, r, I = 1 }) => (
  <radialGradient id={id} gradientUnits="userSpaceOnUse" cx={cx} cy={cy} r={r} fx={cx} fy={cy + r * 0.12}>
    <stop offset="0" stopColor={PAL.light[0]} stopOpacity={I} />
    <stop offset="0.55" stopColor={PAL.light[1]} stopOpacity={I} />
    <stop offset="1" stopColor={PAL.light[2]} stopOpacity={I} />
  </radialGradient>
);

export type BacklitRosetteProps = {
  x: number; y: number; r: number;
  /** 亮度 0..1（点灯时从 0 推上来） */
  I?: number;
  /** 辉光强度（旧版 ≈ 0.55 / 0.7 两级）；0 关 */
  bloom?: number;
  /** 放射光强度（0 关，旧版 0.5） */
  rays?: number;
  rot?: number;
  /** 透射色（纸 = 光 × 透射色） */
  transmit?: string;
  /** 只画一部分："window" 光场 + 透射团花（放在 NightLight 下面、窗格下面），"glow" 只画辉光和放射光（放在 NightLight 上面）；默认 "all" */
  part?: "all" | "window" | "glow";
};
/**
 * 背光团花窗：圆窗里一片光场，团花用透射色 multiply 在上面（纸透出深红、孔全亮），再加两级辉光和可选放射光。
 * 放在 NightLight 之上的 <PaperSvg> 里。
 */
export const BacklitRosette: React.FC<BacklitRosetteProps> = ({ x, y, r, I = 1, bloom = 1, rays = 0, rot = 0, transmit = PAL.transmit, part = "all" }) => {
  const id = usePaperId();
  const { u } = useU();
  if (I <= 0.001) return null;
  const s = r / TR;
  const holes = (
    <mask id={id + "h"} maskUnits="userSpaceOnUse" x={x - r * 1.1} y={y - r * 1.1} width={r * 2.2} height={r * 2.2}>
      <g transform={`translate(${x} ${y}) rotate(${(rot * 180) / Math.PI}) scale(${s})`}><TuanhuaHolesMask /></g>
    </mask>
  );
  const emission = <circle cx={x} cy={y} r={r} fill={`url(#${id}g)`} mask={`url(#${id}h)`} />;
  return (
    <g>
      <defs>
        <LightGradient id={id + "g"} cx={x} cy={y} r={r * 1.25} I={1} />
        {holes}
        <filter id={id + "b1"} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={10 * u} /></filter>
        <filter id={id + "b2"} x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation={40 * u} /></filter>
        <filter id={id + "b3"} x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation={3 * u} /></filter>
      </defs>
      {part !== "glow" ? <g opacity={I}>
        <circle cx={x} cy={y} r={r * 0.99} fill="#140c10" />
        <circle cx={x} cy={y} r={r * 0.99} fill={`url(#${id}g)`} />
        <g style={{ mixBlendMode: "multiply" }}>
          <Tuanhua x={x} y={y} r={r} rot={rot} color={transmit} z={0} creases={false} />
        </g>
      </g> : null}
      {bloom > 0 && part !== "window" ? (
        <g style={{ mixBlendMode: "screen" }} opacity={I}>
          <g filter={`url(#${id}b1)`} opacity={0.55 * bloom}>{emission}</g>
          <g filter={`url(#${id}b2)`} opacity={0.7 * bloom}>{emission}</g>
        </g>
      ) : null}
      {rays > 0 && part !== "window" ? (
        <g style={{ mixBlendMode: "screen" }} opacity={rays * I} filter={`url(#${id}b3)`}>
          {Array.from({ length: 12 }, (_, i) => {
            const k = 1 + (1.2 * i) / 11;
            return <g key={i} opacity={((1 - i / 12) * 1.6) / 12 * 4} transform={`translate(${x * (1 - k)} ${y * (1 - k)}) scale(${k})`}>{emission}</g>;
          })}
        </g>
      ) : null}
    </g>
  );
};

/** 发光的方窗 / 圆窗（没有窗花，只有暖光 + 可选窗格），夜里亮灯用 */
export const GlowWindow: React.FC<{ x: number; y: number; w: number; h: number; I?: number; lattice?: number; latticeColor?: string; bloom?: number }> = ({ x, y, w, h, I = 1, lattice = 0, latticeColor = "#b3201a", bloom = 0.6 }) => {
  const id = usePaperId();
  const { u } = useU();
  if (I <= 0.001) return null;
  const R = Math.max(w, h) * 0.7;
  const lines: React.ReactNode[] = [];
  for (let i = 1; i < lattice; i++) {
    lines.push(<line key={"v" + i} x1={x - w / 2 + (w * i) / lattice} y1={y - h / 2} x2={x - w / 2 + (w * i) / lattice} y2={y + h / 2} />);
    lines.push(<line key={"h" + i} x1={x - w / 2} y1={y - h / 2 + (h * i) / lattice} x2={x + w / 2} y2={y - h / 2 + (h * i) / lattice} />);
  }
  return (
    <g opacity={I}>
      <defs>
        <LightGradient id={id + "g"} cx={x} cy={y + h * 0.1} r={R * 1.25} />
        <filter id={id + "b"} x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation={14 * u} /></filter>
      </defs>
      <rect x={x - w / 2} y={y - h / 2} width={w} height={h} fill={`url(#${id}g)`} />
      <g stroke={latticeColor} strokeWidth={Math.max(2, w * 0.04)}>{lines}</g>
      {bloom > 0 ? <rect x={x - w / 2} y={y - h / 2} width={w} height={h} fill={`url(#${id}g)`} filter={`url(#${id}b)`} opacity={bloom} style={{ mixBlendMode: "screen" }} /> : null}
    </g>
  );
};

export type ProjectedPatternProps = {
  /** 光源处团花的圆心和半径（画面 px） */
  x: number; y: number; r: number;
  /** 落点（投影纹样的中心） */
  tx: number; ty: number;
  /** 压扁矩阵（旧版落在雪地上 [1.25,0,-0.9,0.3]） */
  squash?: [number, number, number, number];
  color?: string;
  a?: number;
  blur?: number;
  /** 只落在这个形状里（例：角色的外形 d，画面坐标）；不给则落满 */
  clipD?: string;
  /** 被照到的形状里再加一团实心暖光，让脸上的孔也读得出来 */
  spot?: number;
};
/** 投影纹样：团花的孔蒙版压扁后投到地上 / 角色脸上，用 screen 叠加 */
export const ProjectedPattern: React.FC<ProjectedPatternProps> = ({ r, tx, ty, squash = [1.25, 0, -0.9, 0.3], color = "rgb(255,200,140)", a = 1, blur = 2, clipD, spot = 0 }) => {
  const id = usePaperId();
  const { u } = useU();
  const s = r / TR, [m0, m1, m2, m3] = squash;
  return (
    <g style={{ mixBlendMode: "screen" }} opacity={a}>
      <defs>
        <mask id={id + "h"} maskUnits="userSpaceOnUse" x={-1e4} y={-1e4} width={2e4} height={2e4}>
          <g transform={`matrix(${m0} ${m1} ${m2} ${m3} ${tx} ${ty}) scale(${s})`}><TuanhuaHolesMask /></g>
        </mask>
        <filter id={id + "f"} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={blur * u} /></filter>
        {clipD ? <clipPath id={id + "c"}><path d={clipD} /></clipPath> : null}
      </defs>
      <g clipPath={clipD ? `url(#${id}c)` : undefined}>
        <g filter={`url(#${id}f)`}><rect x={-1e4} y={-1e4} width={2e4} height={2e4} fill={color} mask={`url(#${id}h)`} /></g>
        {spot > 0 && clipD ? <ellipse cx={tx} cy={ty} rx={r * 0.9 * Math.abs(m0)} ry={r * 0.9 * Math.max(0.3, Math.abs(m3))} fill={color} opacity={spot} /> : null}
      </g>
    </g>
  );
};

/** 通用辉光：把 children 画一遍，再叠两层模糊副本（screen）。用于发光字、金箔一刻、灯笼 */
export const Bloom: React.FC<{ strength?: number; r1?: number; r2?: number; children: React.ReactNode }> = ({ strength = 1, r1 = 10, r2 = 40, children }) => {
  const id = usePaperId();
  const { u } = useU();
  return (
    <g>
      <defs>
        <filter id={id + "1"} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={r1 * u} /></filter>
        <filter id={id + "2"} x="-80%" y="-80%" width="260%" height="260%"><feGaussianBlur stdDeviation={r2 * u} /></filter>
      </defs>
      {children}
      <g style={{ mixBlendMode: "screen" }}>
        <g filter={`url(#${id}1)`} opacity={0.55 * strength}>{children}</g>
        <g filter={`url(#${id}2)`} opacity={0.7 * strength}>{children}</g>
      </g>
    </g>
  );
};

/** 一次暖色闪光（展开"啪"的那一下）：0.35 → exp(-4t) 衰减 */
export const WarmFlash: React.FC<{ t: number; at: number; x?: number; y?: number; r?: number; a?: number }> = ({ t, at, x, y, r, a = 0.35 }) => {
  const { W, H } = useU();
  const k = t >= at - 0.03 ? a * Math.exp(-(t - at) * 4) : 0;
  if (k < 0.005) return null;
  const cx = x ?? W / 2, cy = y ?? H / 2, rr = r ?? Math.max(W, H) * 0.37;
  return <AbsoluteFill style={{ background: `radial-gradient(circle ${rr}px at ${cx}px ${cy}px, rgba(255,210,150,${k}) 0%, rgba(0,0,0,0) 100%)`, mixBlendMode: "screen" }} />;
};
