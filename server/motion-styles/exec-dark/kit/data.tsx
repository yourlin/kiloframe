// 数据与结构组件：玻璃卡、大数字计数、点阵、圆点行、四周卡片时间轴、漏斗、两扇门、带刻度的进度条、圆环（控制点）、清单、交接箭头。
// 没有柱状 / 折线 / 饼图：数量只用大数字、点阵、进度条和时间轴表达。所有文字都在 DOM 层。
import React from "react";
import { FONT, PAL, glassStyle, numStyle, rgba, useAccent, useStage } from "./theme";
import { TIMING, clamp, countTo, eo, hash, popStyle, riseBlurStyle, seg, slideInStyle } from "./motion";

export type CardProps = { x: number; y: number; w: number; h?: number; t: number; t0?: number; accentEdge?: boolean; glow?: boolean; pad?: number; children?: React.ReactNode; style?: React.CSSProperties };
/** 玻璃卡：深色 58% 面 + 1px 12% 白边 + 22u 圆角 + 背景模糊 + 大柔影；accentEdge 边线变琥珀；glow 再加琥珀外发光（W4 复盘卡） */
export const Card: React.FC<CardProps> = ({ x, y, w, h, t, t0 = 0, accentEdge, glow, pad, children, style }) => {
  const acc = useAccent();
  const { u } = useStage();
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h, padding: pad ?? 36 * u, overflow: "hidden",
      ...glassStyle(u, accentEdge ? rgba(acc, 0.6) : PAL.cardBorder), ...(glow ? { boxShadow: `0 0 ${60 * u}px ${rgba(acc, 0.18)}, 0 ${30 * u}px ${80 * u}px ${PAL.shadow}` } : {}),
      ...riseBlurStyle(t, t0, TIMING.reveal, 30 * u), ...style }}>
      {children}
    </div>
  );
};

/** 卡片标题行（灰色 30～34u；accent 为 true 时琥珀） */
export const CardTitle: React.FC<{ text: string; accent?: boolean; px?: number }> = ({ text, accent, px }) => {
  const acc = useAccent();
  const { u } = useStage();
  return <div style={{ fontFamily: FONT.sans, fontSize: px ?? 32 * u, color: accent ? acc : PAL.mute, marginBottom: 20 * u, whiteSpace: "nowrap" }}>{text}</div>;
};

export type StatProps = {
  value: number; from?: number; decimals?: number;
  /** 后缀："+"（"20+"）、单位 */
  suffix?: string; unit?: string; prefix?: string;
  label?: string;
  x: number; y: number; px?: number;
  t: number; t0?: number; d?: number;
  /** 数字颜色：默认琥珀（本画风的大数字就是强调色）；要白色传 PAL.text */
  color?: string; group?: boolean; align?: "left" | "center" | "right";
};
/** 大数字：从 from 缓出计数到 value（1.6 秒），后缀 / 单位跟在右边、略小，说明在下一行 */
export const Stat: React.FC<StatProps> = ({ value, from = 0, decimals = 0, suffix, unit, prefix, label, x, y, px, t, t0 = 0, d = 1.6, color, group = true, align = "left" }) => {
  const acc = useAccent();
  const { u } = useStage();
  const fs = px ?? 124 * u;
  const p = seg(t, t0, t0 + d);
  let s = countTo(p, from, value, decimals);
  if (group) { const [a, b] = s.split("."); s = a.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (b ? "." + b : ""); }
  const just = align === "right" ? "flex-end" : align === "center" ? "center" : "flex-start";
  return (
    <div style={{ position: "absolute", left: align === "right" ? undefined : x, right: align === "right" ? x : undefined, top: y, textAlign: align, whiteSpace: "nowrap", textShadow: `0 ${10 * u}px ${40 * u}px rgba(0,0,0,0.5)` }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: just, ...riseBlurStyle(t, t0, 0.6, 24 * u) }}>
        {prefix ? <span style={{ ...numStyle(fs * 0.45, 600), color: PAL.text2, marginRight: fs * 0.06 }}>{prefix}</span> : null}
        <span style={{ ...numStyle(fs, 800), color: color ?? acc }}>{s}{p >= 0.98 && suffix ? suffix : ""}</span>
        {unit ? <span style={{ fontFamily: FONT.sans, fontSize: fs * 0.47, fontWeight: 500, color: PAL.text, marginLeft: fs * 0.12 }}>{unit}</span> : null}
      </div>
      {label ? <div style={{ marginTop: fs * 0.1, fontFamily: FONT.sans, fontSize: Math.max(24 * u, fs * 0.26), color: PAL.text2, letterSpacing: 4 * u, ...riseBlurStyle(t, t0 - 0.3, TIMING.reveal, 14 * u) }}>{label}</div> : null}
    </div>
  );
};

