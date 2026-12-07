// 图纸部件：图框（双线 + 分区编号）、页眉（片名）、FIG 图号框（划掉旧号、写上新号）、标题栏、印章。
// 这些都是"纸上的东西"：从镜头第 0 帧就在（或者按 start 写出），位置固定在版面分区里。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { InkPath, SvgLayer, WriteOn } from "./Ink";
import { EASE, progress, TIMING } from "./motion";
import { BP, FONT, INK_GLOW, LAYOUT, SAFE } from "./theme";

/* ---------------- 图框 ---------------- */

export type SheetFrameProps = {
  /** 画出进度 0~1（默认 1 = 已经在纸上；片子第一镜可以从 0 画到 1） */
  draw?: number;
  /** 横向分区数（默认 8，编号从左到右 8…1） */
  cols?: number;
  /** 纵向分区数（默认 4，字母从上到下 D…A） */
  rows?: number;
};

/** 图框：外细内粗两道框，框间是分区编号。装饰带在安全区外侧 */
export const SheetFrame: React.FC<SheetFrameProps> = ({ draw = 1, cols = 8, rows = 4 }) => {
  const o = LAYOUT.frameInset - 10;
  const i = LAYOUT.frameInset + 8;
  const W = 1920;
  const H = 1080;
  const rect = (k: number) => [
    { x: k, y: k },
    { x: W - k, y: k },
    { x: W - k, y: H - k },
    { x: k, y: H - k },
  ];
  const ticks: React.ReactNode[] = [];
  const labelOp = Math.min(1, Math.max(0, (draw - 0.6) / 0.4));
  for (let c = 0; c < cols; c++) {
    const x0 = i + ((W - 2 * i) * c) / cols;
    const xm = i + ((W - 2 * i) * (c + 0.5)) / cols;
    if (c > 0)
      ticks.push(
        <g key={`c${c}`} opacity={labelOp}>
          <line x1={x0} y1={o} x2={x0} y2={i} stroke={BP.line} strokeWidth={1} opacity={0.6} />
          <line x1={x0} y1={H - i} x2={x0} y2={H - o} stroke={BP.line} strokeWidth={1} opacity={0.6} />
        </g>,
      );
    ticks.push(
      <g key={`cl${c}`} opacity={labelOp * 0.7} fontFamily={FONT.tech} fontSize={12} fill={BP.line} textAnchor="middle">
        <text x={xm} y={(o + i) / 2 + 4}>{cols - c}</text>
        <text x={xm} y={H - (o + i) / 2 + 4}>{cols - c}</text>
      </g>,
    );
  }
  for (let r = 0; r < rows; r++) {
    const y0 = i + ((H - 2 * i) * r) / rows;
    const ym = i + ((H - 2 * i) * (r + 0.5)) / rows;
    if (r > 0)
      ticks.push(
        <g key={`r${r}`} opacity={labelOp}>
          <line x1={o} y1={y0} x2={i} y2={y0} stroke={BP.line} strokeWidth={1} opacity={0.6} />
          <line x1={W - i} y1={y0} x2={W - o} y2={y0} stroke={BP.line} strokeWidth={1} opacity={0.6} />
        </g>,
      );
    const L = String.fromCharCode(65 + rows - 1 - r);
    ticks.push(
      <g key={`rl${r}`} opacity={labelOp * 0.7} fontFamily={FONT.tech} fontSize={12} fill={BP.line} textAnchor="middle">
        <text x={(o + i) / 2} y={ym + 4}>{L}</text>
        <text x={W - (o + i) / 2} y={ym + 4}>{L}</text>
      </g>,
    );
  }
  return (
    <SvgLayer>
      <InkPath pts={rect(o)} closed u={draw} width={1.1} opacity={0.7} nib={draw < 1} />
      <InkPath pts={rect(i)} closed u={draw} width={2.4} opacity={0.85} nib={draw < 1} />
      {ticks}
    </SvgLayer>
  );
};

/* ---------------- 页眉 ---------------- */

export type SheetHeaderProps = {
  /** 片名（图纸标题） */
  title: string;
  /** 副标题一行（型号、说明） */
  subtitle?: string;
  /** 开始写的帧；不给 = 已经写好（不是第一次出现的镜头都不给） */
  start?: number;
};

