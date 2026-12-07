// 真实世界：暗房、木桌、胡桃木框的灯盒（黑色内衬）、盒口洒到桌面和木框上的暖光。
// 放在 <LightBox> 里，和盒内的纸层一起用；相机从 z ≈ 1.45 推进到 .56 就是“推进灯盒”，反过来是“拉出灯盒”。
import React, { useId } from "react";
import { useLamp } from "./LightBox";
import { safeId } from "./svgops";
import { clamp } from "./theme";

export type RoomBoxProps = {
  /** 盒口溢光 0..1（跟着开灯走），默认 1 */
  spill?: number;
  /** 溢光颜色，默认 #ffc98a */
  spillCol?: string;
  /** 墙（中心、四周）和桌面颜色 */
  wall?: [string, string];
  table?: string;
  /** 木框颜色，默认胡桃木 #8a6a52 */
  wood?: string;
};

type V3 = [number, number, number];

export const RoomBox: React.FC<RoomBoxProps> = (p) => {
  const L = useLamp();
  const id = safeId(useId());
  const { w, h, d, front, border } = L.box;
  const W = w + border * 2, H = h + border * 2;
  const spill = clamp(p.spill ?? 1);
  const sc = p.spillCol ?? "#ffc98a";
  const wood = p.wood ?? "#8a6a52";
  const nearZ = L.cam.z - 0.06;
  const pr = (v: V3) => L.project(v[0], v[1], Math.min(v[2], nearZ));
  const poly = (vs: V3[]) => vs.map((v) => { const q = pr(v); return `${q.x.toFixed(1)},${q.y.toFixed(1)}`; }).join(" ");
  const ty = -H / 2;
  const back = front - d;
  // 桌面：从墙脚到相机前
  const tableP = poly([[-2.2, ty, -0.9], [2.2, ty, -0.9], [2.2, ty, nearZ], [-2.2, ty, nearZ]]);
  const horizon = pr([0, ty, -0.9]).y;
  const near = pr([0, ty, nearZ]).y;
  // 溢光椭圆（桌面上，盒口前方）
  const c0 = pr([0, ty, front + 0.18]);
  const cN = pr([0, ty, front + 0.02]);
  const cF = pr([0, ty, front + 0.42]);
  const cx = pr([0.45, ty, front + 0.18]);
  const rx = Math.abs(cx.x - c0.x) * 1.4, ry = Math.max(4, Math.abs(cN.y - cF.y) * 0.75);
  // 框：正面
  const F = pr([0, 0, front + 0.004]);
  const s = F.s;
  const inner = { l: -w / 2, r: w / 2, t: h / 2, b: -h / 2 };
  // 内衬四壁（盒内，从正面到背板）
  const liner = [
    [[inner.l, inner.b, front], [inner.r, inner.b, front], [inner.r, inner.b, back], [inner.l, inner.b, back]],
    [[inner.l, inner.t, front], [inner.r, inner.t, front], [inner.r, inner.t, back], [inner.l, inner.t, back]],
    [[inner.l, inner.b, front], [inner.l, inner.t, front], [inner.l, inner.t, back], [inner.l, inner.b, back]],
    [[inner.r, inner.b, front], [inner.r, inner.t, front], [inner.r, inner.t, back], [inner.r, inner.b, back]],
  ] as V3[][];
  // 盒子外侧（相机偏离正面时看得到）
  const outer = [
    [[-W / 2, H / 2, front], [W / 2, H / 2, front], [W / 2, H / 2, back], [-W / 2, H / 2, back]],
    [[-W / 2, -H / 2, front], [-W / 2, H / 2, front], [-W / 2, H / 2, back], [-W / 2, -H / 2, back]],
    [[W / 2, -H / 2, front], [W / 2, H / 2, front], [W / 2, H / 2, back], [W / 2, -H / 2, back]],
  ] as V3[][];
  const wallC = p.wall ?? ["#2a2018", "#0a0806"];
  const backP = poly([[inner.l, inner.b, back], [inner.r, inner.b, back], [inner.r, inner.t, back], [inner.l, inner.t, back]]);
  const Wf = W * s, Hf = H * s, rr = 0.006;
  const holePath = `M${(-w / 2 + rr) * s} ${(-h / 2) * s} H${(w / 2 - rr) * s} Q${(w / 2) * s} ${(-h / 2) * s} ${(w / 2) * s} ${(-h / 2 + rr) * s} V${(h / 2 - rr) * s} Q${(w / 2) * s} ${(h / 2) * s} ${(w / 2 - rr) * s} ${(h / 2) * s} H${(-w / 2 + rr) * s} Q${(-w / 2) * s} ${(h / 2) * s} ${(-w / 2) * s} ${(h / 2 - rr) * s} V${(-h / 2 + rr) * s} Q${(-w / 2) * s} ${(-h / 2) * s} ${(-w / 2 + rr) * s} ${(-h / 2) * s} Z`;
  const outerPath = `M${(-W / 2) * s} ${(-H / 2) * s} H${(W / 2) * s} V${(H / 2) * s} H${(-W / 2) * s} Z`;
  return (
    <>
      {/* 墙 + 桌（最后面） */}
      <svg width={L.W} height={L.H} style={{ position: "absolute", left: 0, top: 0, zIndex: 1 }}>
        <defs>
          <radialGradient id={`${id}-wall`} cx="50%" cy="42%" r="75%">
            <stop offset={0} stopColor={wallC[0]} />
            <stop offset={1} stopColor={wallC[1]} />
          </radialGradient>
          <linearGradient id={`${id}-tab`} gradientUnits="userSpaceOnUse" x1={0} y1={horizon} x2={0} y2={near}>
            <stop offset={0} stopColor="#1e140c" />
            <stop offset={1} stopColor={p.table ?? "#4a3222"} />
          </linearGradient>
          <filter id={`${id}-wg`} x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency="0.004 0.05" numOctaves={3} seed={9} result="n" />
            <feColorMatrix in="n" type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1" result="g" />
            <feComposite in="SourceGraphic" in2="g" operator="arithmetic" k2={1} k3={0.09} k4={-0.045} result="m" />
            <feComposite in="m" in2="SourceAlpha" operator="in" />
          </filter>
          <radialGradient id={`${id}-sp`}>
            <stop offset={0} stopColor={sc} stopOpacity={0.55} />
            <stop offset={0.45} stopColor={sc} stopOpacity={0.22} />
            <stop offset={1} stopColor={sc} stopOpacity={0} />
          </radialGradient>
        </defs>
        <rect x={0} y={0} width={L.W} height={L.H} fill={`url(#${id}-wall)`} />
        <polygon points={tableP} fill={`url(#${id}-tab)`} filter={`url(#${id}-wg)`} />
        <ellipse cx={c0.x} cy={c0.y} rx={rx} ry={ry} fill={`url(#${id}-sp)`} opacity={spill} style={{ mixBlendMode: "plus-lighter" }} />
      </svg>
      {/* 外侧壁 + 背板 + 内衬（在所有纸层后面） */}
      <svg width={L.W} height={L.H} style={{ position: "absolute", left: 0, top: 0, zIndex: L.zIndex(back - 0.02) }}>
        {outer.map((q, i) => <polygon key={`o${i}`} points={poly(q)} fill={i === 0 ? "#3a2a1e" : "#24180f"} />)}
        <polygon points={backP} fill="#0a0806" />
        {liner.map((q, i) => <polygon key={`l${i}`} points={poly(q)} fill={i === 0 ? "#2a1c12" : i === 1 ? "#0e0906" : "#1a110b"} />)}
      </svg>
      {/* 木框正面（最前面） */}
      <div style={{ position: "absolute", left: F.x - Wf / 2, top: F.y - Hf / 2, width: Wf, height: Hf, zIndex: L.zIndex(front + 0.004), pointerEvents: "none",
        filter: `drop-shadow(0 ${(0.004 * s).toFixed(1)}px ${(0.01 * s).toFixed(1)}px rgba(0,0,0,.6))` }}>
        <svg width={Wf} height={Hf} viewBox={`${(-W / 2) * s} ${(-H / 2) * s} ${Wf} ${Hf}`} style={{ display: "block", overflow: "visible" }}>
          <defs>
            <linearGradient id={`${id}-wd`} x1="0" y1="0" x2="0" y2="1">
              <stop offset={0} stopColor={wood} />
              <stop offset={0.5} stopColor="#6e5040" />
              <stop offset={1} stopColor="#4e3628" />
            </linearGradient>
            <filter id={`${id}-wf`} x="0" y="0" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency={`${(4 / s).toFixed(5)} ${(90 / s).toFixed(5)}`} numOctaves={3} seed={2} result="n" />
              <feColorMatrix in="n" type="matrix" values="1 0 0 0 0  1 0 0 0 0  1 0 0 0 0  0 0 0 0 1" result="g" />
              <feComposite in="SourceGraphic" in2="g" operator="arithmetic" k2={1} k3={0.22} k4={-0.11} result="m" />
              <feComposite in="m" in2="SourceAlpha" operator="in" />
            </filter>
            <filter id={`${id}-sg`} x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation={0.012 * s} /></filter>
            <clipPath id={`${id}-fc`}><path d={`${outerPath} ${holePath}`} clipRule="evenodd" /></clipPath>
          </defs>
          <path d={`${outerPath} ${holePath}`} fillRule="evenodd" fill={`url(#${id}-wd)`} filter={`url(#${id}-wf)`} />
          {/* 倒角的亮边和暗边 */}
          <path d={outerPath} fill="none" stroke="rgba(255,225,190,.22)" strokeWidth={0.0025 * s} />
          <path d={holePath} fill="none" stroke="rgba(0,0,0,.55)" strokeWidth={0.004 * s} />
          {/* 盒口的光照到木框内缘 */}
          <g clipPath={`url(#${id}-fc)`} opacity={spill * 0.8} style={{ mixBlendMode: "plus-lighter" }}>
            <path d={holePath} fill="none" stroke={sc} strokeWidth={0.02 * s} filter={`url(#${id}-sg)`} opacity={0.55} />
          </g>
        </svg>
      </div>
    </>
  );
};