export type DotMatrixProps = { n: number; x: number; y: number; w: number; h: number; t: number; t0?: number; d?: number; cols?: number; color?: string };
/** 点阵："上万个客户"这类大数量：n 个 1.8u 的小点按行铺满一块区域，随时间从左上铺到右下，亮度随机 */
export const DotMatrix: React.FC<DotMatrixProps> = ({ n, x, y, w, h, t, t0 = 0, d = 2.2, cols = 200, color = PAL.text }) => {
  const p = eo(seg(t, t0, t0 + d));
  const shown = Math.floor(n * p);
  const rows = Math.ceil(n / cols);
  const cw = w / cols, rh = h / rows;
  const dots: React.ReactNode[] = [];
  // 为了 DOM 数量可控，按行渲染：满行用一条渐变背景，最后一行按点数截断
  const fullRows = Math.floor(shown / cols);
  const rest = shown - fullRows * cols;
  const dotCss = (op: number): React.CSSProperties => ({ backgroundImage: `radial-gradient(${rgba(color, op)} ${Math.max(0.6, cw * 0.3)}px, transparent ${Math.max(0.9, cw * 0.32)}px)`, backgroundSize: `${cw}px ${rh}px` });
  for (let r = 0; r < fullRows; r++) dots.push(<div key={r} style={{ position: "absolute", left: 0, top: r * rh, width: w, height: rh, ...dotCss(0.35 + 0.4 * hash(r + 1)) }} />);
  if (rest > 0) dots.push(<div key="rest" style={{ position: "absolute", left: 0, top: fullRows * rh, width: rest * cw, height: rh, ...dotCss(0.6) }} />);
  return <div style={{ position: "absolute", left: x, top: y, width: w, height: h }}>{dots}</div>;
};

export type DotRowProps = { n: number; x: number; y: number; cols?: number; gap?: number; r?: number; t: number; t0?: number; step?: number; color?: string };
/** 圆点行："23 个 SA"这类几十以内的数量：琥珀实心圆点逐个弹出，每行 cols 个 */
export const DotRow: React.FC<DotRowProps> = ({ n, x, y, cols = 12, gap, r, t, t0 = 0, step = 0.06, color }) => {
  const acc = useAccent();
  const { u } = useStage();
  const R = r ?? 16 * u, G = gap ?? 50 * u;
  return (
    <div style={{ position: "absolute", left: x, top: y }}>
      {Array.from({ length: n }).map((_, i) => {
        const s = eo(seg(t, t0 + i * step, t0 + i * step + 0.35));
        if (s <= 0) return null;
        return <div key={i} style={{ position: "absolute", left: (i % cols) * G - R * s, top: Math.floor(i / cols) * (G * 1.24) - R * s, width: 2 * R * s, height: 2 * R * s, borderRadius: "50%", background: color ?? acc }} />;
      })}
    </div>
  );
};

