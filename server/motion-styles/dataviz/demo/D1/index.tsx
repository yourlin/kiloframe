// D1 冷开场：一个点就是一件事。极近景对准第一个点，铅笔点下、写下批注；
// 然后拉远，点下的虚线落到底变成 x 轴，标题在图上方排出，网格长出，下一批点按四分音符落下。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  Annotation, annotationTip, AxisLine, beatGrid, Cam, clamp, DataDot, DatavizFrame, eio, eo, FrozenLabels, GridLines, InkLine,
  lerp, mixCam, offstage, P, Pencil, pencilAt, PencilAct, SetType, seg, SIZE, ss, tapAct, useView, valueColor, XTick, AnnotationSpec,
} from "../../kit/dataviz";
import { BOX, GRID_VALUES, RAMP_OPTS, tickLabel, V, X, Yv, fmtV } from "./story";

const { T } = beatGrid(90); // 1 拍 = 0.667 秒
const VMAX = 0.6;
const dot = (y: number): [number, number] => [X(y), Yv(V(y), VMAX)];
// 每个夏天落下的时刻：1926 在第 1 拍；之后四分音符
const LAND: Record<number, number> = { 1926: T(1) };
for (let y = 1927; y <= 1931; y++) LAND[y] = T(6.5 + (y - 1927) * 0.75);
const YEARS = Object.keys(LAND).map(Number);

const NOTE: AnnotationSpec = { dot: dot(1926), text: "1926 — 她出生了。", at: [26, Yv(V(1926) + 0.47, VMAX)], color: P.blue, t0: T(1.4), t1: T(3.3), seed: 1926 };

const C0: Cam = { x: 70, y: 5, zoom: 4.1 };
const C1: Cam = { x: 132, y: -52, zoom: 3.8 };
const C2: Cam = { x: 330, y: -45, zoom: 1.55 };
const C3: Cam = { x: X(1931) + 100, y: 30, zoom: 2.2 };

const camAt = (t: number): Cam => {
  const k = t / T(1);
  if (k < 3.2) return mixCam(C0, C1, ss(seg(k, 1.15, 2.25)));
  if (k < 4) return C1;
  if (k < 6.2) return mixCam(C1, C2, eio(seg(k, 4, 6.2)));
  return mixCam(C2, C3, eio(seg(k, 6.2, 9)));
};

const D1: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const v = useView();
  const t = frame / fps, k = t / T(1);
  const cam = camAt(t);

  // 铅笔活动表：点下 1926 → 写批注 → 画每一段线、点下每个点
  const acts: PencilAct[] = [
    { t0: T(0.55), t1: T(1), tip: () => dot(1926), lift: (tt) => { const u = seg(tt, T(0.55), T(1)); return u < 0.6 ? lerp(0.45, 0.6, u / 0.6) : lerp(0.6, 0, eo((u - 0.6) / 0.4)); } },
    { t0: NOTE.t0, t1: NOTE.t1, tip: (tt) => annotationTip(NOTE, tt)!.p, lift: (tt) => annotationTip(NOTE, tt)!.lift },
    ...YEARS.slice(1).map((y) => tapAct(() => dot(y - 1), () => dot(y), LAND[y], 0.45)),
  ];
  const pen = pencilAt(acts, t, (tt) => offstage(v, camAt(tt)));

  const axisIn = seg(k, 4.5, 5.5), drop = seg(k, 4, 4.6), gridIn = seg(k, 6, 7.2);
  const x0 = -40, x1 = X(2026) + 30;
  const titleIn = seg(k, 4.2, 5.1), subIn = seg(k, 4.9, 5.7);
  const [bx, by] = dot(1926);

  return (
    <DatavizFrame
      cam={cam}
      overlay={
        <>
          <FrozenLabels cam={cam} axisX={x0} alpha={seg(k, 6.4, 7.6)} note="0 = 1951–80 平均"
            ticks={GRID_VALUES.map((g) => ({ y: Yv(g, VMAX), label: tickLabel(g), strong: Math.abs(g) < 0.01 })).filter((g) => g.y >= BOX.top - 0.5)} />
          <Pencil tipWorld={pen.p} cam={cam} s={0.72 * Math.pow(cam.zoom, 0.6)} lift={clamp(pen.lift, 0, 1.2)} ang={0.62} />
        </>
      }
    >
      {/* 图表自己的标题，写在纸上 */}
      <SetType text="一百个夏天" x={0} y={-300} size={SIZE.title} weight={700} color={P.ink} font={'"Noto Sans CJK SC", sans-serif'} progress={titleIn} rise={10} />
      <SetType text="全球夏季（6–8 月）气温距平，°C · 每个夏天一个点" x={2} y={-268} size={SIZE.subtitle} progress={subIn} />
      <GridLines values={GRID_VALUES} y={(g) => Yv(g, VMAX)} x0={x0} x1={x1} progress={gridIn} top={BOX.top} />
      <AxisLine from={[x0, BOX.bot]} to={[x0, BOX.top]} progress={gridIn} />
      <AxisLine from={[x0, BOX.top]} to={[x1, BOX.top]} progress={gridIn} width={1.4} />
      <AxisLine from={[bx, by + 10]} to={[bx, BOX.bot]} progress={drop} dashed />
      <AxisLine from={[x0, BOX.bot]} to={[x1, BOX.bot]} progress={axisIn} width={1.6} />
      <XTick x={X(1926)} y={BOX.bot} label="1926" strong progress={seg(k, 4.8, 5.6)} />
      {[1930, 1940].map((y) => <XTick key={y} x={X(y)} y={BOX.bot} label={String(y)} progress={seg(k, 7 + (y - 1930) / 10, 8 + (y - 1930) / 10)} />)}
      {/* 序列线：铅笔画到哪，线就到哪 */}
      {YEARS.slice(1).map((y) => {
        const t1 = LAND[y], t0 = t1 - 0.45, u = seg(t, t0, t1);
        if (t < t0) return null;
        const a = dot(y - 1), b = dot(y);
        return <InkLine key={y} pts={[a, [lerp(a[0], b[0], u), lerp(a[1], b[1], u)]]} />;
      })}
      {YEARS.map((y) => <DataDot key={y} x={dot(y)[0]} y={dot(y)[1]} fill={valueColor(V(y), RAMP_OPTS)} fresh={t - LAND[y]} ripple={y === 1926 ? 2.2 : 0.8} />)}
      <SetType text={fmtV(V(1926))} x={bx + 11 + 9 * (1.25 / Math.sqrt(cam.zoom))} y={by + 5} size={15 * (1.25 / Math.sqrt(cam.zoom))} progress={seg(k, 1.15, 1.65)} alpha={1 - seg(k, 7, 8)} />
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      <Annotation {...NOTE} t={t} />
    </DatavizFrame>
  );
};
export default D1;
