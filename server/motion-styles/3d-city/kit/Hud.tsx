// 追车导航的 HUD：下一个转弯卡、速度徽章、到达时间卡——三块都是深色玻璃卡，路线青做高亮，不进 WebGL。
// 和路线 / 车辆一样，props 全部按 frame 的纯函数传进来（chaseCam 的返回值 + 一个 NavInfo），组件自己只管淡入和布局。
import React from "react";
import { PAL, TYPE, rgba, useAccent, useStage } from "./theme";
import { clamp, eo, seg } from "./motion";

const glass = (): React.CSSProperties => ({ background: PAL.glass, border: `1px solid ${PAL.glassBorder}`, boxShadow: "0 12px 40px rgba(0,0,0,0.45)", borderRadius: 22 * 0.9, color: PAL.text });

const TurnIcon: React.FC<{ dir: "left" | "right" | "straight"; size?: number; color?: string }> = ({ dir, size = 44, color = "#fff" }) => {
  const flip = dir === "left" ? "scale(-1,1) translate(-48,0)" : undefined;
  if (dir === "straight") return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M24 42V10" /><path d="M13 20l11-11 11 11" />
    </svg>
  );
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
      <g transform={flip}><path d="M14 42V24c0-5 3-8 8-8h16" /><path d="M31 8l8 8-8 8" /></g>
    </svg>
  );
};

export type NavTurn = { dir: "left" | "right"; distance: number; street: string } | null;
export type NavInfo = {
  nextTurn: NavTurn;
  /** 没有下一个转弯时显示的终点街名 */
  destStreet: string;
  thenDistance: number;
  thenDir: "left" | "right" | "straight" | "end";
  /** 全程距离（米），给 EtaCard 算进度条 */
  totalDistance: number;
  remaining: number; // 米
  speedKmh: number;
  arrived: boolean;
};
const fmtDist = (m: number) => (m >= 1000 ? { value: (Math.round(m / 100) / 10).toFixed(1), unit: "km" } : { value: String(Math.max(0, Math.round(m))), unit: "m" });

