// D3 揭示整体和空着的下一格：整条序列一眼看完，镜头锁定，点和线从左往右扫成一条条纹带（编码变形），
// 批注收成带子上方的小记号；然后推向最右边空着的格子，红笔画出虚线格，写下还不知道答案的问题。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  Annotation, AnnotationSpec, AxisLine, Cam, clamp, DashedCell, DataDot, DatavizFrame, eio, FrozenLabels, GridLines,
  HandText, handLayout, heartPath, InkLine, mixCam, MorphMark, offstage, P, Pencil, pencilAt, PencilAct, PencilStroke, pointAt,
  rectPath, seg, SetType, SIZE, useView, valueColor, wavePath, XTick, beatGrid,
} from "../../kit/dataviz";
import { GRID_VALUES, RAMP_OPTS, tickLabel, V, X, Yv } from "./story";

const { T } = beatGrid(90);
const VMAX = 1.6;
const LAST = 2025;
const YEARS = Array.from({ length: LAST - 1926 + 1 }, (_, i) => 1926 + i);
const BAND = { top: -170, bot: 170 };
const BOX = { top: -260, bot: 260 };
const dot = (y: number): [number, number] => [X(y), Yv(V(y), VMAX)];

const MORPH = 0.8;
const mStart = (y: number) => MORPH + ((y - 1926) / 100) * T(0.85);
const mU = (t: number, y: number) => clamp((t - mStart(y)) / 0.3);

const NOTES: AnnotationSpec[] = [
  { dot: dot(1926), text: "1926 — 她出生了。", at: [X(1926) + 26, Yv(V(1926) + 0.47, VMAX)], t0: -9, t1: -8, color: P.blue, seed: 1926 },
  { dot: dot(1958), text: "1958 — 女儿出生。", at: [X(1958) + 16, Yv(V(1958) - 0.4, VMAX)], t0: -9, t1: -8, color: P.blue, seed: 1958, doodle: "heart", doodleT: [-8, -7.9] },
  { dot: dot(1998), text: "1998 — 新纪录", at: [X(1998) - 28, Yv(V(1998) + 0.13, VMAX)], t0: -9, t1: -8, color: P.red, seed: 1998, align: "right" },
];
const CENTURY: Cam = { x: 722, y: 22, zoom: 1.06 };
const CELL: Cam = { x: X(2026) + 60, y: 10, zoom: 2.3 };
const camAt = (t: number): Cam => mixCam(CENTURY, CELL, eio(seg(t, 2.9, 4.3)));
const cellR = { x0: X(2026) - 7.5, x1: X(2026) + 7.5, y0: BAND.top, y1: BAND.bot };
const CELL_T: [number, number] = [3.4, 4.1];
const ASK = { text: "明年夏天？", x: X(2027) + 26, y: 16, t0: 4.3, t1: 5.2, size: 34 };

