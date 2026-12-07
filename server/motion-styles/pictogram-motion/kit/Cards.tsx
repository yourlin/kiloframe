// 卡片：项目卡（A / M / B / C 四种版式）、章节卡、数字滚动卡、口令卡。
// 每张卡都是整屏，时间从卡的开头算（放进 <Sequence> 或 CardSeries）。默认 150 BPM：普通卡 4 拍 = 1.6 s，快切卡 2 拍，章节卡 8 拍。
import React from "react";
import { AbsoluteFill } from "remotion";
import { BPM, clamp, E, inv, lerp, useBeat } from "./motion";
import { CREAM, colorsFor, creamFg, discColor, Hue, INK, panelColor, rgba, useGrid } from "./theme";
import { beatStep, BreathingPattern, MultiPattern } from "./Pattern";
import { PictoStage } from "./Stage";
import { SunDisc } from "./Stage";
import { PoseDef } from "./Figure";
import { POSES } from "./poses";
import { fitPx, Hairline, heavy, MaskText, OutlineNumber, TextBlock, textWidth, TypeOn } from "./Type";

export type Layout = "A" | "M" | "B" | "C";

export type ItemCardProps = {
  hue: Hue;
  /** A：字左人右；M：A 的镜像；B：标题铺满、人形压在字上、底部信息条；C：左侧实色面板 + 右侧图案和人形 */
  layout?: Layout;
  pose: string | PoseDef;
  title: string;
  second?: string;
  third?: string;
  /** 元信息，如 "BALL GAMES   07 / 24" */
  meta?: string;
  /** 大编号（空心字），如 "07" */
  no?: string;
  tag?: string;
  /** 图案种子（每张卡不同） */
  seed?: number;
  /** 快切卡（2 拍）：所有入场时间 ×0.7，组装 0.28 s */
  fast?: boolean;
  bpm?: number;
};

