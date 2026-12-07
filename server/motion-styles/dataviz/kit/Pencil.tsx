// 红蓝铅笔：唯一的表演者（屏幕层）。六棱笔杆一半蓝一半红、削尖的木锥、笔芯；
// 光从左上来，影子落在右下，抬得越高影子越远越软；景深：笔尖清楚、笔身虚。
import React, { useId } from "react";
import { clamp, eio, lerp } from "./math";
import { Cam, View, s2w, useView, w2s } from "./camera";
import { Pt } from "./geometry";
import { P } from "./theme";

const cleanId = (s: string) => s.replace(/[^a-zA-Z0-9_-]/g, "");

export type PencilProps = {
  /** 笔尖的屏幕坐标（像素）。世界坐标用 w2s 换算，或者用 tipWorld */
  tip?: Pt;
  /** 笔尖的世界坐标（配合 cam） */
  tipWorld?: Pt;
  cam?: Cam;
  /** 大小（× 画面基准）。常用 0.72 × zoom^0.6 */
  s?: number;
  /** 离纸高度 0..1.2 */
  lift?: number;
  /** 0 = 蓝头朝下，1 = 翻成红头（中间是首尾翻转） */
  flip?: number;
  /** 额外虚化（前景散焦），像素 */
  blur?: number;
  /** 笔尖对焦程度 0..1 */
  focus?: number;
  /** 笔身从笔尖伸出的方向（屏幕弧度）：0.62 = 往右下；数据密时加大到 ~1.0 让笔身别压住新点 */
  ang?: number;
  alpha?: number;
};

const Body: React.FC<{ end: "blue" | "red"; as: number; fill?: string }> = ({ end, as, fill }) => {
  const Lg = 16, Lw = 58, Wd = 24, len = 1400;
  const cA = end === "red" ? P.red : P.blue, cB = end === "red" ? P.blue : P.red;
  const sc: string[] = [];
  for (let i = 0; i <= 6; i++) sc.push(`L${Lg + Lw + (i % 2 ? 5 : 0)} ${-Wd / 2 + (Wd * i) / 6}`);
  const f = (c: string) => fill || c;
  return (
    <g transform={`scale(${as} 1)`}>
      <rect x={Lg + Lw - 2} y={-Wd / 2} width={len * 0.5} height={Wd} fill={f(cA)} />
      <rect x={Lg + Lw - 2 + len * 0.5} y={-Wd / 2} width={len * 0.5} height={Wd} fill={f(cB)} />
      {fill ? null : <rect x={Lg + Lw - 2} y={-Wd / 2 + 3} width={len} height={5} fill="rgba(255,255,255,.18)" />}
      {fill ? null : <rect x={Lg + Lw - 2} y={Wd / 2 - 6} width={len} height={6} fill="rgba(0,0,0,.16)" />}
      <path d={`M${Lg * 0.9} -3.2L${Lg + Lw} ${-Wd / 2}${sc.join("")}L${Lg * 0.9} 3.2Z`} fill={f(P.wood)} />
      {fill ? null : <path d={`M${Lg * 0.9} 1L${Lg + Lw} ${Wd / 2 - 2}L${Lg + Lw} ${Wd / 2}L${Lg * 0.9} 3.2Z`} fill="rgba(150,110,60,.25)" />}
      <path d={`M0 0L${Lg} -3.6L${Lg} 3.6Z`} fill={f(end === "red" ? P.leadRed : P.leadBlue)} />
    </g>
  );
};

/** 铅笔（放在 DatavizFrame 的 overlay 里） */
export const Pencil: React.FC<PencilProps> = ({ tip, tipWorld, cam, s = 1, lift = 0, flip = 0, blur = 0, ang = 0.62, alpha = 1, focus = 1 }) => {
  const v: View = useView();
  const id = "dvp" + cleanId(useId());
  if (alpha <= 0) return null;
  const tp: Pt | null = tip ?? (tipWorld && cam ? w2s(v, cam, tipWorld[0], tipWorld[1]) : null);
  if (!tp) return null;
  const S = s * v.k;
  const axisScale = Math.cos(clamp(flip) * Math.PI), end = axisScale >= 0 ? "blue" : "red", as = Math.max(0.04, Math.abs(axisScale));
  const lz = 1 + lift * 0.35; // 离镜头越近越大
  const tr = `translate(${tp[0]} ${tp[1]}) rotate(${(ang * 180) / Math.PI}) scale(${S * lz}) translate(${180 * (1 - as)} 0)`;
  const sh = (3 + lift * 70 * s) * v.k, sb = (2 + lift * 16 + blur * 0.5) * v.k;
  const b = (blur + lift * 2.5) * v.k;
  const dof = b > 0.3 || focus < 1;
  const gx2 = tp[0] + Math.cos(ang) * 260 * S, gy2 = tp[1] + Math.sin(ang) * 260 * S;
  return (
    <g opacity={alpha}>
      <defs>
        <filter id={id + "s"} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={sb / 2} /></filter>
        <filter id={id + "b"} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={(b + 4 * v.k) / 2} /></filter>
        <filter id={id + "t"} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation={b > 0.3 ? b / 2 : 0} /></filter>
        <linearGradient id={id + "g"} gradientUnits="userSpaceOnUse" x1={tp[0]} y1={tp[1]} x2={gx2} y2={gy2}>
          <stop offset="0" stopColor="#fff" stopOpacity={focus} /><stop offset="1" stopColor="#fff" stopOpacity={0} />
        </linearGradient>
        <mask id={id + "m"} maskUnits="userSpaceOnUse" x={-v.W} y={-v.H} width={v.W * 3} height={v.H * 3}>
          <rect x={-v.W} y={-v.H} width={v.W * 3} height={v.H * 3} fill={`url(#${id}g)`} />
        </mask>
      </defs>
      {/* 影子：光在左上 */}
      <g transform={`translate(${sh * 0.8} ${sh * 1.1})`} filter={`url(#${id}s)`} opacity={0.2 - lift * 0.08}>
        <g transform={tr}><Body end={end} as={as} fill={P.shadow} /></g>
      </g>
      {dof ? (
        <>
          <g filter={`url(#${id}b)`}><g transform={tr}><Body end={end} as={as} /></g></g>
          {focus > 0 ? <g mask={`url(#${id}m)`}><g filter={b > 0.3 ? `url(#${id}t)` : undefined}><g transform={tr}><Body end={end} as={as} /></g></g></g> : null}
        </>
      ) : (
        <g transform={tr}><Body end={end} as={as} /></g>
      )}
    </g>
  );
};

