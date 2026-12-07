// 转场都是纸的动作：翻页对折（FoldOver）、从角上揭开（PagePeel）、整张飞走（SheetFly）。没有叠化。
// 用法：把"走的那一页"包进转场组件，"来的那一页"画在它下面。
import React from "react";
import { AbsoluteFill } from "remotion";
import { Pt } from "./geom";
import { EASE, seg } from "./motion";
import { GROUND_COLOR, Ground, useU } from "./theme";
import { PaperGround } from "./Paper";

/**
 * 对折翻页：右半张沿中线向左折过来（cos 压缩，翻过 90° 露出纸背面），然后整张向左滑走。
 * 旧版：折 0.38 s（easeInOut），随后 0.4～0.7 s 滑出。t0 = 开始折的时刻
 */
export const FoldOver: React.FC<{ t: number; t0: number; fold?: number; slide?: number; backGround?: Ground; children: React.ReactNode }> = ({ t, t0, fold = 0.38, slide = 0.5, backGround = "rice", children }) => {
  const { W } = useU();
  if (t < t0) return <AbsoluteFill>{children}</AbsoluteFill>;
  const u = seg(t, t0, t0 + fold), s = Math.cos(Math.PI * EASE.inOut(u));
  const ox = -EASE.inOut(seg(t, t0 + fold * 0.8, t0 + fold + slide)) * W * 0.6;
  if (ox <= -W * 0.6 + 1) return null;
  return (
    <AbsoluteFill style={{ transform: `translateX(${ox}px)` }}>
      <AbsoluteFill style={{ clipPath: `inset(0 50% 0 0)`, filter: "drop-shadow(6px 8px 20px rgba(0,0,0,.45))" }}>{children}</AbsoluteFill>
      <AbsoluteFill style={{ transform: `translateX(${W / 2}px) scaleX(${s}) translateX(${-W / 2}px)`, transformOrigin: "0 0" }}>
        {s > 0 ? (
          <AbsoluteFill style={{ clipPath: `inset(0 0 0 50%)` }}>
            {children}
            <AbsoluteFill style={{ left: "50%", backgroundColor: `rgba(40,20,10,${0.35 * (1 - s)})` }} />
          </AbsoluteFill>
        ) : (
          <AbsoluteFill style={{ clipPath: `inset(0 0 0 50%)` }}>
            <PaperGround kind={backGround} tint={`rgba(120,90,60,${0.15 + 0.2 * (1 + s)})`} />
          </AbsoluteFill>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/** 半平面裁切多边形：保留 a·x + b·y <= c 的部分 */
function clipHalf(poly: Pt[], a: number, b: number, c: number): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i < poly.length; i++) {
    const P = poly[i], Q = poly[(i + 1) % poly.length];
    const dp = a * P[0] + b * P[1] - c, dq = a * Q[0] + b * Q[1] - c;
    if (dp <= 0) out.push(P);
    if (dp * dq < 0) { const k = dp / (dp - dq); out.push([P[0] + (Q[0] - P[0]) * k, P[1] + (Q[1] - P[1]) * k]); }
  }
  return out;
}
const poly2css = (p: Pt[]) => `polygon(${p.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")})`;
/**
 * 揭纸：从右上角沿 45° 折线揭开，揭起的部分翻成纸背面盖在上面，随进度扫过整张。
 * 旧版黎明转场约 1.2 s。back = 纸背面（底纸种类），t0 / dur 秒
 */
export const PagePeel: React.FC<{ t: number; t0: number; dur?: number; back?: Ground; children: React.ReactNode }> = ({ t, t0, dur = 1.2, back = "indigo", children }) => {
  const { W, H } = useU();
  if (t < t0) return <AbsoluteFill>{children}</AbsoluteFill>;
  const p = EASE.inOut(seg(t, t0, t0 + dur));
  if (p >= 1) return null;
  const d = p * (W + H) * 1.02, c = W - d; // 折线 x - y = c
  const rect: Pt[] = [[0, 0], [W, 0], [W, H], [0, H]];
  const keep = clipHalf(rect, 1, -1, c);
  const peeled = clipHalf(rect, -1, 1, -c);
  const flap = peeled.map(([x, y]) => [y + c, x - c] as Pt);
  return (
    <AbsoluteFill>
      {keep.length > 2 ? <AbsoluteFill style={{ clipPath: poly2css(keep) }}>{children}</AbsoluteFill> : null}
      {flap.length > 2 ? (
        <AbsoluteFill style={{ filter: "drop-shadow(-10px 14px 18px rgba(0,0,0,.4))" }}>
          <AbsoluteFill style={{ clipPath: poly2css(flap), backgroundColor: GROUND_COLOR[back] }}>
            <PaperGround kind={back} tint="rgba(255,255,255,.08)" />
          </AbsoluteFill>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};

/** 整张飞走：向右上飞出并旋转，纸影随离地变大。旧版 0.5 s（easeIn），t0 秒 */
export const SheetFly: React.FC<{ t: number; t0: number; dur?: number; dir?: [number, number]; children: React.ReactNode }> = ({ t, t0, dur = 0.5, dir = [1, -0.6], children }) => {
  const { W } = useU();
  if (t < t0) return <AbsoluteFill>{children}</AbsoluteFill>;
  const u = EASE.in(seg(t, t0, t0 + dur));
  if (u >= 1) return null;
  const lift = Math.sin(Math.min(1, u * 2) * Math.PI * 0.5);
  return (
    <AbsoluteFill style={{ transform: `translate(${dir[0] * u * W * 1.2}px, ${dir[1] * u * W * 1.2}px) rotate(${u * 18}deg) scale(${1 + 0.05 * lift})`, filter: `drop-shadow(${6 + 30 * lift}px ${8 + 40 * lift}px ${10 + 30 * lift}px rgba(30,6,8,.45))` }}>
      {children}
    </AbsoluteFill>
  );
};