/** 项目卡：一个人形做一个动作 + 超大标题 + 第二语言 + 编号 */
export const ItemCard: React.FC<ItemCardProps> = ({ hue, layout = "A", pose, title, second, third, meta, no, tag, seed = 1, fast, bpm = BPM }) => {
  const { t: lt, u } = useBeat(bpm);
  const { W, H, k, portrait } = useGrid();
  const def = typeof pose === "string" ? POSES[pose] ?? POSES.wave : pose;
  const asm = E.o3(inv(0, fast ? 0.28 : 0.42, lt));
  const disc = discColor(hue);
  const C = colorsFor(hue, disc);
  const dp = E.o5(inv(0, 0.5, lt));
  const tagBg = tag === "NEW" ? (hue.key === "red" ? CREAM : "#e83220") : hue.fg;
  const tagColor = tag === "NEW" ? (hue.key === "red" ? "#e83220" : CREAM) : hue.t[2];
  const bg = (
    <>
      <AbsoluteFill style={{ background: hue.t[2] }} />
      <BreathingPattern hue={hue} seed={seed} t={lt} spread={0.42} />
    </>
  );
  if (portrait && layout !== "B") {
    // 竖屏：舞台在上 40%，文字块在下面，左对齐
    const cx = W / 2, cy = H * 0.34;
    return (
      <AbsoluteFill>
        {bg}
        {no ? <OutlineNumber text={no} x={W - 60 * k} y={H * 0.58} px={300 * k} color={hue.fg} lt={lt} align="right" /> : null}
        <SunDisc x={cx} y={cy} r={360 * k * lerp(0.82, 1, dp)} color={disc} lt={lt} />
        <PictoStage pose={def} u={u} C={C} x={cx} y={cy + 20 * k} U={(def.wide ? 480 : 540) * k} asm={asm} mask={{ y1: H * 0.6, f: 110 * k }} />
        <TextBlock title={title} second={second} third={third} meta={meta} tag={tag} tagBg={tagBg} tagColor={tagColor} x={90 * k} y={H * 0.72} lt={lt} fg={hue.fg} maxW={(W - 180 * k) / k} fast={fast} />
      </AbsoluteFill>
    );
  }
  if (layout === "A" || layout === "M") {
    const mir = layout === "M";
    const wide = !!def.wide && !mir;
    const cx = (mir ? 640 : wide ? 1370 : 1290) * k + (W - 1920 * k) / 2, cy = H / 2;
    return (
      <AbsoluteFill>
        {bg}
        {no ? <OutlineNumber text={no} x={mir ? 80 * k : W - 70 * k} y={1000 * k} px={300 * k} color={hue.fg} lt={lt} align={mir ? "left" : "right"} /> : null}
        <SunDisc x={cx} y={cy} r={380 * k * lerp(0.82, 1, dp)} color={disc} lt={lt} />
        <PictoStage pose={def} u={u} C={C} x={cx} y={cy + 20 * k} U={560 * k} asm={asm} mask={mir ? { x1: 1060 * k, f: 110 * k } : { x0: (wide ? 960 : 880) * k, f: 110 * k }} />
        <TextBlock title={title} second={second} third={third} meta={meta} tag={tag} tagBg={tagBg} tagColor={tagColor} x={mir ? W - 120 * k : 130 * k} y={610 * k} lt={lt} fg={hue.fg} align={mir ? "right" : "left"} maxW={wide ? 700 : 820} fast={fast} />
      </AbsoluteFill>
    );
  }
  if (layout === "B") {
    const kk = fast ? 0.7 : 1;
    const ghost = creamFg(hue) ? hue.t[1] : hue.t[4];
    const px = fitPx(title, 330 * k, W - 160 * k, 900, -0.03);
    const cy = portrait ? H * 0.42 : 470 * k;
    const by = portrait ? H * 0.8 : 930 * k;
    const zpx = (portrait ? 72 : 80) * k;
    const zw = second ? textWidth(second, zpx, 900, 2 * k) : 0;
    return (
      <AbsoluteFill>
        {bg}
        <MaskText text={title} x={W / 2} y={portrait ? H * 0.5 : 700 * k} px={px} color={ghost} p={inv(0, 0.5, lt)} align="center" ls={-0.03 * px} />
        <SunDisc x={W / 2} y={cy} r={250 * k * lerp(0.8, 1, dp)} color={disc} lt={lt} />
        <PictoStage pose={def} u={u} C={C} x={W / 2} y={cy} U={520 * k} asm={asm} mask={{ y1: by - 80 * k, f: 70 * k }} />
        {second ? <MaskText text={second} x={130 * k} y={by} px={zpx} color={hue.fg} p={inv(0.06 * kk, 0.5 * kk, lt)} ls={2 * k} /> : null}
        <MaskText text={title} x={130 * k + zw + (second ? 40 : 0) * k} y={by} px={44 * k} weight={800} color={hue.fg} p={inv(0.1 * kk, 0.55 * kk, lt)} />
        {third ? <MaskText text={third} x={130 * k + zw + 42 * k} y={by - 54 * k} px={24 * k} weight={500} color={rgba(hue.fg, 0.7)} p={inv(0.14 * kk, 0.6 * kk, lt)} ls={4 * k} /> : null}
        {meta && !portrait ? (
          <TypeOn text={meta + (tag ? "   ·   " + tag : "")} x={W - 130 * k} y={by} px={22 * k} color={rgba(hue.fg, 0.75)} p={inv(0.05, 0.3 * kk, lt)} align="right" ls={3 * k} />
        ) : null}
      </AbsoluteFill>
    );
  }
  // C：左侧实色面板（宽 820，0～0.4 s o5 擦入）+ 90 px 细线网格
  const pw = 820 * k * E.o5(inv(0, 0.4, lt));
  const panel = panelColor(hue);
  const cx = W - 550 * k, cy = 530 * k;
  return (
    <AbsoluteFill>
      {bg}
      <SunDisc x={cx} y={cy} r={360 * k * lerp(0.82, 1, dp)} color={disc} lt={lt} />
      <PictoStage pose={def} u={u} C={C} x={cx} y={cy + 20 * k} U={540 * k} asm={asm} mask={{ x0: 930 * k, f: 110 * k }} />
      <div style={{ position: "absolute", left: 0, top: 0, width: pw, height: H, background: panel, overflow: "hidden" }}>
        {Array.from({ length: 9 }, (_, i) => (
          <div key={i} style={{ position: "absolute", left: (i + 1) * 90 * k, top: 0, width: 1, height: H, background: rgba(hue.fg, 0.1) }} />
        ))}
        {no ? <OutlineNumber text={no} x={110 * k} y={1000 * k} px={300 * k} color={hue.fg} lt={lt} /> : null}
        <TextBlock title={title} second={second} third={third} meta={meta} tag={tag} tagBg={tagBg} tagColor={tagColor} x={110 * k} y={560 * k} lt={lt} fg={hue.fg} maxW={640} titlePx={150} secondPx={84} fast={fast} />
      </div>
    </AbsoluteFill>
  );
};

