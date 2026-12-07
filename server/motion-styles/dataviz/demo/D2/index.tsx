// D2 跟拍加速到冲破画框：铅笔跟着时间往右画，最新的点在画面约 60% 处；数据越密拍子越细、笔越急，
// 侧倾慢慢爬进来。批注"女儿出生"配一颗小心。1998 冲破顶线：2 帧推近 + 衰减抖动，铅笔受惊、翻到红头，
// 刻度像棘轮一样四下改大，红笔写下纪录。
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  Annotation, annotationTip, AnnotationSpec, AxisLine, beatGrid, Cam, Ceiling, clamp, DataDot, DatavizFrame, decayShake, deg, eio, eo,
  FrozenLabels, GridLines, InkLine, keyed, lerp, offstage, P, Pencil, pencilAt, PencilAct, ratchet, seg, shake, ss, tapAct, useView, valueColor, XTick, Pt,
} from "../../kit/dataviz";
import { BOX, GRID_VALUES, RAMP_OPTS, tickLabel, V, X, Yv } from "./story";

const { T } = beatGrid(90);
// 落点时刻：1926–1950 已经画好；1951–1958 十六分音符，1959–1997 每 2 帧一个，1998 冲破
const LAND: Record<number, number> = {};
for (let y = 1926; y <= 1950; y++) LAND[y] = -10 + (y - 1926) * 0.1;
for (let y = 1951; y <= 1958; y++) LAND[y] = 0.2 + (y - 1951) * T(0.25);
for (let y = 1959; y <= 1997; y++) LAND[y] = 2.75 + (y - 1959) / 15;
LAND[1998] = 5.4;
const YEARS = Object.keys(LAND).map(Number);
const BREAK = 5.4, STARTLE: [number, number] = [5.4, 5.73], FLIP: [number, number] = [5.73, 6.07], RESCALE: [number, number] = [6.07, 6.4];

const vmaxAt = (t: number) => 0.6 + 0.6 * ratchet(t, RESCALE[0], RESCALE[1], 4, 0.06);
const dot = (y: number, t: number): Pt => [X(y), Yv(V(y), vmaxAt(t))];

const ann = (y: number, text: string, dv: number, dx: number, t0: number, t1: number, extra: Partial<AnnotationSpec> = {}) => (t: number): AnnotationSpec => ({
  dot: dot(y, t), text, at: [X(y) + dx, Yv(V(y) + dv, vmaxAt(t))], t0, t1, color: P.blue, seed: y, ...extra,
});
const N1926 = ann(1926, "1926 — 她出生了。", 0.47, 26, -9, -8);
const N1933 = ann(1933, "1933 — 第一次看海。", -0.45, 20, -8, -7, { doodle: "wave", doodleT: [-7, -6.8] });
const N1958 = ann(1958, "1958 — 女儿出生。", -0.4, 16, 1.45, 2.35, { doodle: "heart", doodleT: [2.35, 2.6] });
const N1998 = ann(1998, "1998 — 新纪录", 0.13, -28, 6.15, 6.75, { align: "right", color: P.red });

/** 笔所在的年份（小数）：笔从上一个点画向下一个点 */
const penYear = (t: number) => {
  for (let i = 1; i < YEARS.length; i++) {
    const y = YEARS[i], t1 = LAND[y], t0 = Math.max(LAND[y - 1], t1 - 0.45);
    if (t < t0) return y - 1;
    if (t <= t1) return y - 1 + (t - t0) / (t1 - t0);
  }
  return 1998;
};
const smoothYear = (t: number) => { let s = 0; for (let i = 0; i < 8; i++) s += penYear(t - (0.7 * i) / 7); return s / 8; };

const camAt = (t: number): Cam => {
  let zoom = keyed(t, [[0, 1.95], [2.75, 1.7], [BREAK, 1.22]]);
  if (t >= BREAK) zoom = lerp(1.22, 1.42, eo((t - BREAK) / (2 / 30))); // 2 帧推近
  if (t >= 6.2) zoom = lerp(1.42, 1.3, eio(seg(t, 6.2, 7)));
  const yf = smoothYear(t), vm = vmaxAt(t);
  let s = 0, n = 0;
  for (let y = Math.floor(yf) - 6; y <= Math.floor(yf); y++) if (y >= 1926) { s += Yv(V(y), vm); n++; }
  const off = keyed(t, [[0, 45], [2.75, 70], [BREAK, 90]]);
  const roll = -deg(keyed(t, [[2.6, 0], [BREAK, 1.5]], ss)); // 侧倾慢慢爬进来
  let amp = decayShake(t, BREAK, 12, 6) + decayShake(t, RESCALE[0], 4, 9);
  if (t > 2.75 && t < BREAK) amp += 1.2; // 急的时候一点点常抖
  const sh = shake(t, amp);
  // 镜头中心在笔左边：最新的点落在画面宽度约 60% 处
  return { x: X(1926) + (yf - 1926) * 15 - 190 / zoom, y: s / n + off, zoom, roll, ...sh };
};