export type WeekStep = { label: string; lines: string[]; hi?: boolean };
export type WeekCardsProps = { steps: WeekStep[]; x: number; y: number; w: number; t: number; t0?: number; gap?: number; h?: number };
/** 四周时间轴：一条琥珀横线先长出，下面 4 张玻璃卡依次升起（W1 琥珀 60u 大字 + 两行说明）；hi 的那张边线琥珀并发光 */
export const WeekCards: React.FC<WeekCardsProps> = ({ steps, x, y, w, t, t0 = 0, gap = 0.6, h }) => {
  const acc = useAccent();
  const { u } = useStage();
  const n = steps.length, g = 30 * u, cw = (w - g * (n - 1)) / n, H = h ?? 330 * u;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w }}>
      <div style={{ position: "absolute", left: 0, top: -40 * u, height: 3 * u, width: w * eo(seg(t, t0, t0 + TIMING.rule)), background: `linear-gradient(90deg, ${acc}, ${rgba(acc, 0.2)})` }} />
      {steps.map((s, i) => (
        <Card key={i} x={i * (cw + g)} y={0} w={cw} h={H} t={t} t0={t0 + 0.2 + i * gap} accentEdge={s.hi} glow={s.hi} pad={34 * u}>
          <div style={{ fontFamily: FONT.sans, fontSize: 60 * u, fontWeight: 800, color: acc }}>{s.label}</div>
          <div style={{ marginTop: 20 * u, fontFamily: FONT.sans, fontSize: 36 * u, lineHeight: 1.6, color: PAL.text }}>
            {s.lines.map((ln, k) => <div key={k} style={{ ...riseBlurStyle(t, t0 + 0.2 + i * gap + 0.3 + k * 0.2, TIMING.reveal, 14 * u), color: s.hi && k > 0 ? acc : PAL.text }}>{ln}</div>)}
          </div>
        </Card>
      ))}
    </div>
  );
};

