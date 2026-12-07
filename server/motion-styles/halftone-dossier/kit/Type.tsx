// 文字：逐字弹入的大标题（可带错版阴影、描边）、下落挤压的标题字母、打字机、静态文字。
import React from "react";
import { C, ROLE, TypeRole } from "./theme";
import { E, lerp, seg, useT } from "./motion";
import { roleAttrs, textWidth } from "./fonts";

export type MisregShadow = { fill: string; dx: number; dy: number };

export type PopTextProps = {
  text: string;
  x: number;
  /** 基线 y */
  y: number;
  size: number;
  /** 开始弹入的秒数（相对所在 Sequence） */
  at?: number;
  /** 每字间隔：标题 0.05～0.08，小字 0.02 */
  stagger?: number;
  /** 每字时长，默认 0.38 */
  d?: number;
  /** 每字从下方多少 px 落下（30～100） */
  from?: number;
  role?: TypeRole;
  fill?: string;
  anchor?: "start" | "middle" | "end";
  /** 额外字距 px */
  ls?: number;
  /** 错版阴影：{fill: C.yellow|C.pink, dx: 8, dy: 8}，正片叠底 */
  shadow?: MisregShadow;
  /** 描边（拟声字：奶油填充 + 16px 藏青描边） */
  stroke?: string;
  sw?: number;
  /** 出齐后的常驻小动作：上下弹跳 amp px（太可爱了那种），从 idleFrom 秒开始 */
  idle?: { from: number; amp?: number; spd?: number };
  /** 抖动（证据确凿时一起抖）：[开始, 结束] 秒，振幅 4px */
  tremble?: [number, number];
  /** 每字轻微歪斜（拟声字，±deg） */
  tilt?: number;
};

/** 按字测位置 */
export function layoutChars(text: string, size: number, role: TypeRole, ls: number, anchor: "start" | "middle" | "end", x: number) {
  const r = ROLE[role];
  const arr = [...text];
  const extra = ls + r.ls * size;
  const widths = arr.map((c) => textWidth(c, size, r.weight));
  const total = widths.reduce((a, b) => a + b, 0) + extra * (arr.length - 1);
  let cx = anchor === "middle" ? x - total / 2 : anchor === "end" ? x - total : x;
  const items = arr.map((ch, i) => {
    const it = { ch, x: cx + widths[i] / 2, w: widths[i] };
    cx += widths[i] + extra;
    return it;
  });
  return { items, total };
}

