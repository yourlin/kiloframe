// 标注：跟随 3D 零件的引线标注、编号气球、尺寸线、拆解步骤注释。
// 零件位置每帧由 useBlueprint() 投影到屏幕坐标，零件动，引线就跟着动。
// 制图顺序：先引线（带笔头画出），再气球，最后写字。
import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import { InkPath, Nib, Pt, SvgLayer, WriteOn } from "./Ink";
import { EASE, progress, TIMING } from "./motion";
import { BP, FONT, INK_GLOW, LAYOUT, SAFE } from "./theme";
import type { Anchor, Blueprint } from "./useBlueprint";

/* ---------------- 单个引线标注 ---------------- */

export type CalloutProps = {
  /** 零件点（屏幕像素） */
  at: Pt;
  /** 标签在哪一栏 */
  side: "left" | "right";
  /** 标签的竖直位置（像素） */
  y: number;
  /** 零件名（中文） */
  text: string;
  /** 第二行小字（作用、参数） */
  sub?: string;
  /** 编号气球里的数字 */
  n?: number | string;
  /** 开始画的帧 */
  start: number;
  /** 开始退场的帧（不给 = 一直在） */
  end?: number;
  /** 标签栏的 x（默认 LAYOUT.callout.leftX / rightX） */
  colX?: number;
};