export type RingsProps = { n: number; x: number; y: number; t: number; t0?: number; step?: number; labels?: string[]; gap?: number };
/** 圆环（控制点 / 周历）：一排琥珀空环，内核逐个点亮并越来越大、越来越亮；下面 W1…Wn 小字 */
export const Rings: React.FC<RingsProps> = ({ n, x, y, t, t0 = 0, step = 0.25, labels, gap }) => {
  const acc = useAccent();
  const { u } = useStage();
  const S = 96 * u, G = gap ?? 44 * u;
  return (
    <div style={{ position: "absolute", left: x, top: y, display: "flex", gap: G, ...riseBlurStyle(t, t0 - 0.5, 0.8, 20 * u) }}>
      {Array.from({ length: n }).map((_, i) => {
        const p = popStyle(t, t0 + i * step);
        const core = (18 + 3 * i) * u;
        return (
          <div key={i} style={{ textAlign: "center" }}>
            <div style={{ width: S, height: S, borderRadius: "50%", border: `${5 * u}px solid ${acc}`, background: "rgba(14,17,22,0.4)", display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box" }}>
              <div style={{ width: core, height: core, borderRadius: "50%", background: acc, boxShadow: `0 0 ${(8 + 4 * i) * u}px ${rgba(acc, 0.6)}`, ...p }} />
            </div>
            <div style={{ fontFamily: FONT.sans, fontSize: 24 * u, color: PAL.mute, marginTop: 12 * u }}>{labels?.[i] ?? `W${i + 1}`}</div>
          </div>
        );
      })}
    </div>
  );
};

export type RingProps = { x: number; y: number; s?: number; t: number; t0?: number; dashed?: boolean; label?: string; mark?: string; snap?: boolean };
/** 单个控制点圆环：dashed 是"缺失"（虚线空环、里面跳动的 ?，缓慢旋转）；snap 是"嵌入"（实心环从 1.9 倍缩到 1、带发光） */
export const Ring: React.FC<RingProps> = ({ x, y, s, t, t0 = 0, dashed, label, mark = "?", snap }) => {
  const acc = useAccent();
  const { u } = useStage();
  const S = s ?? 190 * u;
  const p = eo(seg(t, t0, t0 + 0.9));
  const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin((t - t0) * 2 * Math.PI / 1.4));
  const scale = snap ? 1.9 - 0.9 * p : 1;
  return (
    <div style={{ position: "absolute", left: x - S / 2, top: y - S / 2, width: S, textAlign: "center", opacity: p }}>
      <div style={{ width: S, height: S, borderRadius: "50%", border: `${6 * u}px ${dashed ? "dashed" : "solid"} ${acc}`, boxSizing: "border-box", display: "flex", alignItems: "center", justifyContent: "center",
        transform: `scale(${scale.toFixed(3)}) rotate(${dashed ? ((t - t0) * 360 / 14) % 360 : 0}deg)`, boxShadow: snap ? `0 0 ${40 * u}px ${rgba(acc, 0.35)}` : undefined }}>
        {dashed ? <span style={{ fontFamily: FONT.sans, fontSize: S * 0.44, fontWeight: 700, color: acc, opacity: pulse, transform: `rotate(${-(((t - t0) * 360 / 14) % 360)}deg)` }}>{mark}</span>
          : <div style={{ width: S * 0.34, height: S * 0.34, borderRadius: "50%", background: acc }} />}
      </div>
      {label ? <div style={{ fontFamily: FONT.sans, fontSize: 40 * u, fontWeight: 700, color: acc, marginTop: 24 * u, whiteSpace: "nowrap" }}>{label}</div> : null}
    </div>
  );
};

export type MeterProps = { x: number; y: number; w: number; t: number; t0?: number; value: number; mark?: number; markLabel?: string; valueLabel?: string; h?: number };
/** 带刻度的进度条："七成信息"：圆角槽、强调色刻度线在 mark 处（70%）、实际斜纹填充只到 value（36%），两行小字 */
export const Meter: React.FC<MeterProps> = ({ x, y, w, t, t0 = 0, value, mark, markLabel, valueLabel, h }) => {
  const acc = useAccent();
  const { u } = useStage();
  const H = h ?? 56 * u;
  const fill = clamp(value) * eo(seg(t, t0 + 0.6, t0 + 2.2));
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: H, background: "rgba(255,255,255,0.08)", borderRadius: H / 2 }}>
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${(fill * 100).toFixed(2)}%`, borderRadius: H / 2, background: `repeating-linear-gradient(45deg, #4a505c 0 ${14 * u}px, #363b45 ${14 * u}px ${28 * u}px)` }} />
      {mark !== undefined ? <>
        <div style={{ position: "absolute", left: `${mark * 100}%`, top: -20 * u, bottom: -20 * u, borderLeft: `${4 * u}px solid ${acc}`, ...riseBlurStyle(t, t0, 0.6, 0) }} />
        <div style={{ position: "absolute", left: `${mark * 100}%`, top: H + 16 * u, transform: "translateX(-50%)", fontFamily: FONT.sans, fontSize: 30 * u, fontWeight: 700, color: acc, whiteSpace: "nowrap", ...riseBlurStyle(t, t0, 0.6, 0) }}>{markLabel ?? `${Math.round(mark * 100)}%`}</div>
      </> : null}
      {valueLabel ? <div style={{ position: "absolute", left: `${value * 100}%`, top: H + 16 * u, transform: "translateX(-50%)", fontFamily: FONT.sans, fontSize: 30 * u, color: PAL.text2, whiteSpace: "nowrap", ...riseBlurStyle(t, t0 + 1.0, 0.6, 0) }}>{valueLabel}</div> : null}
    </div>
  );
};

