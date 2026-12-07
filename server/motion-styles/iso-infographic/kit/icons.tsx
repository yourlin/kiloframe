// Isotype 图标：同样的三色调语言，用来“摆出”数量（一个图标 = 一个单位）。
// 每个图标以 (0,0) 为中心、边长约 s；lit = false 时画成未点亮的浅色。
import React from "react";
import { C30, ColorInput, PAL, Tri, toTri } from "./theme";

export type IconProps = { s: number; lit?: boolean; color?: ColorInput };
const OFF: Tri = ["#E6DCC8", "#DCD0BA", "#CFC2AA"];
const pick = (lit: boolean | undefined, c: ColorInput | undefined, def: Tri): Tri => (lit === false ? OFF : c ? toTri(c) : def);
const P = (pts: number[][]) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");

/** 等距小方块（图例色块、货箱、数据块） */
export const CubeIcon: React.FC<IconProps> = ({ s, lit, color }) => {
  const T = pick(lit, color, PAL.red), a = s * 0.42, c = a * C30;
  return (
    <g>
      <polygon points={P([[0, -a], [c, -a / 2], [0, 0], [-c, -a / 2]])} fill={T[0]} />
      <polygon points={P([[-c, -a / 2], [0, 0], [0, a], [-c, a / 2]])} fill={T[1]} />
      <polygon points={P([[c, -a / 2], [0, 0], [0, a], [c, a / 2]])} fill={T[2]} />
    </g>
  );
};
/** 小芯片：方块 + 引脚 */
export const ChipIcon: React.FC<IconProps> = ({ s, lit, color }) => {
  const T = pick(lit, color, PAL.red), a = s * 0.3, pins: React.ReactNode[] = [];
  for (let i = -1; i <= 1; i++) {
    pins.push(<rect key={"a" + i} x={i * a * 0.7 - s * 0.03} y={-a - s * 0.1} width={s * 0.06} height={s * 0.1} fill={T[2]} />);
    pins.push(<rect key={"b" + i} x={i * a * 0.7 - s * 0.03} y={a} width={s * 0.06} height={s * 0.1} fill={T[2]} />);
    pins.push(<rect key={"c" + i} x={-a - s * 0.1} y={i * a * 0.7 - s * 0.03} width={s * 0.1} height={s * 0.06} fill={T[2]} />);
    pins.push(<rect key={"d" + i} x={a} y={i * a * 0.7 - s * 0.03} width={s * 0.1} height={s * 0.06} fill={T[2]} />);
  }
  return (
    <g>
      {pins}
      <rect x={-a} y={-a} width={2 * a} height={2 * a} fill={T[1]} />
      <rect x={-a * 0.55} y={-a * 0.55} width={a * 1.1} height={a * 1.1} fill={T[0]} />
    </g>
  );
};
/** 小人：圆头 + 两色身体 */
export const PersonIcon: React.FC<IconProps> = ({ s, lit, color }) => {
  const T = pick(lit, color, PAL.blue), h = s;
  const skin = lit === false ? OFF[1] : "#C98B62";
  return (
    <g transform={`translate(0 ${h * 0.45})`}>
      <polygon points={P([[-0.26 * h, -0.12 * h], [-0.16 * h, -0.62 * h], [0.16 * h, -0.62 * h], [0.26 * h, -0.12 * h]])} fill={T[1]} />
      <polygon points={P([[0.02 * h, -0.12 * h], [0.02 * h, -0.62 * h], [0.16 * h, -0.62 * h], [0.26 * h, -0.12 * h]])} fill={T[2]} />
      <circle cx={0} cy={-0.78 * h} r={0.14 * h} fill={skin} />
    </g>
  );
};
/** 服务器：三层机箱 + 指示灯 */
export const ServerIcon: React.FC<IconProps> = ({ s, lit, color }) => {
  const T = pick(lit, color, PAL.slate), w = s * 0.7, hh = s * 0.22;
  return (
    <g>
      {[-1, 0, 1].map((i) => (
        <g key={i}>
          <rect x={-w / 2} y={i * (hh + s * 0.04) - hh / 2} width={w} height={hh} rx={s * 0.03} fill={i === -1 ? T[0] : T[1]} />
          <rect x={w / 2 - s * 0.14} y={i * (hh + s * 0.04) - s * 0.03} width={s * 0.07} height={s * 0.06} fill={lit === false ? T[2] : "#7FD6A4"} />
          <rect x={-w / 2 + s * 0.06} y={i * (hh + s * 0.04) - s * 0.02} width={w * 0.45} height={s * 0.04} fill={T[2]} />
        </g>
      ))}
    </g>
  );
};
/** 文件 / 文档：折角纸 */
export const DocIcon: React.FC<IconProps> = ({ s, lit, color }) => {
  const T = pick(lit, color, PAL.cream), w = s * 0.56, h = s * 0.72, f = s * 0.18;
  const line = lit === false ? OFF[2] : "#B9AA90";
  return (
    <g>
      <polygon points={P([[-w / 2, -h / 2], [w / 2 - f, -h / 2], [w / 2, -h / 2 + f], [w / 2, h / 2], [-w / 2, h / 2]])} fill={T[0]} stroke={T[2]} strokeWidth={s * 0.04} />
      <polygon points={P([[w / 2 - f, -h / 2], [w / 2, -h / 2 + f], [w / 2 - f, -h / 2 + f]])} fill={T[2]} />
      {[0, 1, 2].map((i) => (
        <rect key={i} x={-w / 2 + s * 0.08} y={-h / 2 + f + s * 0.06 + i * s * 0.13} width={w - s * 0.16 - (i === 2 ? s * 0.12 : 0)} height={s * 0.045} fill={line} />
      ))}
    </g>
  );
};
/** 硬币：等距扁圆柱 */
export const CoinIcon: React.FC<IconProps> = ({ s, lit, color }) => {
  const T = pick(lit, color, PAL.mustard), r = s * 0.36, th = s * 0.12;
  return (
    <g>
      <path d={`M${-r},0 L${-r},${th} A${r},${r * 0.58} 0 0 0 ${r},${th} L${r},0 Z`} fill={T[2]} />
      <ellipse cx={0} cy={0} rx={r} ry={r * 0.58} fill={T[0]} />
      <ellipse cx={0} cy={0} rx={r * 0.62} ry={r * 0.36} fill="none" stroke={T[1]} strokeWidth={s * 0.05} />
    </g>
  );
};
/** 水滴 */
export const DropIcon: React.FC<IconProps> = ({ s, lit, color }) => {
  const T = pick(lit, color, PAL.blue), r = s * 0.28;
  return (
    <g>
      <path d={`M0,${-s * 0.42} C${r * 0.6},${-s * 0.18} ${r * 1.3},${-s * 0.02} ${r * 1.0},${s * 0.18} A${r},${r} 0 0 1 ${-r},${s * 0.18} C${-r * 1.3},${-s * 0.02} ${-r * 0.6},${-s * 0.18} 0,${-s * 0.42} Z`} fill={T[1]} />
      <path d={`M0,${-s * 0.42} C${r * 0.6},${-s * 0.18} ${r * 1.3},${-s * 0.02} ${r * 1.0},${s * 0.18} A${r},${r} 0 0 1 0,${s * 0.38} Z`} fill={T[2]} />
      <ellipse cx={-r * 0.4} cy={s * 0.08} rx={r * 0.18} ry={r * 0.3} fill={T[0]} />
    </g>
  );
};
/** 闪电（电、能量） */
export const BoltIcon: React.FC<IconProps> = ({ s, lit, color }) => {
  const T = pick(lit, color, PAL.mustard);
  return (
    <g>
      <polygon points={P([[s * 0.08, -s * 0.44], [-s * 0.24, s * 0.06], [-s * 0.02, s * 0.06], [-s * 0.1, s * 0.44], [s * 0.24, -s * 0.08], [s * 0.02, -s * 0.08]])} fill={T[1]} />
      <polygon points={P([[s * 0.08, -s * 0.44], [s * 0.02, -s * 0.08], [s * 0.24, -s * 0.08], [-s * 0.1, s * 0.44], [0, -s * 0.0]])} fill={T[2]} />
    </g>
  );
};
/** 太阳（天数、日照） */
export const SunIcon: React.FC<IconProps> = ({ s, lit }) => {
  const c = lit === false ? "#D8CCB6" : "#E4A93A";
  return (
    <g>
      {Array.from({ length: 8 }, (_, i) => {
        const a = (i / 8) * Math.PI * 2;
        return <line key={i} x1={Math.cos(a) * s * 0.36} y1={Math.sin(a) * s * 0.36} x2={Math.cos(a) * s * 0.5} y2={Math.sin(a) * s * 0.5} stroke={c} strokeWidth={s * 0.09} strokeLinecap="round" />;
      })}
      <circle r={s * 0.26} fill={c} />
      {lit === false ? null : <circle cx={-s * 0.07} cy={-s * 0.07} r={s * 0.12} fill="#F4CB6A" />}
    </g>
  );
};

export const ICONS = { cube: CubeIcon, chip: ChipIcon, person: PersonIcon, server: ServerIcon, doc: DocIcon, coin: CoinIcon, drop: DropIcon, bolt: BoltIcon, sun: SunIcon };
export type IconName = keyof typeof ICONS;