const D2: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const v = useView();
  const t = frame / fps;
  const cam = camAt(t), vm = vmaxAt(t);

  const acts: PencilAct[] = [];
  for (let i = 1; i < YEARS.length; i++) {
    const y = YEARS[i];
    if (LAND[y] < 0) continue;
    const sp = LAND[y] - LAND[y - 1];
    acts.push(tapAct((tt) => dot(y - 1, tt), (tt) => dot(y, tt), LAND[y], Math.min(0.45, sp * 0.8), sp < 0.1));
  }
  const a58 = N1958(t);
  acts.push({ t0: a58.t0, t1: 2.6, tip: (tt) => annotationTip(N1958(tt), tt)!.p, lift: (tt) => annotationTip(N1958(tt), tt)!.lift });
  // 受惊：从数字上弹开、冻住半拍（轻微发抖），然后首尾翻转到红头
  acts.push({ t0: STARTLE[0] + 0.02, t1: STARTLE[1], tip: (tt) => { const b = dot(1998, tt), u = seg(tt, STARTLE[0], STARTLE[0] + 0.12); return [b[0] + 14 * eo(u) + Math.sin(tt * 53) * 0.6, b[1] + 16 * eo(u) + Math.sin(tt * 71) * 0.6]; }, lift: (tt) => 0.32 * eo(seg(tt, STARTLE[0], STARTLE[0] + 0.1)) });
  acts.push({ t0: FLIP[0], t1: FLIP[1], tip: (tt) => { const b = dot(1998, tt), u = seg(tt, FLIP[0], FLIP[1]); return [b[0] + 14 - 44 * ss(u), b[1] + 16 - 56 * Math.sin(u * Math.PI)]; }, lift: (tt) => 0.32 + 0.6 * Math.sin(seg(tt, FLIP[0], FLIP[1]) * Math.PI) });
  acts.push({ t0: 6.15, t1: 6.75, tip: (tt) => annotationTip(N1998(tt), tt)?.p ?? dot(1998, tt), lift: (tt) => annotationTip(N1998(tt), tt)?.lift ?? 0.1 });
  const pen = pencilAt(acts, t, (tt) => offstage(v, camAt(tt)));
  const flip = eio(seg(t, FLIP[0] + 0.03, FLIP[1] - 0.03));
  const ang = lerp(0.85, 1.02, ss(seg(t, 0, 2.75))); // 数据密了笔立起来，别压住新点

  const x0 = -40, x1 = X(2026) + 30;
  return (
    <DatavizFrame
      cam={cam}
      overlay={
        <>
          <FrozenLabels cam={cam} axisX={x0} note="0 = 1951–80 平均"
            ticks={GRID_VALUES.map((g) => ({ y: Yv(g, vm), label: tickLabel(g), strong: Math.abs(g) < 0.01 })).filter((g) => g.y >= BOX.top - 0.5)} />
          <Pencil tipWorld={pen.p} cam={cam} s={0.72 * Math.pow(cam.zoom, 0.6)} lift={clamp(pen.lift, 0, 1.2)} flip={flip} ang={ang} />
        </>
      }
    >
      <GridLines values={GRID_VALUES} y={(g) => Yv(g, vm)} x0={x0} x1={x1} top={BOX.top} />
      <Ceiling x0={x0} x1={x1} y={BOX.top} gaps={t >= BREAK ? [X(1998)] : []} />
      <AxisLine from={[x0, BOX.bot]} to={[x0, BOX.top]} />
      <AxisLine from={[x0, BOX.bot]} to={[x1, BOX.bot]} width={1.6} />
      {[1926, 1930, 1940, 1950, 1960, 1970, 1980, 1990].map((y) => <XTick key={y} x={X(y)} y={BOX.bot} label={String(y)} strong={y === 1926} progress={clamp((penYear(t) - y + 0.5) * 1.5)} />)}
      {YEARS.slice(1).map((y) => {
        const t1 = LAND[y], t0 = t1 - Math.min(0.45, (t1 - LAND[y - 1]) * 0.8);
        if (t < t0) return null;
        const a = dot(y - 1, t), b = dot(y, t), u = seg(t, t0, t1);
        return <InkLine key={y} pts={[a, [lerp(a[0], b[0], u), lerp(a[1], b[1], u)]]} />;
      })}
      {YEARS.map((y) => <DataDot key={y} x={dot(y, t)[0]} y={dot(y, t)[1]} fill={valueColor(V(y), RAMP_OPTS)} fresh={t - LAND[y]} ripple={y === 1998 ? 2.2 : y > 1958 ? 0 : 0.8} />)}
      {/* nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form */}
      {[N1926, N1933, N1958, N1998].map((f, i) => <Annotation key={i} {...f(t)} t={t} />)}
    </DatavizFrame>
  );
};
export default D2;
