// 群聊卡：开场情境用的去品牌化聊天窗——频道名、红色边条的"升级"消息、头像 + 气泡、打字点、"三天后"分隔条。都是抽象界面，不仿任何真实 IM。
import React from "react";
import { FONT, PAL, glassStyle, rgba, useAccent, useStage } from "./theme";
import { TIMING, eo, riseBlurStyle, seg, slideInStyle } from "./motion";

export type ChatMsg =
  | { kind: "alert"; text: string; at: number }
  | { kind: "msg"; who: string; text: string; at: number; hi?: boolean; color?: string }
  | { kind: "divider"; text: string; at: number }
  | { kind: "typing"; who: string; at: number; until?: number; color?: string };

export type ChatCardProps = {
  /** 频道名："# 客户A-支持群 · 24 人" */
  channel: string;
  items: ChatMsg[];
  x: number; y: number; w: number;
  t: number; t0?: number;
  /** 整卡转灰（"三天后"没人回答时）：开始的秒数 */
  grayAt?: number;
};
const Avatar: React.FC<{ who: string; color: string; u: number }> = ({ who, color, u }) => (
  <div style={{ width: 68 * u, height: 68 * u, borderRadius: "50%", background: color, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 30 * u, color: PAL.bg, flex: "none" }}>{Array.from(who)[0]}</div>
);
const TypingDots: React.FC<{ t: number; u: number }> = ({ t, u }) => (
  <span style={{ display: "inline-flex", gap: 10 * u, marginLeft: 14 * u }}>
    {[0, 0.18, 0.36].map((d, i) => { const ph = ((t - d) % 1.1) / 1.1; const up = ph < 0.4 ? Math.sin(ph / 0.4 * Math.PI) : 0; return <i key={i} style={{ width: 12 * u, height: 12 * u, borderRadius: "50%", background: PAL.mute, transform: `translateY(${(-10 * up).toFixed(1)}px)`, opacity: 0.4 + 0.6 * up }} />; })}
  </span>
);
/** 群聊卡：玻璃卡里一条条消息按 at（镜内秒）出现 */
export const ChatCard: React.FC<ChatCardProps> = ({ channel, items, x, y, w, t, t0 = 0, grayAt }) => {
  const acc = useAccent();
  const { u } = useStage();
  const g = grayAt !== undefined ? eo(seg(t, grayAt, grayAt + 1.2)) : 0;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, padding: `${30 * u}px ${44 * u}px ${36 * u}`, ...glassStyle(u), ...riseBlurStyle(t, t0, 0.8, 20 * u), filter: g > 0 ? `grayscale(${g.toFixed(2)}) brightness(${(1 - 0.25 * g).toFixed(2)})` : undefined }}>
      <div style={{ fontFamily: FONT.sans, fontSize: 26 * u, color: PAL.mute, borderBottom: "1px solid rgba(255,255,255,0.1)", paddingBottom: 18 * u, marginBottom: 6 * u }}>{channel}</div>
      {items.map((it, i) => {
        const T0 = t0 + it.at;
        if (it.kind === "alert") return (
          <div key={i} style={{ margin: `${14 * u}px 0`, padding: `${18 * u}px ${26 * u}px`, borderLeft: `${6 * u}px solid ${PAL.red}`, background: rgba(PAL.red, 0.12), borderRadius: 10 * u, fontFamily: FONT.sans, fontSize: 32 * u, color: PAL.text, ...slideInStyle(t, T0) }}>{it.text}</div>
        );
        if (it.kind === "divider") return (
          <div key={i} style={{ textAlign: "center", margin: `${22 * u}px 0`, color: PAL.mute, fontFamily: FONT.sans, fontSize: 26 * u, ...riseBlurStyle(t, T0, TIMING.reveal, 10 * u) }}>—— {it.text} ——</div>
        );
        if (it.kind === "typing") {
          const on = t >= T0 && (it.until === undefined || t < t0 + it.until);
          if (!on) return null;
          return (
            <div key={i} style={{ display: "flex", gap: 22 * u, margin: `${20 * u}px 0`, alignItems: "center", ...riseBlurStyle(t, T0, 0.4, 10 * u) }}>
              <Avatar who={it.who} color={it.color ?? acc} u={u} />
              <div style={{ fontFamily: FONT.sans, fontSize: 28 * u, color: PAL.mute, display: "flex", alignItems: "center" }}>正在输入<TypingDots t={t} u={u} /></div>
            </div>
          );
        }
        const bub: React.CSSProperties = it.hi ? { background: rgba(acc, 0.18), border: `1px solid ${rgba(acc, 0.6)}` } : { background: "rgba(255,255,255,0.08)" };
        return (
          <div key={i} style={{ display: "flex", gap: 22 * u, margin: `${20 * u}px 0`, alignItems: "flex-start", ...riseBlurStyle(t, T0, TIMING.reveal, 24 * u) }}>
            <Avatar who={it.who} color={it.color ?? (it.hi ? acc : "#7aa2f7")} u={u} />
            <div>
              <div style={{ fontFamily: FONT.sans, fontSize: 24 * u, color: PAL.mute, marginBottom: 8 * u }}>{it.who}</div>
              <div style={{ ...bub, padding: `${18 * u}px ${28 * u}px`, borderRadius: 16 * u, fontFamily: FONT.sans, fontSize: 38 * u, color: PAL.text }}>{it.text}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

/** 绿色胶囊结论（"专业的人办专业的事 → 充分授权 ✓"）；全片只在开场这里用一次绿色 */
export const GreenPill: React.FC<{ text: string; x: number; y: number; t: number; t0?: number }> = ({ text, x, y, t, t0 = 0 }) => {
  const { u } = useStage();
  return (
    <div style={{ position: "absolute", left: x, top: y, display: "inline-flex", alignItems: "center", gap: 18 * u, padding: `${16 * u}px ${30 * u}px`, borderRadius: 40 * u, background: rgba(PAL.green, 0.16), border: `1px solid ${rgba(PAL.green, 0.55)}`, fontFamily: FONT.sans, fontSize: 32 * u, color: PAL.text, whiteSpace: "nowrap", ...riseBlurStyle(t, t0, TIMING.reveal, 20 * u) }}>
      {text} <span style={{ color: PAL.green, fontWeight: 700 }}>✓</span>
    </div>
  );
};

/** 巨大的半透明琥珀 "?"（"答不上来"），衬线 300u */
export const BigQuestion: React.FC<{ x: number; y: number; t: number; t0?: number; px?: number }> = ({ x, y, t, t0 = 0, px }) => {
  const acc = useAccent();
  const { u } = useStage();
  return <div style={{ position: "absolute", left: x, top: y, fontFamily: FONT.serif, fontSize: px ?? 300 * u, fontWeight: 700, color: rgba(acc, 0.22), lineHeight: 1, opacity: eo(seg(t, t0, t0 + 0.8)) }}>?</div>;
};