/** 铅笔的一段活动：[t0, t1] 里笔尖跟着 tip(t)（世界坐标），抬笔高度 lift(t) */
export type PencilAct = { t0: number; t1: number; tip: (t: number) => Pt; lift: (t: number) => number };

/**
 * 铅笔编排：活动之间自动过渡。间隔 ≤ 1.6 秒时抬笔跳过去（弧形抬起），更长就出画（0.9 秒）再回来。
 * off(t) = 画面外右下的世界坐标（通常 s2w(view, cam(t), W + 230, H + 240)）。返回 null 表示不在画面里。
 */
export const pencilAt = (acts: PencilAct[], t: number, off: (t: number) => Pt, dur = 1e9): { p: Pt; lift: number } => {
  const A = [...acts].sort((a, b) => a.t0 - b.t0);
  let cur: PencilAct | null = null, prev: PencilAct | null = null, next: PencilAct | null = null;
  for (const a of A) {
    if (t >= a.t0 && t <= a.t1) { cur = a; break; }
    if (a.t1 < t) prev = a;
    if (a.t0 > t) { next = a; break; }
  }
  if (cur) return { p: cur.tip(t), lift: cur.lift(t) };
  const pa = prev ? prev.tip(prev.t1) : off(t), na = next ? next.tip(next.t0) : off(t);
  const t0 = prev ? prev.t1 : 0, t1 = next ? next.t0 : dur, gap = t1 - t0;
  if (gap > 1.6 || !prev || !next) {
    const mid = (t0 + t1) / 2, o = off(t);
    if (!prev || (next && t > mid)) {
      const u = eio(clamp((t - Math.max(t0, t1 - 0.9)) / Math.min(0.9, t1 - t0)));
      return { p: [lerp(o[0], na[0], u), lerp(o[1], na[1], u)], lift: lerp(0.8, next ? next.lift(next.t0) : 0.8, u) };
    }
    const u = eio(clamp((t - t0) / 0.9));
    return { p: [lerp(pa[0], o[0], u), lerp(pa[1], o[1], u)], lift: lerp(prev.lift(prev.t1), 0.8, u) };
  }
  const u = eio(clamp((t - t0) / gap));
  return { p: [lerp(pa[0], na[0], u), lerp(pa[1], na[1], u)], lift: Math.max(lerp(prev.lift(prev.t1), next.lift(next.t0), u), Math.sin(u * Math.PI) * Math.min(0.5, gap * 0.9)) };
};

/** 画面外右下角的世界坐标（铅笔出画、入画用） */
export const offstage = (v: View, cam: Cam): Pt => s2w(v, cam, v.W + 230 * v.k, v.H + 240 * v.k);

/** 落点动作：笔沿线段从上一个点画到这个点，最后 30% 抬一下再点下（tap） */
export const tapAct = (a: (t: number) => Pt, b: (t: number) => Pt, tLand: number, travel: number, jitter = false): PencilAct => {
  const t0 = tLand - travel;
  return {
    t0, t1: tLand,
    tip: (t) => { const A = a(t), B = b(t), u = clamp((t - t0) / travel); let x = lerp(A[0], B[0], u), y = lerp(A[1], B[1], u); if (jitter) { x += (Math.sin(t * 97) * 0.5) * 5; y += (Math.sin(t * 131) * 0.5) * 7; } return [x, y]; },
    lift: (t) => { const u = clamp((t - t0) / travel); return u > 0.7 ? 0.22 * Math.sin(((u - 0.7) / 0.3) * Math.PI) : 0.03; },
  };
};