export type DoorsProps = { x: number; y: number; t: number; t0?: number; labels?: [string, string]; mark?: string; gap?: number };
/** 两扇门："单向门 / 双向门"：两个圆顶门框，门牌文字 + 里面跳动的琥珀 ?；第二扇晚 0.25 秒弹出。放在照片里真实的门上最好 */
export const Doors: React.FC<DoorsProps> = ({ x, y, t, t0 = 0, labels = ["单向门", "双向门"], mark = "?", gap }) => {
  const acc = useAccent();
  const { u } = useStage();
  const W = 190 * u, H = 290 * u, G = gap ?? 40 * u;
  const pulse = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin((t - t0) * 2 * Math.PI / 1.4));
  return (
    <div style={{ position: "absolute", left: x, top: y, display: "flex", gap: G }}>
      {labels.map((lb, i) => (
        <div key={i} style={{ width: W, height: H, border: `${4 * u}px solid rgba(255,255,255,0.4)`, borderRadius: `${10 * u}px ${10 * u}px 0 0`, background: "rgba(16,19,25,0.55)", backdropFilter: "blur(8px)",
          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16 * u, boxSizing: "border-box", ...popStyle(t, t0 + i * 0.25) }}>
          <div style={{ fontFamily: FONT.sans, fontSize: 34 * u, color: PAL.text, fontWeight: 700 }}>{lb}</div>
          <div style={{ fontFamily: FONT.sans, fontSize: 70 * u, fontWeight: 700, color: acc, opacity: pulse }}>{mark}</div>
        </div>
      ))}
    </div>
  );
};

export type FunnelProps = { x: number; y: number; w?: number; h?: number; t: number; t0?: number; inLabel?: string; midLabel?: string; outTitle?: string; outSub?: string; passEvery?: number };
/** 漏斗："全部周报 → AI 先筛选 → leader 只看例外"：梯形漏斗，白色粒子从上落入，只有每 passEvery 个变成琥珀 / 红粒子沿折线流到右侧的结果 */
export const Funnel: React.FC<FunnelProps> = ({ x, y, w, h, t, t0 = 0, inLabel = "全部周报", midLabel = "AI 先筛选 · 先预警", outTitle = "Leader", outSub = "只看例外和关键决策", passEvery = 9 }) => {
  const acc = useAccent();
  const { u } = useStage();
  const Wd = w ?? 1100 * u, Hd = h ?? 420 * u;
  const k = Wd / 1100;
  const a = eo(seg(t, t0 - 0.3, t0 + 0.5));
  const dots: React.ReactNode[] = [];
  if (t >= t0) {
    for (let i = 0; i < 80; i++) {
      const life = 2.2, st = i * 0.08;
      if (t - t0 < st) continue;
      const age = ((t - t0 - st) % life + life) % life, uu = age / life;
      const pass = i % passEvery === 0;
      const sx = 320 + ((i * 137) % 400);
      let px = 0, py = 0, al = 1, col: string = PAL.text;
      if (uu < 0.55) { const v = uu / 0.55; px = sx + (520 - sx) * v * v; py = 46 + 154 * v; }
      else if (!pass) { al = 0; }
      else { const v = (uu - 0.55) / 0.45; if (v < 0.4) { px = 520; py = 200 + 140 * (v / 0.4); } else { px = 520 + 300 * ((v - 0.4) / 0.6); py = 340; } col = i % 18 === 0 ? PAL.red : acc; }
      if (!pass && uu > 0.45) al = Math.max(0, 1 - (uu - 0.45) / 0.1);
      if (al <= 0) continue;
      const r = (pass && uu > 0.55 ? 9 : 5) * k;
      dots.push(<div key={i} style={{ position: "absolute", left: px * k - r, top: py * k - r, width: 2 * r, height: 2 * r, borderRadius: "50%", background: col, opacity: al * (pass ? 1 : 0.7) }} />);
    }
  }
  return (
    <div style={{ position: "absolute", left: x, top: y, width: Wd, height: Hd, opacity: a }}>
      <svg width={Wd} height={Hd} style={{ position: "absolute", inset: 0 }} viewBox="0 0 1100 420" preserveAspectRatio="none">
        <polygon points="300,40 740,40 590,200 450,200" fill="rgba(16,19,25,0.55)" stroke="rgba(255,255,255,0.3)" strokeWidth={3} />
        <line x1={520} y1={200} x2={520} y2={340} stroke={rgba(acc, 0.4)} strokeWidth={3} />
        <line x1={520} y1={340} x2={820} y2={340} stroke={acc} strokeWidth={5} />
        <polygon points="820,326 850,340 820,354" fill={acc} />
      </svg>
      <div style={{ position: "absolute", left: 0, width: 280 * k, top: 60 * k, textAlign: "right", fontFamily: FONT.sans, fontSize: 34 * k, color: PAL.text }}>{inLabel}</div>
      <div style={{ position: "absolute", left: 0, width: 430 * k, top: 176 * k, textAlign: "right", fontFamily: FONT.sans, fontSize: 30 * k, color: acc }}>{midLabel}</div>
      {dots}
      <div style={{ position: "absolute", left: 870 * k, top: 296 * k, whiteSpace: "nowrap", ...riseBlurStyle(t, t0 + 1.2, TIMING.reveal, 14 * u) }}>
        <div style={{ fontFamily: FONT.sans, fontSize: 42 * k, fontWeight: 700, color: PAL.text }}>{outTitle}</div>
        <div style={{ fontFamily: FONT.sans, fontSize: 30 * k, color: acc }}>{outSub}</div>
      </div>
    </div>
  );
};

