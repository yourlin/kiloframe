// 示范 D2（6 秒）：字幕就是布景。芥末底巨字 STARRING：先拉远读完整行，再推到 I，特工贴在 I 后面躲信使
// → 重音硬切：红底列车，单词是车厢；特工在车顶奔跑、跳过词间空隙，半空中定格两拍再落地。
import React from "react";
import {
  SpyShot, Camera, CutLine, layoutLine, Floor, Agent, Courier, TrainSet, trainLayout,
  POSE, runPose, walkPose, sneakPose, C, EASE, seg, mix, tempo, twos, stopTime, useShotTime, useStage,
} from "../../kit/spy-titles";

const TM = tempo(132);
const STEP = TM.beat * 2;
const A = { push: 0.6, hide: TM.B(1, 4), unhide: TM.B(2, 2), cut: TM.B(2, 3) };

const Airport: React.FC<{ t: number }> = ({ t }) => {
  const { W, H, u } = useStage();
  const t2 = twos(t);
  const size = 900 * u, floor = H * 0.815;
  const lay = layoutLine("STARRING", size, { track: 0.2, weight: 700 });
  const I = lay.letters[5];
  const wide = { cx: lay.width / 2, cy: H * 0.52, s: W / (lay.width + 260 * u) };
  const close = { cx: I.cx + 120 * u, cy: H * 0.38, s: 1.2 };
  const p = EASE.inOut(seg(t, A.push, A.hide - 0.05));
  const cam = { cx: mix(wide.cx, close.cx, p), cy: mix(wide.cy, close.cy, p), s: mix(wide.s, close.s, p) };
  // 特工：从左边溜到 I 后面贴住；信使：从左边走到 I 右边，停下回头，再走
  const hiding = t2 >= A.hide;
  const ax = hiding ? I.cx + 36 * u : I.cx - 190 * u - 170 * u * (A.hide - t2);
  const stop = I.cx + 330 * u;
  const cx = t2 < A.hide ? stop - 250 * u * (A.hide - t2) : t2 < A.unhide ? stop : stop + 290 * u * (t2 - A.unhide);
  const coPose = t2 < A.hide ? walkPose((t2 / STEP) % 1) : t2 < A.unhide ? POSE.lookBack : walkPose(((t2 - A.unhide) / STEP) % 1);
  const behind = (i: number) => i === 5;
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <Camera {...cam}>
      <Floor y={floor} x0={-2000} x1={lay.width + 2000} />
      <CutLine text="STARRING" layout={lay} x={0} y={floor + 4 * u} size={size} col={C.ink} seed={21} jit={0.7} weight={700} only={(i) => !behind(i)} />
      {hiding && <Agent x={ax} y={floor + 2 * u} s={0.86 * u} pose={{ ...POSE.flatten, tph: t2 * 7 }} />}
      <CutLine text="STARRING" layout={lay} x={0} y={floor + 4 * u} size={size} col={C.ink} seed={21} jit={0.7} weight={700} only={behind} />
      {!hiding && <Agent x={ax} y={floor + 2 * u} s={0.86 * u} pose={{ ...sneakPose((t2 / STEP) % 1), tph: t2 * 7 }} />}
      <Courier x={cx} y={floor + 26 * u} s={0.8 * u} pose={coPose} />
    </Camera>
  );
};

const WORDS = ["MUSIC", "BY", "THE", "SAMPLER"];
const TR = { t0: A.cut, j1: [3.55, 3.9] as [number, number], j2: [4.62, 5.0] as [number, number], freeze: 4.81 };

const TrainScene: React.FC<{ t: number }> = ({ t }) => {
  const { W, H, u } = useStage();
  const size = 380 * u, base = H * 0.75;
  const { cars, len, top } = trainLayout(WORDS, size);
  const freezes: [number, number][] = [[TR.freeze, TM.beat * 2]];
  const te = stopTime(twos(t), freezes), tc = stopTime(t, freezes);
  const j1 = TR.j1, j2: [number, number] = [TR.j2[0], TR.j2[1]];
  const carTop = top(base);
  // 特工：车厢 BY → THE → SAMPLER
  const xs = { a: cars[1].x + 20 * u, b: cars[1].x1 - 20 * u, c: cars[2].x + 40 * u, d: cars[2].x1 - 30 * u, e: cars[3].x + 60 * u };
  let ax = xs.a, ay = carTop, pose = runPose(0);
  const run = (a: number, b: number, x0: number, x1: number) => { ax = mix(x0, x1, seg(te, a, b)); pose = runPose((((te - TR.t0) / STEP) * 1.4) % 1); };
  const jump = (a: number, b: number, x0: number, x1: number) => { const q = seg(te, a, b); ax = mix(x0, x1, q); ay = carTop - Math.sin(q * Math.PI) * 150 * u; pose = POSE.leap; };
  const jt = j2[1]; // 剧情时间：定格那两拍不算
  if (te < j1[0]) run(TR.t0, j1[0], xs.a, xs.b);
  else if (te < j1[1]) jump(j1[0], j1[1], xs.b, xs.c);
  else if (te < j2[0]) run(j1[1], j2[0], xs.c, xs.d);
  else if (te < jt) jump(j2[0], jt, xs.d, xs.e);
  else run(jt, jt + 1, xs.e, xs.e + 380 * u);
  // 镜头：先拉远读完整行，再推近跟拍特工（一拍一）
  const wide = { cx: len / 2, cy: H * 0.5, s: (W / (len + 700 * u)) };
  const tAx = mix(xs.a, xs.e, seg(tc, TR.t0 + 0.6, 5.2));
  const close = { cx: tAx + 120 * u, cy: base - H * 0.45, s: 1 };
  const p = EASE.inOut(seg(tc, TR.t0 + 0.55, TR.t0 + 1.2));
  const cam = { cx: mix(wide.cx, close.cx, p), cy: mix(wide.cy, close.cy, p), s: mix(wide.s, close.s, p) };
  const scroll = (te - TR.t0) * 900 * u;
  return (
    // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
    <Camera {...cam}>
      <TrainSet words={WORDS} size={size} base={base} scroll={scroll} t={te} />
      <Agent x={ax} y={ay} s={0.62 * u} pose={pose} />
    </Camera>
  );
};

const D2: React.FC = () => {
  const { t } = useShotTime();
  const train = t >= A.cut;
  return <SpyShot ground={train ? C.hot : C.warm}>{train ? <TrainScene t={t} /> : <Airport t={t} />}</SpyShot>;
};
export default D2;
