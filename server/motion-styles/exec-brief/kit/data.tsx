// 数据与结构组件：大数字、左右对比、流程图、时间轴、卡片与清单。所有数字都在 DOM 层、等宽数字；节点、连线按旁白节奏逐个出现。
import React from "react";
import { FONT, PAL, labelStyle, numStyle, rgba, useAccent, useStage } from "./theme";
import { TIMING, countTo, eo, rise, seg } from "./motion";
import { Rule } from "./Paper";

export type StatProps = {
  /** 终值、起值（默认 0）、小数位 */
  value: number; from?: number; decimals?: number;
  /** 单位或后缀（"个"、"%"、"倍"），前缀（"≥"、"+"） */
  unit?: string; prefix?: string;
  /** 说明（数字下面一行） */
  label?: string;
  x: number; y: number;
  /** 数字字号（默认 200u） */
  px?: number;
  t: number; t0?: number;
  /** 计数时长（默认 1.4 秒） */
  d?: number;
  /** 数字颜色：默认墨；结论性的那个数字可以传 useAccent() */
  color?: string;
  /** 千分位（默认开） */
  group?: boolean;
  align?: "left" | "right";
};
/** 大数字：从 from 计数到 value，单位字跟在右下，说明在下面一行；同屏只放一个 */
export const Stat: React.FC<StatProps> = ({ value, from = 0, decimals = 0, unit, prefix, label, x, y, px, t, t0 = 0, d = TIMING.count, color = PAL.ink, group = true, align = "left" }) => {
  const { u } = useStage();
  const fs = px ?? 200 * u;
  const p = seg(t, t0, t0 + d);
  const r = rise(t, t0, 0.6, 24 * u);
  let s = countTo(p, from, value, decimals);
  if (group) { const [a, b] = s.split("."); s = a.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (b ? "." + b : ""); }
  const r2 = rise(t, t0 + 0.5, TIMING.reveal, 14 * u);
  return (
    <div style={{ position: "absolute", left: align === "left" ? x : undefined, right: align === "right" ? x : undefined, top: y, textAlign: align, whiteSpace: "nowrap" }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: align === "right" ? "flex-end" : "flex-start", opacity: r.a, transform: `translateY(${r.dy}px)` }}>
        {prefix ? <span style={{ ...numStyle(fs * 0.45, 500), color: PAL.graphite, marginRight: fs * 0.06 }}>{prefix}</span> : null}
        <span style={{ ...numStyle(fs, 600), color }}>{s}</span>
        {unit ? <span style={{ fontFamily: FONT.sans, fontSize: fs * 0.28, fontWeight: 500, color: PAL.graphite, marginLeft: fs * 0.08 }}>{unit}</span> : null}
      </div>
      {label ? <div style={{ marginTop: fs * 0.12, fontFamily: FONT.sans, fontSize: Math.max(24 * u, fs * 0.15), color: PAL.graphite, opacity: r2.a, transform: `translateY(${r2.dy}px)` }}>{label}</div> : null}
    </div>
  );
};