/** 逐字弹入：每字从下方落下并挤压回弹。标题一律这样出，不淡入 */
export const PopText: React.FC<PopTextProps> = ({
  text, x, y, size, at = 0, stagger = 0.06, d = 0.38, from = 60, role = "headline", fill = C.navy, anchor = "start", ls = 0, shadow, stroke, sw = 0, idle, tremble, tilt = 0,
}) => {
  const t = useT();
  const { items } = layoutChars(text, size, role, ls, anchor, x);
  const base = roleAttrs(role, size, fill);
  const h = size * 0.35;
  return (
    <g>
      {items.map((it, i) => {
        const s = at + i * stagger;
        if (t < s) return null;
        const p = seg(t, s, s + d);
        const sc = E.back(p);
        const sq = 1 + 0.25 * Math.sin(p * Math.PI) * (1 - p);
        let ox = 0;
        let oy = from * (1 - E.out(p));
        let rot = tilt ? tilt * Math.sin(i * 2.3 + 0.7) : 0;
        if (idle && t > idle.from) {
          const b = Math.sin(t * (idle.spd ?? 7) + i * 0.9);
          oy += b * (idle.amp ?? 8);
          rot += b * 2;
        }
        if (tremble && t > tremble[0] && t < tremble[1]) {
          const k = seg(t, tremble[0], tremble[1]);
          ox += Math.sin(t * 70 + i * 2) * 4 * k;
          oy += Math.cos(t * 64 + i) * 4 * k;
        }
        const tf = `translate(${(it.x + ox).toFixed(2)} ${(y + oy).toFixed(2)}) rotate(${rot.toFixed(2)}) translate(0 ${-h}) scale(${(sc / sq).toFixed(3)} ${(sc * sq).toFixed(3)}) translate(0 ${h})`;
        return (
          <g key={i} transform={tf}>
            {shadow ? (
              // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
              <text x={shadow.dx} y={shadow.dy} textAnchor="middle" {...roleAttrs(role, size, shadow.fill)} style={{ ...(base.style ?? {}), mixBlendMode: "multiply" }}>{it.ch}</text>
            ) : null}
            {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
            <text x={0} y={0} textAnchor="middle" {...base} {...(stroke ? { stroke, strokeWidth: sw, paintOrder: "stroke", strokeLinejoin: "round" as const } : {})}>{it.ch}</text>
          </g>
        );
      })}
    </g>
  );
};

/** 标题字母下落：每字 0.2 秒从上方 fall px 落下，间隔 gap 秒（一拍一个），落地挤压回弹 */
export const FallText: React.FC<{
  text: string; x: number; y: number; size: number; at?: number; gap?: number; fall?: number; role?: TypeRole; fill?: string; anchor?: "start" | "middle" | "end"; ls?: number; shadow?: MisregShadow;
}> = ({ text, x, y, size, at = 0, gap = 0.25, fall = 700, role = "display", fill = C.cream, anchor = "middle", ls = 0, shadow }) => {
  const t = useT();
  const { items } = layoutChars(text, size, role, ls, anchor, x);
  return (
    <g>
      {items.map((it, i) => {
        const t0 = at + 0.2 + i * gap;
        if (t < t0 - 0.2) return null;
        const yy = y - fall * (1 - E.in(seg(t, t0 - 0.2, t0)));
        const a = Math.max(0, t - t0);
        const sq = t < t0 ? 1.15 : 1 - 0.28 * Math.exp(-a * 9) * Math.cos(a * 26);
        return (
          <g key={i} transform={`translate(${it.x.toFixed(2)} ${yy.toFixed(2)}) scale(${(1 / sq).toFixed(3)} ${sq.toFixed(3)})`}>
            {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
            {shadow ? <text x={shadow.dx} y={shadow.dy} textAnchor="middle" {...roleAttrs(role, size, shadow.fill)}>{it.ch}</text> : null}
            {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
            <text textAnchor="middle" {...roleAttrs(role, size, fill)}>{it.ch}</text>
          </g>
        );
      })}
    </g>
  );
};

/** 静态文字（HUD、标签、档案字段）。parts 可以分段上色：[["特长："], ["装无辜", C.pink]] */
export const Txt: React.FC<{
  x: number; y: number; size: number; role?: TypeRole; fill?: string; anchor?: "start" | "middle" | "end"; opacity?: number; children?: string; parts?: [string, string?][]; ls?: number;
}> = ({ x, y, size, role = "sans", fill = C.navy, anchor = "start", opacity, children, parts, ls }) => {
  const a = roleAttrs(role, size, fill);
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <text x={x} y={y} textAnchor={anchor} opacity={opacity} {...a} letterSpacing={ls ?? ROLE[role].ls * size}>
      {parts ? parts.map(([s, c], i) => <tspan key={i} fill={c ?? fill} stroke={a.stroke ? c ?? fill : undefined}>{s}</tspan>) : children}
    </text>
  );
};

/** 打字机：从 at 秒开始每秒 rate 个字，每 perLine 字换行，带闪烁光标 */
export const TypeOn: React.FC<{ text: string; x: number; y: number; size: number; at?: number; rate?: number; perLine?: number; lineH?: number; fill?: string; cursor?: string }> = ({
  text, x, y, size, at = 0, rate = 42, perLine = 22, lineH, fill = C.navy, cursor = C.pink,
}) => {
  const t = useT();
  const n = t < at ? 0 : Math.min(text.length, Math.floor((t - at) * rate));
  const s = text.slice(0, n);
  const lh = lineH ?? size * 1.26;
  const lines: string[] = [];
  for (let i = 0; i < Math.max(1, Math.ceil(s.length / perLine)); i++) lines.push(s.slice(i * perLine, i * perLine + perLine));
  const last = lines.length - 1;
  const cw = textWidth(lines[last], size, ROLE.mono.weight) + ROLE.mono.ls * size * lines[last].length;
  return (
    <g>
      {lines.map((l, i) => (
        <Txt key={i} x={x} y={y + i * lh} size={size} role="mono" fill={fill}>{l}</Txt>
      ))}
      <rect x={x + cw + 2} y={y + last * lh - size * 0.84} width={size * 0.52} height={size} fill={cursor} opacity={Math.floor(t * 4) % 2 ? 1 : 0.2} />
    </g>
  );
};

/** 线性插值的数字（计数器）：从 a 到 b，start～end 秒 */
export const countUp = (t: number, a: number, b: number, start: number, end: number) => Math.round(lerp(a, b, E.out(seg(t, start, end))));