export type ChapterCardProps = {
  hue: Hue;
  /** 章节号 "01"（空心大字） */
  no: string;
  title: string;
  second?: string;
  third?: string;
  /** 色带上方的元信息，默认 "CHAPTER 01 · <色名>" */
  label?: string;
  seed?: number;
  /** 多色章节：传一组色系，每行一个 */
  multi?: Hue[];
  bpm?: number;
};

/** 章节卡（8 拍）：全对比图案铺满，第二小节每拍整行跳 1/4 格；中间两行高的实色带从中心长出，空心章节号升起，标题上滑 */
export const ChapterCard: React.FC<ChapterCardProps> = ({ hue, no, title, second, third, label, seed = 100, multi, bpm = BPM }) => {
  const { t: lt, u } = useBeat(bpm);
  const { W, H, S, k, portrait } = useGrid();
  const step = beatStep(u, S);
  const bp = E.o5(inv(0.05, 0.5, lt));
  const band = multi ? INK : panelColor(hue);
  const fg = multi ? CREAM : hue.fg;
  const bh = portrait ? 4 * S : 2 * S;
  const by = portrait ? H / 2 - bh / 2 : 2 * S - 90 * k;
  const tx = portrait ? 90 * k : 560 * k;
  const tpx = fitPx(title, 170 * k, portrait ? W - 180 * k : 1250 * k, 900, -0.02);
  const zw = second ? textWidth(second, 66 * k, 900, 6 * k) : 0;
  const numY = portrait ? by + 330 * k : by + bh - 34 * k;
  const ty = portrait ? by + 560 * k : by + 222 * k;
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: hue.t[2] }} />
      {multi ? (
        <MultiPattern hues={multi} seed={seed} spread={0.95} rowOffset={(j) => (j % 2 ? 1 : -1) * lt * 30 * k + step(j)} />
      ) : (
        <BreathingPattern hue={hue} seed={seed} t={lt} spread={hue.key === "ink" ? 1 : 0.95} density={0.55} sp={30} step={step} />
      )}
      <div style={{ position: "absolute", left: W / 2 - (W / 2) * bp, top: by, width: W * bp, height: bh, background: band }} />
      <div style={{ position: "absolute", left: 0, top: by, width: W, height: bh, overflow: "hidden" }}>
        <div style={{ position: "absolute", left: 0, top: -by, width: W, height: H }}>
          <div
            style={{
              position: "absolute", left: (portrait ? 80 : 110) * k, top: numY - 0.88 * 330 * k + (1 - E.oExp(inv(0.1, 0.7, lt))) * 300 * k,
              fontWeight: 800, fontSize: 330 * k, lineHeight: 1, letterSpacing: -14 * k, color: "transparent", WebkitTextStroke: `${2.5 * k}px ${rgba(fg, 0.85)}`,
            }}
          >
            {no}
          </div>
          <TypeOn text={label ?? `CHAPTER ${no}   ·   ${hue.name.toUpperCase()}`} x={tx + 4 * k} y={portrait ? by + 410 * k : by + 70 * k} px={22 * k} color={rgba(fg, 0.7)} p={inv(0.15, 0.6, lt)} ls={4 * k} />
          <MaskText text={title} x={tx} y={ty} px={tpx} color={fg} p={inv(0.12, 0.7, lt)} ls={-0.02 * tpx} />
          {second ? <MaskText text={second} x={tx + 4 * k} y={ty + 90 * k} px={66 * k} color={fg} p={inv(0.25, 0.8, lt)} ls={6 * k} /> : null}
          {third ? <MaskText text={third} x={tx + zw + 40 * k} y={ty + 88 * k} px={28 * k} weight={500} color={rgba(fg, 0.7)} p={inv(0.35, 0.9, lt)} ls={6 * k} /> : null}
        </div>
      </div>
      <Hairline x={W / 2 - (W / 2) * bp} y={by - 10 * k} w={W * bp} color={rgba(fg, 0.5)} lw={2 * k} />
      <Hairline x={W / 2 - (W / 2) * bp} y={by + bh + 8 * k} w={W * bp} color={rgba(fg, 0.5)} lw={2 * k} />
    </AbsoluteFill>
  );
};

export type CountCardProps = {
  hue: Hue;
  /** 滚到的数 */
  n: number;
  /** 数字右边的大字（"SPORTS"、"门课程"…） */
  label: string;
  second?: string;
  third?: string;
  seed?: number;
  /** 滚动时长（秒），默认 0.5（o3） */
  roll?: number;
};