export type CompareSide = { title: string; items: string[]; tone?: "plain" | "accent" };
export type CompareProps = {
  left: CompareSide; right: CompareSide;
  x: number; y: number; w: number;
  t: number; t0?: number;
  /** 标题字号（默认 56u）、条目字号（默认 32u） */
  titlePx?: number; itemPx?: number;
};
/** 左右对比：两栏，中间一条竖细线长出来，标题衬线，条目逐条升起。tone 为 accent 的一侧标题用强调色、条目前的点是强调色 */
export const Compare: React.FC<CompareProps> = ({ left, right, x, y, w, t, t0 = 0, titlePx, itemPx }) => {
  const acc = useAccent();
  const { u } = useStage();
  const tp = titlePx ?? 56 * u, ip = itemPx ?? 32 * u;
  const colW = (w - 80 * u) / 2;
  const side = (s: CompareSide, X: number, delay: number) => {
    const r = rise(t, t0 + delay, TIMING.reveal, 24 * u);
    const col = s.tone === "accent" ? acc : PAL.ink;
    return (
      <div style={{ position: "absolute", left: X, top: 0, width: colW }}>
        <div style={{ fontFamily: FONT.serif, fontSize: tp, fontWeight: 600, lineHeight: 1.2, color: col, opacity: r.a, transform: `translateY(${r.dy}px)` }}>{s.title}</div>
        <div style={{ marginTop: tp * 0.5 }}>
          {s.items.map((it, i) => {
            const ri = rise(t, t0 + delay + 0.35 + i * TIMING.stagger, TIMING.reveal, 16 * u);
            return (
              <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: ip * 0.6, marginBottom: ip * 0.55, opacity: ri.a, transform: `translateY(${ri.dy}px)` }}>
                <div style={{ flex: "none", width: ip * 0.32, height: ip * 0.32, marginTop: ip * 0.5, background: s.tone === "accent" ? acc : PAL.graphite, borderRadius: ip * 0.06 }} />
                <div style={{ fontFamily: FONT.sans, fontSize: ip, lineHeight: 1.45, color: PAL.ink2 }}>{it}</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w }}>
      {side(left, 0, 0)}
      <Rule x={w / 2} y={-10 * u} len={Math.max(tp * 1.2 + ip * 2.2 * Math.max(left.items.length, right.items.length) + tp, 300 * u)} dir="v" p={seg(t, t0 + 0.1, t0 + 0.1 + TIMING.rule)} color={PAL.rule} w={1.5 * u} />
      {side(right, w / 2 + 40 * u, 0.25)}
    </div>
  );
};

export type FlowNode = { title: string; sub?: string; accent?: boolean };
export type FlowProps = {
  nodes: FlowNode[];
  x: number; y: number; w: number;
  t: number; t0?: number;
  /** 每个节点出现的间隔（默认 0.55 秒） */
  gap?: number;
  /** 节点卡高度（默认 150u） */
  h?: number;
};
/** 流程图：几个卡片一字排开，中间细线连接、线头一个小点；节点按顺序升起，连线紧跟着长出来。accent 节点带强调色边线 */
export const Flow: React.FC<FlowProps> = ({ nodes, x, y, w, t, t0 = 0, gap = 0.55, h }) => {
  const acc = useAccent();
  const { u } = useStage();
  const n = nodes.length;
  const linkW = 48 * u;
  const cardW = (w - linkW * (n - 1)) / n;
  const H = h ?? 150 * u;
  // 字号跟着卡宽走：窄卡（12 栏放 5 个）标题 28u，宽卡（12 栏放 3 个）36u；说明文字相应缩放
  const tpx = Math.max(24 * u, Math.min(36 * u, cardW / 7.2));
  const spx = Math.max(18 * u, Math.min(24 * u, tpx * 0.62));
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: H }}>
      {nodes.map((nd, i) => {
        const r = rise(t, t0 + i * gap, TIMING.reveal, 26 * u);
        const X = i * (cardW + linkW);
        const lp = seg(t, t0 + i * gap + 0.3, t0 + i * gap + 0.3 + 0.5);
        return (
          <React.Fragment key={i}>
            <div style={{ position: "absolute", left: X, top: 0, width: cardW, height: H, boxSizing: "border-box", background: PAL.card, border: `1.5px solid ${nd.accent ? acc : PAL.rule}`,
              borderRadius: 10 * u, boxShadow: `0 ${10 * u}px ${30 * u}px ${PAL.shadow}`, opacity: r.a, transform: `translateY(${r.dy}px)`, padding: `${20 * u}px ${22 * u}px` }}>
              <div style={{ ...labelStyle(16 * u, 700, 0.16), color: nd.accent ? acc : PAL.mute }}>{String(i + 1).padStart(2, "0")}</div>
              <div style={{ marginTop: 10 * u, fontFamily: FONT.serif, fontSize: tpx, lineHeight: 1.2, fontWeight: 600, color: PAL.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nd.title}</div>
              {nd.sub ? <div style={{ marginTop: 8 * u, fontFamily: FONT.sans, fontSize: spx, lineHeight: 1.4, color: PAL.graphite }}>{nd.sub}</div> : null}
            </div>
            {i < n - 1 ? (
              <>
                <Rule x={X + cardW} y={H / 2} len={linkW} p={lp} color={PAL.graphite} w={1.5 * u} />
                <div style={{ position: "absolute", left: X + cardW + linkW - 5 * u, top: H / 2 - 5 * u, width: 10 * u, height: 10 * u, borderRadius: "50%", background: PAL.graphite, opacity: seg(lp, 0.6, 1) }} />
              </>
            ) : null}
          </React.Fragment>
        );
      })}
    </div>
  );
};

