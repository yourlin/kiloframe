// 网格转场：都贴着方格网切，持续"切点前 0.12 s → 切点后 0.26 s"。
// rows 整行左右错开滑入 / cols 整列上下落入 / slide 推入 / quarter 格角长出四分之一圆 / iris 从上一张的人形处开圆 / flip 整墙翻牌。
// 从来不用叠化、3D 运镜、手持晃动、景深。
import React from "react";
import { AbsoluteFill, Freeze, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import { clamp, E, BPM } from "./motion";
import { CREAM, useGrid } from "./theme";

export type TransType = "rows" | "cols" | "slide" | "quarter" | "iris" | "flip" | "cut";
/** 普通卡之间按这个顺序轮换（进章节卡用 rows，章节卡出来用 cols，快切串用 cols / slide，进片尾用 quarter） */
export const TRANS_CYCLE: TransType[] = ["quarter", "rows", "iris", "flip", "cols"];
export const T_BEFORE = 0.12;
export const T_AFTER = 0.26;

const Layer: React.FC<{ style?: React.CSSProperties; children: React.ReactNode }> = ({ style, children }) => <AbsoluteFill style={style}>{children}</AbsoluteFill>;

export type GridTransitionProps = {
  type: TransType;
  /** 进度 0→1 */
  p: number;
  a: React.ReactNode;
  b: React.ReactNode;
  /** iris 的圆心（上一张卡人形的中心，px），默认画面中心 */
  iris?: [number, number];
  /** iris 收缩环的颜色（下一张卡色系的 t[4]） */
  ring?: string;
};

/** 两层画面按网格转场合成（a = 上一张，b = 下一张） */
export const GridTransition: React.FC<GridTransitionProps> = ({ type, p, a, b, iris, ring = CREAM }) => {
  const { W, H, S, k } = useGrid();
  if (type === "cut") return <Layer>{p < 0.32 ? a : b}</Layer>;
  if (type === "rows") {
    const rows = Math.ceil(H / S);
    const out: React.ReactNode[] = [<Layer key="a">{a}</Layer>];
    for (let j = 0; j < rows; j++) {
      const pj = E.ioExp(clamp(p * 1.5 - j * 0.1));
      const dir = j % 2 ? 1 : -1;
      const clip = `inset(${j * S}px 0 ${Math.max(0, H - (j + 1) * S)}px 0)`;
      out.push(
        <Layer key={`a${j}`} style={{ clipPath: clip, transform: `translateX(${dir * W * 0.25 * pj}px)` }}>{a}</Layer>,
        <Layer key={`b${j}`} style={{ clipPath: clip, transform: `translateX(${-dir * W * (1 - pj)}px)` }}>{b}</Layer>,
      );
    }
    return <>{out}</>;
  }
  if (type === "cols") {
    const cw = (240 / 1080) * Math.min(W, H) * (W > H ? 1 : 0.75);
    const n = Math.ceil(W / cw);
    const out: React.ReactNode[] = [<Layer key="a">{a}</Layer>];
    for (let i = 0; i < n; i++) {
      const pj = E.ioExp(clamp(p * 1.5 - i * 0.07));
      if (pj <= 0) continue;
      const dir = i % 2 ? 1 : -1;
      out.push(<Layer key={i} style={{ clipPath: `inset(0 ${Math.max(0, W - (i + 1) * cw)}px 0 ${i * cw}px)`, transform: `translateY(${-dir * H * (1 - pj)}px)` }}>{b}</Layer>);
    }
    return <>{out}</>;
  }
  if (type === "slide") {
    const pj = E.ioExp(p);
    return (
      <>
        <Layer style={{ transform: `translateX(${-W * 0.3 * pj}px)` }}>{a}</Layer>
        <Layer style={{ transform: `translateX(${W * (1 - pj)}px)` }}>{b}</Layer>
        <div style={{ position: "absolute", left: W * (1 - pj) - 8 * k, top: 0, width: 8 * k, height: H, background: `rgba(0,0,0,${0.15 * (1 - Math.abs(pj - 0.5) * 2)})` }} />
      </>
    );
  }
  if (type === "quarter") {
    let d = "";
    const cols = Math.ceil(W / S), rows = Math.ceil(H / S);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const r = S * 1.42 * E.o3(clamp((p - (i + j) * 0.035) / 0.55));
        if (r <= 0) continue;
        const corner = (i + j) % 4;
        const cx = i * S + (corner === 1 || corner === 2 ? S : 0), cy = j * S + (corner >= 2 ? S : 0);
        d += `M${cx + r} ${cy} A${r} ${r} 0 1 0 ${cx - r} ${cy} A${r} ${r} 0 1 0 ${cx + r} ${cy} Z `;
      }
    return (
      <>
        <Layer>{a}</Layer>
        {d ? <Layer style={{ clipPath: `path('${d}')` }}>{b}</Layer> : null}
      </>
    );
  }
  if (type === "iris") {
    const [cx, cy] = iris ?? [W / 2, H / 2];
    const r = 1300 * k * (W > H ? 1 : 1.5) * E.ioExp(p);
    return (
      <>
        <Layer>{a}</Layer>
        <Layer style={{ clipPath: `circle(${r}px at ${cx}px ${cy}px)` }}>{b}</Layer>
        <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke={ring} strokeWidth={Math.max(0, 22 * k * (1 - p))} />
        </svg>
      </>
    );
  }
  // flip：整墙翻牌（前半程 A 的格子变窄，后半程 B 的格子变宽；侧面压暗）
  const cols = Math.ceil(W / S), rows = Math.ceil(H / S);
  let da = "", db = "";
  const shades: React.ReactNode[] = [];
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const d = ((i * 0.6 + j) / (cols * 0.6 + rows)) * 0.5;
      const pc = clamp((p - d) / 0.5);
      const sx = Math.abs(Math.cos(pc * Math.PI));
      const w = Math.max(1, S * sx), x = i * S + (S - w) / 2, y = j * S;
      const rect = `M${x} ${y} h${w} v${S} h${-w} Z `;
      if (pc < 0.5) da += rect;
      else db += rect;
      if (pc > 0 && pc < 1) shades.push(<rect key={`${i}-${j}`} x={x} y={y} width={w} height={S} fill={`rgba(0,0,0,${0.35 * (1 - sx)})`} />);
    }
  return (
    <>
      <Layer>{b}</Layer>
      <AbsoluteFill style={{ background: "rgba(0,0,0,0.45)" }} />
      {da ? <Layer style={{ clipPath: `path('${da}')` }}>{a}</Layer> : null}
      {db ? <Layer style={{ clipPath: `path('${db}')` }}>{b}</Layer> : null}
      <svg width={W} height={H} style={{ position: "absolute", inset: 0 }}>
        {shades}
      </svg>
    </>
  );
};