/** 页眉：左上角的图纸标题 + 副标题 + 双下划线 */
export const SheetHeader: React.FC<SheetHeaderProps> = ({ title, subtitle, start }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s0 = start ?? -10000;
  const titleDur = Math.round(Math.max(0.6, title.length * 0.09) * fps);
  const u1 = progress(frame, s0 + titleDur * 0.4, 0.5 * fps, EASE.out);
  const u2 = progress(frame, s0 + titleDur * 0.6, 0.5 * fps, EASE.out);
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", left: SAFE.left, top: LAYOUT.header.top + 4 }}>
        <div style={{ fontSize: 50, fontWeight: 500, letterSpacing: 10, lineHeight: "62px" }}>
          <WriteOn text={title} start={s0} dur={titleDur} />
        </div>
        <svg width={620} height={12} style={{ display: "block", marginTop: 4, overflow: "visible" }}>
          <InkPath pts={[{ x: 0, y: 3 }, { x: 600, y: 3 }]} u={u1} width={2} />
          <InkPath pts={[{ x: 0, y: 9 }, { x: 420, y: 9 }]} u={u2} width={1} opacity={0.7} />
        </svg>
        {subtitle ? (
          <div style={{ fontSize: 21, letterSpacing: 4, marginTop: 10, opacity: 0.8 }}>
            <WriteOn text={subtitle} start={s0 + titleDur * 0.7} dur={Math.round(0.7 * fps)} style={{ fontFamily: FONT.hand }} />
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

/* ---------------- FIG 图号框 ---------------- */

export type FigTagProps = {
  /** 图号，比如 "FIG. 2" */
  fig: string;
  /** 图名，比如 "分解图" */
  name: string;
  /** 上一镜的图号和图名：给了就先划掉旧的，再写新的（镜头之间用图号换图当转场） */
  prev?: { fig: string; name: string };
  /** 开始的帧（默认 0） */
  start?: number;
};

/** 右上角的 FIG 图号框 */
export const FigTag: React.FC<FigTagProps> = ({ fig, name, prev, start = 0 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const W = 440;
  const H = 104;
  const strike = progress(frame, start + 0.1 * fps, TIMING.leader * fps, EASE.out);
  const oldOut = 1 - progress(frame, start + 0.55 * fps, 0.25 * fps, EASE.in);
  const newStart = prev ? start + Math.round(0.7 * fps) : start - 10000;
  const row = (f: string, n: string) => (
    <div style={{ display: "flex", alignItems: "baseline", gap: 18, whiteSpace: "nowrap" }}>
      <span style={{ fontFamily: FONT.tech, fontSize: 40, letterSpacing: 4 }}>{f}</span>
      <span style={{ fontFamily: FONT.hand, fontSize: 28, letterSpacing: 6 }}>{n}</span>
    </div>
  );
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: SAFE.right - W,
          top: LAYOUT.header.top + 4,
          width: W,
          height: H,
          boxSizing: "border-box",
          border: `2px solid ${BP.line}`,
          outline: `1px solid ${BP.lineSoft}`,
          outlineOffset: 5,
          background: "rgba(12,28,62,0.28)",
          color: BP.line,
          textShadow: INK_GLOW,
          padding: "0 26px",
          display: "flex",
          alignItems: "center",
        }}
      >
        <div style={{ position: "absolute", left: 12, top: 6, fontFamily: FONT.tech, fontSize: 12, letterSpacing: 3, opacity: 0.7 }}>
          图号
        </div>
        <div style={{ position: "relative", height: 50, width: "100%" }}>
          {prev && oldOut > 0 ? (
            <div style={{ position: "absolute", left: 0, top: 0, opacity: oldOut }}>
              <div style={{ position: "relative", display: "inline-block" }}>
                {row(prev.fig, prev.name)}
                <svg style={{ position: "absolute", left: -6, top: 0, overflow: "visible" }} width={10} height={50}>
                  <InkPath pts={[{ x: 0, y: 30 }, { x: 380, y: 22 }]} u={strike} width={3} />
                </svg>
              </div>
            </div>
          ) : null}
          <div style={{ position: "absolute", left: 0, top: 0 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 18, whiteSpace: "nowrap" }}>
              <WriteOn text={fig} start={newStart} dur={Math.round(0.35 * fps)} style={{ fontFamily: FONT.tech, fontSize: 40, letterSpacing: 4 }} />
              <WriteOn text={name} start={newStart + Math.round(0.3 * fps)} dur={Math.round(0.4 * fps)} style={{ fontSize: 28, letterSpacing: 6 }} />
            </div>
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

/* ---------------- 标题栏 ---------------- */

export type TitleBlockField = { label: string; value: string };

export type TitleBlockProps = {
  /** 图名（大字） */
  title: string;
  /** 下面的小格，2~4 个，比如 [{label:'图号',value:'BP-001'},{label:'比例',value:'1:4'}] */
  fields?: TitleBlockField[];
  /** 状态栏的文字（印章盖在这一格） */
  status?: string;
  /** 印章（整片只用一次）：文字和落下的帧 */
  stamp?: { text: string; start: number };
  /** 开始写的帧；不给 = 已经写好 */
  start?: number;
};

/** 标题栏：放在右栏底部、字幕区上方（右下角那块地方属于字幕区，不放） */
export const TitleBlock: React.FC<TitleBlockProps> = ({ title, fields = [], status, stamp, start }) => {
  const { fps } = useVideoConfig();
  const s0 = start ?? -10000;
  const W = 470;
  const cell: React.CSSProperties = {
    borderTop: `1.2px solid ${BP.lineSoft}`,
    padding: "6px 12px 8px",
    position: "relative",
    boxSizing: "border-box",
  };
  const label: React.CSSProperties = { fontFamily: FONT.tech, fontSize: 12, letterSpacing: 3, opacity: 0.68 };
  const w = (i: number) => Math.round(fps * 0.12 * i);
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: SAFE.right - W,
          bottom: 1080 - LAYOUT.stage.bottom,
          width: W,
          boxSizing: "border-box",
          border: `2px solid ${BP.line}`,
          background: "rgba(12,28,62,0.3)",
          color: BP.line,
          textShadow: INK_GLOW,
        }}
      >
        <div style={{ ...cell, borderTop: "none" }}>
          <div style={label}>图名</div>
          <div style={{ fontSize: 30, letterSpacing: 6, marginTop: 2 }}>
            <WriteOn text={title} start={s0} dur={Math.round(0.6 * fps)} />
          </div>
        </div>
        {fields.length ? (
          <div style={{ display: "flex" }}>
            {fields.map((f, i) => (
              <div key={i} style={{ ...cell, flex: 1, borderLeft: i ? `1.2px solid ${BP.lineSoft}` : undefined }}>
                <div style={label}>{f.label}</div>
                <div style={{ fontFamily: FONT.tech, fontSize: 20, letterSpacing: 2, marginTop: 2 }}>
                  <WriteOn text={f.value} start={s0 + w(i + 3)} dur={Math.round(0.3 * fps)} style={{ fontFamily: FONT.tech }} />
                </div>
              </div>
            ))}
          </div>
        ) : null}
        {status !== undefined ? (
          <div style={{ ...cell, height: 66 }}>
            <div style={label}>状态</div>
            <div style={{ fontSize: 24, letterSpacing: 8, marginTop: 2 }}>
              <WriteOn text={status} start={s0 + w(fields.length + 4)} dur={Math.round(0.4 * fps)} />
            </div>
            {stamp ? <Stamp text={stamp.text} start={stamp.start} style={{ position: "absolute", right: 22, top: -14 }} /> : null}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

/* ---------------- 印章 ---------------- */

export type StampProps = { text: string; start: number; style?: React.CSSProperties; rotate?: number };

/** 橡皮章：整片唯一的非蓝色，表示结论（合格、通过、作废）。0.2 秒砸下来（6 帧，再短就一帧出现），带一点过冲 */
export const Stamp: React.FC<StampProps> = ({ text, start, style, rotate = -9 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = progress(frame, start, 0.2 * fps, EASE.in);
  if (frame < start) return null;
  const settle = progress(frame, start + 0.2 * fps, 0.2 * fps, EASE.out);
  const scale = 1.45 - 0.45 * p - 0.04 * Math.sin(settle * Math.PI);
  const id = `stamp-${text.length}-${start}`;
  return (
    <div style={{ ...style, rotate: `${rotate}deg`, scale: String(scale), opacity: 0.25 + 0.75 * p }}>
      <svg width={260} height={83} viewBox="0 0 220 70" style={{ overflow: "visible" }}>
        <defs>
          <filter id={id} x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} seed={7} result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.5 1.55" result="m" />
            <feComposite in="SourceGraphic" in2="m" operator="in" />
          </filter>
        </defs>
        <g filter={`url(#${id})`} opacity={0.95}>
          <rect x={3} y={3} width={214} height={64} fill="none" stroke={BP.stamp} strokeWidth={5} />
          <rect x={11} y={11} width={198} height={48} fill="none" stroke={BP.stamp} strokeWidth={2} />
          <text
            x={110}
            y={47}
            textAnchor="middle"
            fontFamily={FONT.hand}
            fontWeight={700}
            fontSize={36}
            letterSpacing={14}
            fill={BP.stamp}
          >
            {text}
          </text>
        </g>
      </svg>
    </div>
  );
};