export type TimelineStep = { label: string; text?: string };
export type TimelineProps = {
  steps: TimelineStep[];
  x: number; y: number; w: number;
  t: number; t0?: number;
  /** 每一步点亮的间隔（默认 0.7 秒） */
  gap?: number;
  /** 亮到第几步（0 起；默认按时间全部点亮） */
  upto?: number;
};
/** 时间轴：一条横线，等距的刻度；强调色的亮段随时间推进，到一个刻度就点亮它、标签和说明升起 */
export const Timeline: React.FC<TimelineProps> = ({ steps, x, y, w, t, t0 = 0, gap = 0.7, upto }) => {
  const acc = useAccent();
  const { u } = useStage();
  const n = steps.length;
  const stepW = w / (n - 1 || 1);
  const base = seg(t, t0, t0 + TIMING.rule);
  const lastIdx = upto ?? n - 1;
  const fillP = Math.min(lastIdx, Math.max(0, (t - (t0 + 0.4)) / gap)) / (n - 1 || 1);
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w }}>
      <Rule x={0} y={0} len={w} p={base} color={PAL.rule} w={2 * u} />
      <div style={{ position: "absolute", left: 0, top: -2 * u, width: Math.max(0, w * fillP), height: 4 * u, background: acc, borderRadius: 2 * u }} />
      {steps.map((s, i) => {
        const on = t >= t0 + 0.4 + i * gap && i <= lastIdx;
        const r = rise(t, t0 + 0.4 + i * gap, TIMING.reveal, 16 * u);
        const X = i * stepW;
        const align = i === n - 1 ? "right" : i === 0 ? "left" : "center";
        const lx = align === "left" ? X : align === "right" ? X - 320 * u : X - 160 * u;
        return (
          <React.Fragment key={i}>
            <div style={{ position: "absolute", left: X - 9 * u, top: -9 * u, width: 18 * u, height: 18 * u, borderRadius: "50%", background: on ? acc : PAL.paper, border: `2px solid ${on ? acc : PAL.rule}`, boxSizing: "border-box" }} />
            <div style={{ position: "absolute", left: lx, width: 320 * u, top: 28 * u, textAlign: align, opacity: r.a, transform: `translateY(${r.dy}px)` }}>
              <div style={{ ...labelStyle(18 * u, 700, 0.14), color: on ? acc : PAL.mute }}>{s.label}</div>
              {s.text ? <div style={{ marginTop: 8 * u, fontFamily: FONT.sans, fontSize: 24 * u, lineHeight: 1.4, color: PAL.ink2 }}>{s.text}</div> : null}
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
};

export type CardProps = { x: number; y: number; w: number; h?: number; t: number; t0?: number; accentEdge?: boolean; children?: React.ReactNode; pad?: number };
/** 卡片：比纸面亮一点的面、1px 细边、柔影；accentEdge 在左边加一条强调色竖线 */
export const Card: React.FC<CardProps> = ({ x, y, w, h, t, t0 = 0, accentEdge, children, pad }) => {
  const acc = useAccent();
  const { u } = useStage();
  const r = rise(t, t0, TIMING.reveal, 26 * u);
  const P = pad ?? 36 * u;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w, height: h, boxSizing: "border-box", background: PAL.card, border: `1px solid ${PAL.rule}`, borderRadius: 12 * u,
      boxShadow: `0 ${14 * u}px ${40 * u}px ${PAL.shadow}`, opacity: r.a, transform: `translateY(${r.dy}px)`, padding: P, overflow: "hidden" }}>
      {accentEdge ? <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 6 * u, background: acc }} /> : null}
      {children}
    </div>
  );
};

export type ListProps = { items: string[]; x: number; y: number; w: number; t: number; t0?: number; px?: number; gap?: number; numbered?: boolean };
/** 清单：逐条升起，每条前一个强调色方点（或编号）；放在纸面上或 Card 里（Card 里用相对坐标 0,0） */
export const List: React.FC<ListProps> = ({ items, x, y, w, t, t0 = 0, px, gap = 0.22, numbered }) => {
  const acc = useAccent();
  const { u } = useStage();
  const fs = px ?? 32 * u;
  return (
    <div style={{ position: "absolute", left: x, top: y, width: w }}>
      {items.map((it, i) => {
        const r = rise(t, t0 + i * gap, TIMING.reveal, 18 * u);
        return (
          <div key={i} style={{ display: "flex", alignItems: "flex-start", gap: fs * 0.6, marginBottom: fs * 0.6, opacity: r.a, transform: `translateY(${r.dy}px)` }}>
            {numbered
              ? <div style={{ flex: "none", ...labelStyle(fs * 0.6, 700, 0.1), color: acc, marginTop: fs * 0.3, minWidth: fs * 1.1 }}>{String(i + 1).padStart(2, "0")}</div>
              : <div style={{ flex: "none", width: fs * 0.3, height: fs * 0.3, marginTop: fs * 0.52, background: acc, borderRadius: fs * 0.06 }} />}
            <div style={{ fontFamily: FONT.sans, fontSize: fs, lineHeight: 1.5, color: PAL.ink2 }}>{it}</div>
          </div>
        );
      })}
    </div>
  );
};

/** 两个小面板并排时用的分隔点行（装饰），很克制 */
export const Dots: React.FC<{ x: number; y: number; n?: number; a?: number }> = ({ x, y, n = 3, a = 1 }) => {
  const { u } = useStage();
  return <div style={{ position: "absolute", left: x, top: y, display: "flex", gap: 10 * u, opacity: a }}>{Array.from({ length: n }).map((_, i) => <div key={i} style={{ width: 6 * u, height: 6 * u, borderRadius: "50%", background: rgba(PAL.ink, 0.35) }} />)}</div>;
};