/** 数字滚动（一小节一个）：上下各留一行图案，中间实色块盖住；超大数字从下方猛地升起并滚到目标值 */
export const CountCard: React.FC<CountCardProps> = ({ hue, n, label, second, third, seed = 40, roll = 0.5 }) => {
  const { t: ql } = useBeat();
  const { W, H, S, k, portrait } = useGrid();
  const bp = E.o5(inv(0, 0.35, ql));
  const cnt = Math.round(n * E.o3(inv(0, roll, ql)));
  const top = S * 0.5 + (1 - bp) * S * 2;
  const numPx = (portrait ? 420 : 520) * k;
  const nx = portrait ? W / 2 : 1060 * k;
  const ny = portrait ? H * 0.5 : 740 * k;
  const lx = portrait ? W / 2 : 1130 * k;
  const ly = portrait ? H * 0.62 : 560 * k;
  const al = portrait ? "center" : "left";
  return (
    <AbsoluteFill>
      <AbsoluteFill style={{ background: hue.t[2] }} />
      <BreathingPattern hue={hue} seed={seed} t={ql} spread={0.9} density={0.5} amp={0} />
      <div style={{ position: "absolute", left: 0, top, width: W, height: (H - S) * bp, background: hue.t[2] }} />
      <div style={{ position: "absolute", left: 0, top, width: W, height: 3 * k, background: hue.t[1] }} />
      <div style={{ position: "absolute", left: 0, top: 180 * k, width: W, height: H - 360 * k, overflow: "hidden" }}>
        <div
          style={{
            position: "absolute", top: ny - 180 * k - 0.88 * numPx + (1 - E.oExp(inv(0, 0.35, ql))) * 500 * k,
            ...(portrait ? { left: 0, width: W, textAlign: "center" } : { right: W - nx }),
            fontWeight: 900, fontSize: numPx, lineHeight: 1, letterSpacing: -24 * k, color: hue.fg, fontVariantNumeric: "tabular-nums", ...heavy(numPx, hue.fg),
          }}
        >
          {cnt}
        </div>
      </div>
      <MaskText text={label} x={lx} y={ly} px={fitPx(label, 150 * k, portrait ? W - 120 * k : W - lx - 60 * k)} color={hue.fg} p={inv(0.05, 0.45, ql)} ls={-3 * k} align={al} />
      {second ? <MaskText text={second} x={lx + (portrait ? 0 : 6 * k)} y={ly + 100 * k} px={64 * k} color={hue.fg} p={inv(0.1, 0.5, ql)} ls={4 * k} align={al} /> : null}
      {third ? <MaskText text={third} x={lx + (portrait ? 0 : 8 * k)} y={ly + 162 * k} px={28 * k} weight={500} color={rgba(hue.fg, 0.7)} p={inv(0.15, 0.55, ql)} ls={6 * k} align={al} /> : null}
    </AbsoluteFill>
  );
};

/** 口令卡（"预备……开始"）：墨底、居中大字逐条上滑；底部一排小色块随拍点亮。lines 的 b 是第几拍出现，每条停 2 拍 */
export const CueCard: React.FC<{ lines: { b: number; text: string; second?: string; px?: number }[]; hues: Hue[]; bpm?: number }> = ({ lines, hues, bpm = BPM }) => {
  const { u, beat } = useBeat(bpm);
  const { W, H, k } = useGrid();
  const end = Math.max(...lines.map((l) => l.b)) + 1.5;
  return (
    <AbsoluteFill style={{ background: "#0f0c15" }}>
      {lines.map((l, i) => {
        if (u < l.b || u >= l.b + 2) return null;
        const lt = (u - l.b) * beat;
        const px = (l.px ?? 220) * k;
        return (
          <React.Fragment key={i}>
            <MaskText text={l.text} x={W / 2} y={H / 2 + 20 * k} px={fitPx(l.text, px, W - 200 * k)} color={CREAM} p={inv(0, 0.3, lt)} align="center" ls={-4 * k} />
            {l.second ? <MaskText text={l.second} x={W / 2} y={H / 2 + 140 * k} px={54 * k} weight={800} color={rgba(CREAM, 0.8)} p={inv(0.05, 0.35, lt)} align="center" ls={20 * k} /> : null}
          </React.Fragment>
        );
      })}
      {hues.map((h, i) => (
        <div
          key={i}
          style={{
            position: "absolute", left: W / 2 - (hues.length * 70 * k) / 2 + i * 70 * k + 10 * k, top: H / 2 + 260 * k, width: 50 * k, height: 12 * k,
            background: u >= i * 0.7 && u < end ? h.t[2] : rgba(CREAM, 0.08),
          }}
        />
      ))}
    </AbsoluteFill>
  );
};