export type CardShot = {
  /** 这张卡几拍（普通卡 4，快切卡 2，章节卡 8） */
  beats: number;
  node: React.ReactNode;
  /** 从上一张进这一张的转场（第一张不用写） */
  trans?: TransType;
  /** iris 用：上一张卡人形的中心 */
  iris?: [number, number];
  ring?: string;
};

/**
 * 卡片串：每张卡按拍数接起来，切点都在拍上；切点前后自动做转场（两张卡各自的时间照常走，下一张在切点前定格在第 0 帧）。
 * hud(i) 返回第 i 张卡的 HUD（画在最上层，转场过半时换成下一张的）。
 */
export const CardSeries: React.FC<{ shots: CardShot[]; bpm?: number; hud?: (i: number) => React.ReactNode }> = ({ shots, bpm = BPM, hud }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const beatF = (60 / bpm) * fps;
  const starts: number[] = [];
  let acc = 0;
  for (const s of shots) {
    starts.push(Math.round(acc * beatF));
    acc += s.beats;
  }
  const ta = Math.round(T_BEFORE * fps), tb = Math.round(T_AFTER * fps);
  let i = 0;
  for (let j = 0; j < shots.length; j++) if (starts[j] <= f) i = j;
  const layer = (j: number) =>
    f < starts[j] ? (
      <Freeze frame={starts[j]}>
        <Sequence from={starts[j]}>{shots[j].node}</Sequence>
      </Freeze>
    ) : (
      <Sequence from={starts[j]}>{shots[j].node}</Sequence>
    );
  let body: React.ReactNode;
  let hudI = i;
  const nx = i + 1 < shots.length ? i + 1 : -1;
  let pair: [number, number] | null = null;
  if (nx > 0 && f >= starts[nx] - ta) pair = [i, nx];
  else if (i > 0 && f < starts[i] + tb) pair = [i - 1, i];
  if (pair && (shots[pair[1]].trans ?? "cut") !== "cut") {
    const [a, b] = pair;
    const p = clamp((f - (starts[b] - ta)) / (ta + tb));
    body = <GridTransition type={shots[b].trans ?? "cut"} p={p} a={layer(a)} b={layer(b)} iris={shots[b].iris} ring={shots[b].ring} />;
    hudI = p < 0.5 ? a : b;
  } else body = layer(i);
  return (
    <AbsoluteFill>
      {body}
      {hud ? hud(hudI) : null}
    </AbsoluteFill>
  );
};
