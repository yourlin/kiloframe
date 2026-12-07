// 示范镜头 D2（宣传）：一副降噪耳机的参数单。规则五"只打破一条"：
// 多余的促销字被刀切删掉 → 红圆（唯一的卖点）落进网格、犹豫一下 → 左页滑走、网格延伸铺满画面 →
// 红圆线性出走、中途停一个八分音符、边走边变大，坐标读数变成"离开网格" → 其余块按距离重排，标题压在红圆上。
import React from "react";
import {
  Artifact, BEAT, Block, camTrack, CaptionRow, CoordReadout, E16, E8, Exception, exceptionState, KnifeCut,
  ModuleGrid, ModuleSpec, Notes, Numeral, Paper, RevealText, rippleRank, rippleTime, snap, Statement, SwissShot, SW,
  useSwiss, useT,
} from "../../kit/swiss-motion";

const PW = 706;
const PH = 1008;
const M: ModuleSpec = { x0: 34.5, y0: 35, cw: 91, rh: 40, cols: 7, rows: 16 };
const px = (c: number) => M.x0 + c * M.cw;
const py = (r: number) => M.y0 + r * M.rh;

// 呆板的阶梯：16 个一格长的块；最终乐句：7 条（相邻格合并成长条，首条出血到上边，末条出血到右边）
const STIFF = Array.from({ length: 16 }, (_, i) => [i % 4, i] as const);
const FINAL: [number, number, number][] = [[0, 0, 4], [1, 4, 1], [2, 5, 1], [3, 6, 4], [4, 10, 1], [5, 11, 1], [6, 12, 4]];
type R4 = [number, number, number, number];
const slots = FINAL.flatMap(([c, r, l], b) =>
  Array.from({ length: l }, (_, j) => {
    const first = j === 0;
    const last = j === l - 1;
    const x0 = px(c) + 4;
    let x1 = px(c) + M.cw - 4;
    let y0 = first ? py(r + j) + 3 : py(r + j) - 1; // 合并处多画 1px，防接缝
    const y1 = last ? py(r + j + 1) - 3 : py(r + j + 1) + 1;
    if (b === 0 && first) y0 = -2;
    if (b === 6) x1 = PW + 2;
    return [x0, y0, x1 - x0, y1 - y0] as R4;
  }),
).sort((a, b) => a[1] - b[1] || a[0] - b[0]);

const T = { cut: 0.75, circleIn: 1.0, hes: 1.5, pageOut: 2.5, depart: 2.5, pause: [3.0, 3.25] as [number, number], land: 4.0, reflow: 4.125, gridOff: 5.25 };
const D0 = 2 * M.cw;
const D1 = 4 * M.cw;
const FROM = { cx: px(5) + D0 / 2, cy: py(0) + D0 / 2, d: D0 };
const TO = { cx: px(-1.148) + D1 / 2, cy: py(12.5) + D1 / 2, d: D1 };
const PATH = { from: FROM, to: TO, depart: T.depart, pause: T.pause, land: T.land };
const rank = rippleRank(STIFF.map(([c, r]) => [px(c) + M.cw / 2, py(r) + M.rh / 2]), [TO.cx, TO.cy]);

const D2: React.FC = () => {
  const t = useT();
  const g = useSwiss();
  const { u, H, portrait } = g;
  const A = g.pages.artifact;
  const k = Math.min(A.w / PW, A.h / PH);
  const home = { x: A.x + A.w / 2, y: A.y + A.h / 2, s: k, r: 0 };
  const center = portrait ? { x: g.W / 2, y: H * 0.42, s: k * 1.15, r: 0 } : { x: 860 * u, y: H / 2, s: k, r: 0 };
  const cam = camTrack([[0, home], [T.pageOut, center, BEAT]])(t);
  const pageShift = snap(t, T.pageOut, BEAT);
  const ext = snap(t, T.pageOut, BEAT) * (1 - snap(t, T.gridOff + 0.5, 0.5));
  const c = exceptionState(t, PATH);
  const on = t < T.depart + 0.01;
  return (
    <SwissShot>
      <CaptionRow items={["一号耳机", "规则 05 / 05", "例外"]} start={-1} end={T.pageOut} />
      <div style={{ position: "absolute", inset: 0, transform: portrait ? `translateY(${-H * 0.5 * pageShift}px)` : `translateX(${-1200 * u * pageShift}px)` }}>
        <Numeral n="5" x={g.x(0)} base={portrait ? g.pages.program.y + g.pages.program.h : 1044 * u} height={portrait ? H * 0.2 : 700 * u} start={-2} />
        <Statement lead="规则五" text="只打破一条规则" y={portrait ? H * 0.08 : 168 * u} start={-2} />
        <Notes lines={["例外 1", "信号色 1", ""]} x={portrait ? g.x(3) : g.x(4)} y={portrait ? H * 0.3 : 962 * u} start={-1} />
      </div>
      <CoordReadout
        x={portrait ? g.x(0) : 1290 * u} y={portrait ? H * 0.82 : 500 * u}
        col={(c.cx - c.d / 2 - M.x0) / M.cw} row={(c.cy - c.d / 2 - M.y0) / M.rh} on={on} start={T.depart} end={T.gridOff + E8}
      />
      <Artifact w={PW} h={PH} cam={cam}>
        <ModuleGrid spec={M} start={-5} extend={ext} paper={{ w: PW, h: PH }} color={SW.gridPaper} />
        <Paper w={PW} h={PH} at={-1}>
          <ModuleGrid spec={M} start={-5} end={T.gridOff} color={SW.gridPaper} />
          {[[0, 0, 8], [2, 8, 4], [3, 12, 4]].map(([cc, r, l], i) => (
            <Block key={`b${i}`} rect={[px(0), py(i === 0 ? 0 : 8 + (i - 1) * 4), M.cw, l * M.rh]} at={-1}
              to={[px(cc), py(r), M.cw, l * M.rh]} moveAt={T.reflow + E8 + i * E8} color={SW.second} />
          ))}
          {STIFF.map(([cc, r], i) => (
            <Block key={i} rect={[px(cc) + 4, py(r) + 3, M.cw - 8, M.rh - 6]} at={-1} to={slots[i]} moveAt={rippleTime(T.reflow + E8, rank[i])} />
          ))}
          <Exception path={PATH} enter={{ from: { ...FROM, cy: -D0 / 2 - 4 }, at: T.circleIn, dur: BEAT }} hesitate={T.hes} trailUntil={T.gridOff} />
          <KnifeCut at={T.cut} midY={760 - 14} x0={24} x1={PW - 24}>
            <RevealText text="!! 限时抢购 !!" x={M.x0} y={760} size={40} weight={900} start={-1} whole />
          </KnifeCut>
          <RevealText text="一号" x={M.x0} y={880} size={170} weight={800} start={-1} whole />
          <RevealText text="主动降噪耳机" x={px(4)} y={870} size={32} weight={700} start={-1} whole />
          <RevealText text={"续航 40 小时\n降噪 −42 dB\n重量 248 克"} x={px(4)} y={910} size={20} weight={500} start={-1} whole leading={1.3} />
        </Paper>
      </Artifact>
      {/* 落地后才出现的标签：最终版式里唯一的一句 */}
      <RevealText text="只有一样东西是红的" x={g.x(0)} y={portrait ? H * 0.9 : 1004 * u} size={30 * u} weight={500} start={T.land + E16} stagger={E16} />
    </SwissShot>
  );
};
export default D2;