export type HandoffProps = { x: number; y: number; w: number; t: number; t0?: number; from: string; to: string; fromSub?: React.ReactNode; toSub?: React.ReactNode; label?: string; strike?: string; cardText?: string; slideAt?: number; strikeAt?: number };
/** 交接：左右两个圆形节点（Leader → 对口的人），中间箭头和一张琥珀"任务"卡滑过去；label 是箭头上的字（"授权"），strikeAt 时被红线划掉、下面弹出红色大字 strike（"甩出去"） */
export const Handoff: React.FC<HandoffProps> = ({ x, y, w, t, t0 = 0, from, to, fromSub, toSub, label = "授权", strike, cardText = "任务", slideAt = 1.8, strikeAt = 4.5 }) => {
  const acc = useAccent();
  const { u } = useStage();
  const N = 200 * u, mid = w - 2 * N - 120 * u;
  const node = (txt: string, sub: React.ReactNode, X: number, d: number) => (
    <div style={{ position: "absolute", left: X, top: 0, width: N, textAlign: "center" }}>
      <div style={{ width: N, height: N, borderRadius: "50%", background: "rgba(16,19,25,0.7)", border: `2px solid rgba(255,255,255,0.22)`, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: FONT.sans, fontSize: 44 * u, fontWeight: 700, color: PAL.text, backdropFilter: "blur(10px)", boxSizing: "border-box", ...popStyle(t, t0 + d) }}>{txt}</div>
      <div style={{ marginTop: 26 * u, fontFamily: FONT.sans, fontSize: 32 * u, color: PAL.mute, minHeight: 46 * u }}>{sub}</div>
    </div>
  );
  const sp = eo(seg(t, t0 + slideAt, t0 + slideAt + 1.3));
  const cardA = t < t0 + slideAt - 0.2 ? 0 : t > t0 + slideAt + 1.6 ? Math.max(0, 1 - (t - t0 - slideAt - 1.6) / 0.4) : 1;
  const stP = eo(seg(t, t0 + strikeAt, t0 + strikeAt + TIMING.marker));
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: N + 90 * u }}>
      {node(from, fromSub, 0, 1.1)}
      <div style={{ position: "absolute", left: N + 60 * u, top: N / 2 - 60 * u, width: mid, textAlign: "center" }}>
        <div style={{ position: "relative", display: "inline-block", fontFamily: FONT.sans, fontSize: 44 * u, color: PAL.mute, ...riseBlurStyle(t, t0 + 1.3, TIMING.reveal, 12 * u) }}>
          {label}
          <div style={{ position: "absolute", left: -8 * u, top: "52%", height: 4 * u, width: `calc(${(stP * 100).toFixed(1)}% + ${16 * u * stP}px)`, background: PAL.red }} />
        </div>
        <div style={{ position: "relative", height: 6 * u, margin: `${24 * u}px 0` }}>
          <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${(100 * eo(seg(t, t0 + 1.4, t0 + 2.3))).toFixed(1)}%`, background: `linear-gradient(90deg, ${PAL.mute}, ${PAL.red})` }} />
          <div style={{ position: "absolute", right: -14 * u, top: -15 * u, borderLeft: `${30 * u}px solid ${PAL.red}`, borderTop: `${18 * u}px solid transparent`, borderBottom: `${18 * u}px solid transparent`, opacity: eo(seg(t, t0 + 2.0, t0 + 2.6)) }} />
          <div style={{ position: "absolute", top: -34 * u, left: sp * (mid - 96 * u), width: 96 * u, height: 72 * u, borderRadius: 10 * u, background: acc, color: PAL.bg, fontSize: 24 * u, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 ${10 * u}px ${30 * u}px rgba(245,165,36,0.35)`, opacity: cardA }}>{cardText}</div>
        </div>
        {strike ? <div style={{ fontFamily: FONT.sans, fontSize: 66 * u, fontWeight: 700, color: PAL.red, ...popStyle(t, t0 + strikeAt + 0.3) }}>{strike}</div> : null}
      </div>
      {node(to, toSub, w - N, 1.25)}
    </div>
  );
};

