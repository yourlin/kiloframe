// 把 Pen 记下的图元画成 SVG（在 y 向上的米制组里用）。镂空按顺序挖掉此前的全部内容。
import React from "react";
import type { Op, Paint, Grad } from "./pen";

const isGrad = (p: Paint): p is Grad => typeof p !== "string";

/** 把图元渲染成 SVG 元素。id 是这张纸唯一的前缀；asMask=true 时画成纯白（给遮罩用） */
export function renderOps(ops: Op[], id: string, bounds: [number, number, number, number]): React.ReactNode {
  const defs: React.ReactNode[] = [];
  const clips = new Map<string, string>();
  let gi = 0;
  let mi = 0;
  const paintRef = (p: Paint): string => {
    if (!isGrad(p)) return p;
    const gid = `${id}-g${gi++}`;
    const stops = p.stops.map(([o, c], k) => <stop key={k} offset={o} stopColor={c} />);
    defs.push(
      p.kind === "radial" ? (
        <radialGradient key={gid} id={gid} gradientUnits="userSpaceOnUse" cx={p.geo[0]} cy={p.geo[1]} r={p.geo[2]}>{stops}</radialGradient>
      ) : (
        <linearGradient key={gid} id={gid} gradientUnits="userSpaceOnUse" x1={p.geo[0]} y1={p.geo[1]} x2={p.geo[2]} y2={p.geo[3]}>{stops}</linearGradient>
      ),
    );
    return `url(#${gid})`;
  };
  const clipRef = (d?: string) => {
    if (!d) return undefined;
    let cid = clips.get(d);
    if (!cid) {
      cid = `${id}-c${clips.size}`;
      clips.set(d, cid);
      defs.push(<clipPath key={cid} id={cid}><path d={d} /></clipPath>);
    }
    return `url(#${cid})`;
  };
  const el = (op: Op, k: number, black: boolean): React.ReactNode => {
    const cp = clipRef(op.clip);
    if (op.t === "fill")
      return <path key={k} d={op.d} fill={black ? "#000" : paintRef(op.paint)} fillOpacity={op.alpha} fillRule={op.rule} clipPath={cp} />;
    if (op.t === "stroke")
      return (
        <path key={k} d={op.d} fill="none" stroke={black ? "#000" : paintRef(op.paint)} strokeOpacity={op.alpha} strokeWidth={op.width}
          strokeLinecap={op.cap} strokeLinejoin="round" strokeDasharray={op.dash?.join(" ")} clipPath={cp} />
      );
    return (
      <g key={k} clipPath={cp}>
        <text transform={`translate(${op.x} ${op.y}) scale(1 -1) rotate(${(-op.rot * 180) / Math.PI})`} x={0} y={0}
          fontSize={op.size} fontFamily={op.font} fontWeight={op.weight} textAnchor={op.anchor} dominantBaseline="central"
          fill={black ? "#000" : paintRef(op.fill)} fillOpacity={op.alpha}>{op.s}</text>
      </g>
    );
  };
  let content: React.ReactNode[] = [];
  let i = 0;
  while (i < ops.length) {
    if (!ops[i].cut) { content.push(el(ops[i], i, false)); i++; continue; }
    const cuts: React.ReactNode[] = [];
    while (i < ops.length && ops[i].cut) { cuts.push(el(ops[i], i, true)); i++; }
    const mid = `${id}-m${mi++}`;
    defs.push(
      <mask key={mid} id={mid} maskUnits="userSpaceOnUse" x={bounds[0]} y={bounds[1]} width={bounds[2]} height={bounds[3]}>
        <rect x={bounds[0]} y={bounds[1]} width={bounds[2]} height={bounds[3]} fill="#fff" />
        {cuts}
      </mask>,
    );
    content = [<g key={`cut${mid}`} mask={`url(#${mid})`}>{content}</g>];
  }
  return (
    <>
      <defs>{defs}</defs>
      {content}
    </>
  );
}

/** "#rrggbb" → [r, g, b] 0..1 */
export const rgb01 = (hex: string): [number, number, number] => {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** 混合两个十六进制颜色 */
export const mixHex = (a: string, b: string, t: number) => {
  const A = rgb01(a), B = rgb01(b);
  const c = A.map((v, i) => Math.round((v + (B[i] - v) * t) * 255));
  return `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
};

/** 把 React 的 useId 变成能放进 url(#…) 的 id */
export const safeId = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "");