const D3: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const v = useView();
  const t = frame / fps;
  const cam = camAt(t);
  const axisFade = 1 - seg(t, MORPH, MORPH + T(1.2));
  const bandIn = seg(t, 1.75, 2.15);

  const askL = handLayout(ASK.text, ASK.x, ASK.y, { size: ASK.size });
  const acts: PencilAct[] = [
    { t0: CELL_T[0], t1: CELL_T[1], tip: (tt) => pointAt(rectPath(cellR.x0, cellR.y0, cellR.x1, cellR.y1), seg(tt, CELL_T[0], CELL_T[1])), lift: (tt) => 0.03 + 0.12 * Math.abs(Math.sin(seg(tt, CELL_T[0], CELL_T[1]) * Math.PI * 4)) },
    { t0: ASK.t0, t1: ASK.t1, tip: (tt) => askL.tipAt(seg(tt, ASK.t0, ASK.t1)), lift: (tt) => 0.04 + 0.05 * Math.abs(Math.sin(tt * 31)) },
  ];
  const pen = t > 2.9 ? pencilAt(acts, t, (tt) => offstage(v, camAt(tt)), 6) : null;
  const marks: [number, string | null, string, number, ("wave" | "heart")?][] = [
    [1926, "出生", P.blue, 0], [1933, null, P.blue, 0.15, "wave"], [1958, null, P.blue, 0.3, "heart"], [1998, "1998", P.red, 0.5],
  ];
  const lab = seg(t, 2.0, 3.0), Ly = BAND.top - 16;

  return (
    <DatavizFrame
      cam={cam}
      overlay={
        <>
          <FrozenLabels cam={cam} axisX={-40} alpha={axisFade} note="0 = 1951–80 平均"
            ticks={GRID_VALUES.map((g) => ({ y: Yv(g, VMAX), label: tickLabel(g), strong: Math.abs(g) < 0.01 })).filter((g) => g.y >= BOX.top - 0.5)} />
          {pen ? <Pencil tipWorld={pen.p} cam={cam} s={0.72 * Math.pow(cam.zoom, 0.6)} lift={clamp(pen.lift, 0, 1.2)} flip={1} ang={0.8} /> : null}
        </>
      }
    >
      <SetType text="一百个夏天" x={0} y={-300} size={SIZE.title} weight={700} color={P.ink} font={'"Noto Sans CJK SC", sans-serif'} alpha={1 - seg(t, 2.9, 3.5)} />
      <SetType text="全球夏季（6–8 月）气温距平，°C · 每个夏天一个点" x={2} y={-268} size={SIZE.subtitle} alpha={1 - seg(t, 2.9, 3.5)} />
      {axisFade > 0 ? (
        <g opacity={axisFade}>
          <GridLines values={GRID_VALUES} y={(g) => Yv(g, VMAX)} x0={-40} x1={X(2026) + 30} top={BOX.top} />
          <AxisLine from={[-40, BOX.bot]} to={[-40, BOX.top]} />
          <AxisLine from={[-40, BOX.bot]} to={[X(2026) + 30, BOX.bot]} width={1.6} />
          {[1926, 1950, 1975, 2000, 2025].map((y) => <XTick key={y} x={X(y)} y={BOX.bot} label={String(y)} strong={y === 1926 || y === 2025} />)}
        </g>
      ) : null}
      {YEARS.slice(1).map((y) => {
        const al = 1 - clamp(mU(t, y - 1) * 3);
        return al > 0 ? <InkLine key={y} pts={[dot(y - 1), dot(y)]} alpha={al} /> : null;
      })}
      {YEARS.map((y) => {
        const [x, yy] = dot(y), col = valueColor(V(y), RAMP_OPTS), u = mU(t, y);
        return u > 0 ? <MorphMark key={y} u={u} dot={{ x, y: yy, r: SIZE.dotR }} box={{ x0: x - 7.5, x1: x + 7.5, y0: BAND.top, y1: BAND.bot }} fill={col} />
          : <DataDot key={y} x={x} y={yy} fill={col} />;
      })}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      {NOTES.map((a, i) => <Annotation key={i} {...a} t={t} alpha={1 - clamp((t - mStart(a.dot[0] / 15 + 1926)) / 0.25)} />)}
      {/* 变形后：带框、首尾年份、批注收成带子上方的小记号 */}
      {bandIn > 0 ? (
        <g opacity={bandIn}>
          <rect x={X(1926) - 7.5} y={BAND.top} width={X(LAST) - X(1926) + 15} height={BAND.bot - BAND.top} fill="none" stroke={P.ink} strokeWidth={1.1} />
          <SetType text="1926" x={X(1926)} y={BAND.bot + 30} size={18} align="center" color={P.ink} />
          <SetType text={String(LAST)} x={X(LAST)} y={BAND.bot + 30} size={18} align="center" color={P.ink} />
        </g>
      ) : null}
      {marks.map(([y, txt, col, d, dd]) => {
        const u = clamp((lab - d) / 0.3);
        if (u <= 0) return null;
        return (
          <g key={y}>
            <PencilStroke pts={[[X(y), Ly + 4], [X(y), Ly - 6]]} color={col} width={1.4} progress={u} passes={1} seed={y} />
            {txt ? <HandText text={txt} x={X(y)} y={Ly - 12} size={24} color={col} progress={u} align="center" /> : null}
            {dd === "wave" ? <PencilStroke pts={wavePath(X(y) - 17, Ly - 12, 0.5)} color={col} width={1.4} progress={u} passes={1} seed={5} /> : null}
            {dd === "heart" ? <PencilStroke pts={heartPath(X(y), Ly - 18, 0.6)} color={col} width={1.4} progress={u} passes={1} seed={6} /> : null}
          </g>
        );
      })}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <DashedCell {...cellR} progress={seg(t, CELL_T[0], CELL_T[1])} color={P.red} width={2.6} dash={8} gap={6} />
      <SetType text="2026" x={X(2026)} y={BAND.top - 14} size={20} align="center" color={P.red} progress={seg(t, 4.0, 4.4)} />
      <HandText text={ASK.text} x={ASK.x} y={ASK.y} size={ASK.size} color={P.red} progress={seg(t, ASK.t0, ASK.t1)} />
    </DatavizFrame>
  );
};
export default D3;