export type ListProps = { items: string[]; x: number; y: number; w: number; t: number; t0?: number; px?: number; gap?: number; marks?: ("red" | "amber" | "green" | "none")[]; accent?: boolean };
/** 清单：逐条从左滑入；marks 给每条一个圆点颜色（red / amber / green，只用于周报批注），accent 让文字变琥珀 */
export const List: React.FC<ListProps> = ({ items, x, y, w, t, t0 = 0, px, gap = 0.45, marks, accent }) => {
  const acc = useAccent();
  const { u } = useStage();
  const fs = px ?? 36 * u;
  const colorOf = (m?: string) => m === "red" ? PAL.red : m === "green" ? PAL.green : m === "amber" ? acc : undefined;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w }}>
      {items.map((it, i) => {
        const c = colorOf(marks?.[i]);
        return (
          <div key={i} style={{ display: "flex", alignItems: "center", gap: fs * 0.4, margin: `${fs * 0.4}px 0`, fontFamily: FONT.sans, fontSize: fs, color: accent ? acc : PAL.text, ...slideInStyle(t, t0 + i * gap) }}>
            {c ? <span style={{ color: c, fontSize: fs * 0.7 }}>{marks?.[i] === "green" ? "✓" : "●"}</span> : null}
            <span>{it}</span>
          </div>
        );
      })}
    </div>
  );
};

/** 两行"谁 —— 负责什么"：左列 50u 粗体，中间细线长出，右列 58u 加粗；hi 的那行右列琥珀 */
export const RoleRows: React.FC<{ rows: { who: string; what: string; hi?: boolean }[]; x: number; y: number; t: number; t0?: number; gap?: number }> = ({ rows, x, y, t, t0 = 0, gap = 1.6 }) => {
  const acc = useAccent();
  const { u } = useStage();
  return (
    <div style={{ position: "absolute", left: x, top: y }}>
      {rows.map((r, i) => (
        <div key={i} style={{ display: "flex", alignItems: "center", gap: 40 * u, margin: `${22 * u}px 0` }}>
          <div style={{ width: 300 * u, textAlign: "right", fontFamily: FONT.sans, fontSize: 50 * u, fontWeight: 700, color: PAL.text, ...riseBlurStyle(t, t0 + i * gap, TIMING.reveal, 20 * u) }}>{r.who}</div>
          <div style={{ width: 120 * u * eo(seg(t, t0 + i * gap + 0.2, t0 + i * gap + 0.2 + TIMING.rule)), height: 5 * u, background: r.hi ? acc : "rgba(255,255,255,0.4)" }} />
          <div style={{ fontFamily: FONT.sans, fontSize: 58 * u, fontWeight: 800, color: r.hi ? acc : PAL.text, ...slideInStyle(t, t0 + i * gap + 0.4) }}>{r.what}</div>
        </div>
      ))}
    </div>
  );
};