export type NextTurnCardProps = { nav: NavInfo; a?: number };
/** 下一个转弯卡：左上角，大图标 + 距离 + 街名，下面一行小字是"再之后"的转弯 */
export const NextTurnCard: React.FC<NextTurnCardProps> = ({ nav, a = 1 }) => {
  const { u } = useStage();
  const acc = useAccent();
  const e = eo(a);
  const dir = nav.nextTurn?.dir ?? "straight";
  const d = fmtDist(nav.nextTurn ? nav.nextTurn.distance : nav.remaining);
  const label = nav.nextTurn ? nav.nextTurn.street : nav.destStreet;
  const approaching = nav.nextTurn && nav.nextTurn.distance < 220 ? 1 - nav.nextTurn.distance / 220 : 0;
  return (
    <div style={{ position: "absolute", left: 40 * u, top: 36 * u, opacity: e, translate: `${(1 - e) * -40 * u}px 0` }}>
      <div style={{ ...glass(), width: 480 * u, padding: `${18 * u}px ${22 * u}px`, display: "flex", alignItems: "center", gap: 18 * u,
        boxShadow: `0 12px 40px rgba(0,0,0,0.45), 0 0 ${26 * u * approaching}px ${rgba(acc, 0.5 * approaching)}`, borderColor: rgba(acc, 0.14 + 0.45 * approaching) }}>
        <div style={{ width: 76 * u, height: 76 * u, borderRadius: 18 * u, background: `linear-gradient(160deg, ${acc}, ${rgba(acc, 0.6)})`, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
          <TurnIcon dir={dir} size={50 * u} color={PAL.ink} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8 * u }}>
            <span style={{ fontSize: 52 * u, fontWeight: 600, letterSpacing: -1.5 * u, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{d.value}</span>
            <span style={{ fontSize: 24 * u, fontWeight: 500, color: PAL.dim }}>{d.unit}</span>
          </div>
          <div style={{ fontSize: 22 * u, fontWeight: 500, color: PAL.dim, marginTop: 4 * u, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{label}</div>
        </div>
      </div>
      {nav.nextTurn ? (
        <div style={{ ...glass(), marginTop: 8 * u, width: 340 * u, padding: `${10 * u}px ${16 * u}px`, display: "flex", alignItems: "center", gap: 12 * u, fontSize: 20 * u, color: PAL.dim }}>
          <span>然后</span>
          <span style={{ fontWeight: 600, color: PAL.text, fontVariantNumeric: "tabular-nums" }}>{nav.thenDistance >= 1000 ? (nav.thenDistance / 1000).toFixed(1) + " km" : Math.round(nav.thenDistance) + " m"}</span>
          <div style={{ marginLeft: "auto" }}><TurnIcon dir={nav.thenDir === "end" ? "straight" : nav.thenDir} size={26 * u} color={PAL.dim} /></div>
        </div>
      ) : null}
    </div>
  );
};

export type SpeedBadgeProps = { kmh: number; a?: number };
/** 速度徽章：圆形仪表，红边白底，像路牌速度限制牌 */
export const SpeedBadge: React.FC<SpeedBadgeProps> = ({ kmh, a = 1 }) => {
  const { u } = useStage();
  const e = eo(a);
  return (
    <div style={{ position: "absolute", left: 536 * u, top: 36 * u, opacity: e, scale: `${0.8 + 0.2 * e}` }}>
      <div style={{ width: 76 * u, height: 76 * u, borderRadius: "50%", background: "#fff", border: `${7 * u}px solid #e5323c`, boxShadow: "0 10px 30px rgba(0,0,0,0.45)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "#111" }}>
        <span style={{ fontSize: 28 * u, fontWeight: 700, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{Math.round(kmh)}</span>
        <span style={{ fontSize: 11 * u, fontWeight: 600, marginTop: 2 * u }}>km/h</span>
      </div>
    </div>
  );
};

export type EtaCardProps = { nav: NavInfo; a?: number };
/** 到达时间卡：左下角，剩余时间 / 距离 + 一条带光晕的进度条 */
export const EtaCard: React.FC<EtaCardProps> = ({ nav, a = 1 }) => {
  const { u } = useStage();
  const acc = useAccent();
  const e = eo(a);
  const mins = Math.max(1, Math.ceil(nav.remaining / 600));
  const rem = fmtDist(nav.remaining);
  return (
    <div style={{ position: "absolute", left: 40 * u, bottom: 44 * u, opacity: e, translate: `0 ${(1 - e) * 36 * u}px` }}>
      <div style={{ ...glass(), width: 460 * u, padding: `${18 * u}px ${22 * u}px` }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 * u, color: PAL.dim, fontSize: 18 * u, fontWeight: 600, letterSpacing: 1 }}>
          <span style={{ width: 11 * u, height: 11 * u, borderRadius: "50%", background: acc, boxShadow: `0 0 ${10 * u}px ${acc}` }} />
          <span>{nav.arrived ? "已到达" : "目的地"}</span>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12 * u, marginTop: 8 * u }}>
          <span style={{ fontSize: 42 * u, fontWeight: 600, letterSpacing: -1 * u, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{nav.arrived ? "已到达" : `${mins} 分钟`}</span>
          {!nav.arrived ? <span style={{ fontSize: 22 * u, color: PAL.dim, fontVariantNumeric: "tabular-nums" }}>{rem.value}{rem.unit}</span> : null}
        </div>
        <div style={{ position: "relative", height: 7 * u, borderRadius: 4 * u, background: "rgba(255,255,255,0.12)", marginTop: 16 * u }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, borderRadius: 4 * u, background: `linear-gradient(90deg, ${rgba(acc, 0.7)}, ${acc})`, boxShadow: `0 0 ${10 * u}px ${rgba(acc, 0.6)}`,
            width: `${clamp(1 - nav.remaining / Math.max(1, nav.totalDistance)) * 100}%` }} />
        </div>
      </div>
    </div>
  );
};

export type NavHudProps = { nav: NavInfo; a?: number };
/** 整套导航 HUD：下一转弯卡 + 速度徽章 + 到达时间卡，一次性放进镜头（各卡自己有 100ms 级的错开淡入）。 */
export const NavHud: React.FC<NavHudProps> = ({ nav, a = 1 }) => (
  <>
    <NextTurnCard nav={nav} a={seg(a, 0, 1)} />
    <SpeedBadge kmh={nav.speedKmh} a={seg(a, 0.08, 1)} />
    <EtaCard nav={nav} a={seg(a, 0.16, 1)} />
  </>
);