export const Callout: React.FC<CalloutProps> = ({ at, side, y, text, sub, n, start, end, colX }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < start) return null;
  const out = end === undefined ? 1 : 1 - progress(frame, end, TIMING.exit * fps, EASE.in);
  if (out <= 0) return null;
  const dir = side === "left" ? -1 : 1;
  const cx = colX ?? (side === "left" ? LAYOUT.callout.leftX : LAYOUT.callout.rightX);
  const knee = { x: cx - dir * 48, y };
  const lead = [at, knee, { x: cx, y }];
  const u = progress(frame, start, TIMING.leader * fps, EASE.out);
  const dot = progress(frame, start, 0.25 * fps, EASE.out);
  const tStart = start + Math.round(TIMING.leader * fps * 0.8);
  const ballR = 21;
  const ballU = progress(frame, tStart - 2, 0.25 * fps, EASE.out);
  const circ = Array.from({ length: 41 }, (_, k) => {
    const a = -Math.PI / 2 + (k / 40) * Math.PI * 2;
    return { x: cx + dir * (ballR + 6) + Math.cos(a) * ballR, y: y + Math.sin(a) * ballR };
  });
  const textX = n !== undefined ? cx + dir * (2 * ballR + 22) : cx + dir * 14;
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <SvgLayer>
        <circle cx={at.x} cy={at.y} r={5 * dot} fill={BP.line} />
        <circle cx={at.x} cy={at.y} r={11 * dot} fill="none" stroke={BP.line} strokeWidth={1.2} opacity={0.65} />
        <InkPath pts={lead} u={u} width={1.8} />
        {n !== undefined ? (
          <>
            <circle cx={cx + dir * (ballR + 6)} cy={y} r={ballR} fill={BP.boxBg} opacity={ballU} />
            <InkPath pts={circ} u={ballU} width={2} />
          </>
        ) : null}
      </SvgLayer>
      {n !== undefined ? (
        <div
          style={{
            position: "absolute",
            left: cx + dir * (ballR + 6) - ballR,
            top: y - ballR,
            width: ballR * 2,
            height: ballR * 2,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: FONT.tech,
            fontSize: 21,
            color: BP.line,
            opacity: ballU,
            textShadow: INK_GLOW,
          }}
        >
          {n}
        </div>
      ) : null}
      <div
        style={{
          position: "absolute",
          top: y,
          translate: "0 -50%",
          ...(side === "right" ? { left: textX } : { right: 1920 - textX }),
          textAlign: side === "right" ? "left" : "right",
          display: "flex",
          flexDirection: "column",
          alignItems: side === "right" ? "flex-start" : "flex-end",
        }}
      >
        <WriteOn text={text} start={tStart} dur={Math.round(TIMING.write * fps)} style={{ fontSize: 32, letterSpacing: 3, fontWeight: 500 }} />
        {sub ? (
          <WriteOn
            text={sub}
            start={tStart + Math.round(0.2 * fps)}
            dur={Math.round(TIMING.write * fps)}
            style={{ fontSize: 20, letterSpacing: 2, opacity: 0.78, marginTop: 4 }}
          />
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

/* ---------------- 跟随零件的一组标注 ---------------- */

export type PartCalloutItem = {
  /** 零件 id（素材卡 parts 里的 id），几个零件合起来标一个就给数组 */
  id: string | string[];
  /** 标签文字（默认用素材卡里的中文名） */
  text?: string;
  sub?: string;
  n?: number | string;
  /** 零件上取哪个点（默认包围盒中心） */
  anchor?: Anchor;
  /** 哪一栏（默认看零件在画面左半还是右半）。零件会横穿画面中线时一定要写死 */
  side?: "left" | "right";
  /** 标签竖直位置（默认跟零件同高，自动错开不重叠）。零件上下交错移动时写死更稳 */
  y?: number;
  /** 开始画的帧、开始退场的帧 */
  start: number;
  end?: number;
};

/** 跟随 3D 零件的引线标注：标签排在左右两栏，按高度错开，互不重叠；不会进字幕区 */
export const PartCallouts: React.FC<{ bp: Blueprint; items: PartCalloutItem[] }> = ({ bp, items }) => {
  const { top, bottom, gap } = LAYOUT.callout;
  const placed = items.map((it, k) => {
    const at = bp.point(it.id, it.anchor);
    const side = it.side ?? (at.x < bp.width / 2 ? "left" : "right");
    return { it, k, at, side, y: it.y ?? Math.min(bottom, Math.max(top, at.y)), fixed: it.y !== undefined };
  });
  for (const side of ["left", "right"] as const) {
    const col = placed.filter((p) => p.side === side).sort((a, b) => a.y - b.y);
    for (let i = 1; i < col.length; i++) if (!col[i].fixed) col[i].y = Math.max(col[i].y, col[i - 1].y + gap);
    const over = (col[col.length - 1]?.y ?? 0) - bottom;
    if (over > 0)
      for (let i = col.length - 1; i >= 0; i--)
        if (!col[i].fixed) col[i].y = Math.min(col[i].y - over, i < col.length - 1 ? col[i + 1].y - gap : Infinity);
  }
  return (
    <AbsoluteFill>
      {placed.map(({ it, k, at, side, y }) => (
        <Callout
          key={k}
          at={at}
          side={side}
          y={y}
          text={it.text ?? bp.name(([] as string[]).concat(it.id)[0])}
          sub={it.sub}
          n={it.n}
          start={it.start}
          end={it.end}
        />
      ))}
    </AbsoluteFill>
  );
};

/* ---------------- 编号气球 ---------------- */

export type PartBalloonItem = {
  id: string | string[];
  n: number | string;
  /** 气球相对零件点的偏移（像素），气球跟着零件飞 */
  offset: [number, number];
  anchor?: Anchor;
  start: number;
  end?: number;
};

/** 专利图式的编号气球：零件点 → 直引线 → 圆圈编号。用于零件多、只需编号的分解图 */
export const PartBalloons: React.FC<{ bp: Blueprint; items: PartBalloonItem[] }> = ({ bp, items }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const R = 22;
  return (
    <AbsoluteFill>
      {items.map((it, k) => {
        if (frame < it.start) return null;
        const out = it.end === undefined ? 1 : 1 - progress(frame, it.end, TIMING.exit * fps, EASE.in);
        if (out <= 0) return null;
        const a = bp.point(it.id, it.anchor);
        const c = {
          x: Math.min(SAFE.right - R, Math.max(SAFE.left + R, a.x + it.offset[0])),
          y: Math.min(LAYOUT.stage.bottom - R, Math.max(LAYOUT.stage.top, a.y + it.offset[1])),
        };
        const L = Math.hypot(c.x - a.x, c.y - a.y) || 1;
        const e = { x: c.x - ((c.x - a.x) / L) * R, y: c.y - ((c.y - a.y) / L) * R };
        const u = progress(frame, it.start, TIMING.leader * fps, EASE.out);
        const bu = progress(frame, it.start + TIMING.leader * fps * 0.7, 0.25 * fps, EASE.out);
        const ring = Array.from({ length: 41 }, (_, i) => {
          const t = Math.atan2(a.y - c.y, a.x - c.x) + (i / 40) * Math.PI * 2;
          return { x: c.x + Math.cos(t) * R, y: c.y + Math.sin(t) * R };
        });
        return (
          <AbsoluteFill key={k} style={{ opacity: out }}>
            <SvgLayer>
              <circle cx={a.x} cy={a.y} r={4} fill={BP.line} opacity={u > 0 ? 1 : 0} />
              <InkPath pts={[a, e]} u={u} width={1.4} />
              <circle cx={c.x} cy={c.y} r={R} fill={BP.boxBg} opacity={bu} />
              <InkPath pts={ring} u={bu} width={1.8} />
            </SvgLayer>
            <div
              style={{
                position: "absolute",
                left: c.x - R,
                top: c.y - R,
                width: 2 * R,
                height: 2 * R,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontFamily: FONT.tech,
                fontSize: 21,
                color: BP.line,
                opacity: bu,
                textShadow: INK_GLOW,
              }}
            >
              {it.n}
            </div>
          </AbsoluteFill>
        );
      })}
    </AbsoluteFill>
  );
};

/* ---------------- 尺寸线 ---------------- */

export type DimensionProps = {
  /** 两个端点（屏幕像素）；跟 3D 零件走就用 bp.project([x,y,z]) 或 bp.point(id, anchor) */
  a: Pt;
  b: Pt;
  /** 尺寸线离被测边的距离（像素，垂直于 a→b，正负决定在哪一侧） */
  offset?: number;
  /** 尺寸数字（字符串，单位写在 SKILL 约定里：毫米不写单位） */
  text: string;
  start: number;
  end?: number;
};

/** 尺寸线：两条尺寸界线 + 带箭头的尺寸线 + 数字。数字可以每帧变（活标注：量运动中的零件） */
export const Dimension: React.FC<DimensionProps> = ({ a, b, offset = 40, text, start, end }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < start) return null;
  const out = end === undefined ? 1 : 1 - progress(frame, end, TIMING.exit * fps, EASE.in);
  if (out <= 0) return null;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L;
  const uy = dy / L;
  const nx = -uy;
  const ny = ux;
  const A = { x: a.x + nx * offset, y: a.y + ny * offset };
  const B = { x: b.x + nx * offset, y: b.y + ny * offset };
  const ext = Math.sign(offset || 1) * 12;
  const u1 = progress(frame, start, TIMING.leader * fps, EASE.out);
  const u2 = progress(frame, start + 0.2 * fps, 0.45 * fps, EASE.inOut);
  const mid = { x: (A.x + B.x) / 2, y: (A.y + B.y) / 2 };
  const half = { x: (B.x - A.x) / 2, y: (B.y - A.y) / 2 };
  const P = { x: mid.x - half.x * u2, y: mid.y - half.y * u2 };
  const Q = { x: mid.x + half.x * u2, y: mid.y + half.y * u2 };
  const arrow = (p: Pt, sx: number) => {
    const s = 14;
    const w = 4.5;
    return `M${p.x},${p.y} L${p.x + sx * (ux * s) + nx * w},${p.y + sx * (uy * s) + ny * w} L${p.x + sx * (ux * s) - nx * w},${p.y + sx * (uy * s) - ny * w} Z`;
  };
  let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (ang > 90) ang -= 180;
  if (ang < -90) ang += 180;
  const tu = progress(frame, start + 0.5 * fps, TIMING.write * fps, EASE.out);
  const side = Math.sign(offset || 1);
  return (
    <AbsoluteFill style={{ opacity: out }}>
      <SvgLayer>
        <InkPath pts={[{ x: a.x + nx * side * 6, y: a.y + ny * side * 6 }, { x: A.x + nx * ext, y: A.y + ny * ext }]} u={u1} width={1} />
        <InkPath pts={[{ x: b.x + nx * side * 6, y: b.y + ny * side * 6 }, { x: B.x + nx * ext, y: B.y + ny * ext }]} u={u1} width={1} />
        {u2 > 0 ? (
          <>
            <line x1={P.x} y1={P.y} x2={Q.x} y2={Q.y} stroke={BP.line} strokeWidth={1.3} />
            {u2 >= 1 ? (
              <>
                <path d={arrow(A, 1)} fill={BP.line} />
                <path d={arrow(B, -1)} fill={BP.line} />
              </>
            ) : (
              <>
                <Nib x={P.x} y={P.y} r={3} />
                <Nib x={Q.x} y={Q.y} r={3} />
              </>
            )}
          </>
        ) : null}
      </SvgLayer>
      <div
        style={{
          position: "absolute",
          left: mid.x + nx * side * 22,
          top: mid.y + ny * side * 22,
          translate: "-50% -50%",
          rotate: `${ang.toFixed(2)}deg`,
          fontFamily: FONT.tech,
          fontSize: 24,
          letterSpacing: 2,
          color: BP.line,
          textShadow: INK_GLOW,
          opacity: tu,
          whiteSpace: "nowrap",
        }}
      >
        {text}
      </div>
    </AbsoluteFill>
  );
};

/* ---------------- 拆解步骤注释 ---------------- */

export type StepNoteProps = {
  /** 当前步骤（0 开始；-1 不显示） */
  step: number;
  /** 总步数 */
  total: number;
  /** 步骤名称（素材卡 explode.steps[i].label） */
  label: string;
  /** 这一步开始的帧（换步时重新写出） */
  since: number;
  /** 上一步的名称：换步时先把它划掉（TIMING.exit），再写新的；不给就只做淡出 */
  prev?: string;
};

/** 左上页眉下方的步骤注释："步骤 3 / 8 · 拆正时皮带罩和正时皮带"。框常驻，换步只换字：旧字先划掉再写新字，不要一帧消失 */
export const StepNote: React.FC<StepNoteProps> = ({ step, total, label, since, prev }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (step < 0) return null;
  const swap = step > 0 ? Math.round(TIMING.exit * fps) : 0; // 第一步直接写；换步先用 exit 的时长收掉旧字
  const out = swap ? progress(frame, since, swap, EASE.in) : 1;
  const numIn = swap ? progress(frame, since, 0.25 * fps, EASE.out) : 1;
  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          left: SAFE.left,
          top: LAYOUT.stage.top,
          display: "flex",
          alignItems: "stretch",
          border: `1.4px solid ${BP.lineSoft}`,
          background: BP.boxBg,
          color: BP.line,
          textShadow: INK_GLOW,
        }}
      >
        <div
          style={{
            padding: "8px 14px",
            borderRight: `1.2px solid ${BP.lineSoft}`,
            fontFamily: FONT.tech,
            fontSize: 22,
            letterSpacing: 2,
            whiteSpace: "nowrap",
            position: "relative",
          }}
        >
          <span style={{ opacity: numIn }}>步骤 {step + 1}/{total}</span>
          {swap && numIn < 1 ? (
            <span style={{ position: "absolute", left: 14, top: 8, opacity: 1 - numIn }}>步骤 {step}/{total}</span>
          ) : null}
        </div>
        <div style={{ padding: "8px 16px", fontSize: 24, letterSpacing: 3, minWidth: 300, position: "relative" }}>
          {swap && out < 1 ? (
            <span
              style={{
                position: "absolute", left: 16, top: 8, whiteSpace: "nowrap", fontFamily: FONT.hand, opacity: 1 - out * 0.6,
                clipPath: `inset(-30% ${(out * 100).toFixed(2)}% -30% -4%)`,
              }}
            >
              {prev ?? ""}
            </span>
          ) : null}
          <WriteOn key={step} text={label} start={since + swap} dur={Math.round(TIMING.write * fps)} />
        </div>
      </div>
    </AbsoluteFill>
  );
};
