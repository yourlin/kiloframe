// 示范镜头 D3（讲解）：电影周的海报其实是一张排片表。
// 作品旋转 90° 停住 → 网格线画出 → 标注擦出（列 = 星期几，行 = 场次）→ 播放线扫过，扫到的条变红 →
// 转回来并拉远，成为同一套规则生成的一面海报墙，展签逐个擦出 → 红线划过，墙被一件件裁掉。
import React from "react";
import { random } from "remotion";
import {
  Artifact, BEAT, Block, camTrack, E16, E8, Exception, ModuleGrid, ModuleSpec, Paper, Playhead, playRow,
  RevealText, Rule, seg, snap, SwissShot, SW, toScreen, useSwiss, useT, Wall,
} from "../../kit/swiss-motion";

const PW = 706;
const PH = 1008;
const M: ModuleSpec = { x0: 34.5, y0: 35, cw: 91, rh: 40, cols: 7, rows: 16 };
const px = (c: number) => M.x0 + c * M.cw;
const py = (r: number) => M.y0 + r * M.rh;
const FINAL: [number, number, number][] = [[0, 0, 4], [1, 4, 1], [2, 5, 1], [3, 6, 4], [4, 10, 1], [5, 11, 1], [6, 12, 4]];
const DAYS = ["一", "二", "三", "四", "五", "六", "日"];
const D = 4 * M.cw;
const CIRCLE = { cx: px(-1.148) + D / 2, cy: py(12.5) + D / 2, d: D };
const T = { rot: 1.25, rotD: 1.5 * BEAT, grid: 1.25, labels: 1.75, sweep: 2.25, sweepEnd: 4.25, wall: 5.0, wallD: 1.0, cut: 6.25 };

const barRect = (c: number, r: number, l: number, b: number): [number, number, number, number] => {
  const x0 = px(c) + 4;
  const x1 = b === 6 ? PW + 2 : px(c) + M.cw - 4;
  const y0 = b === 0 ? -2 : py(r) + 3;
  return [x0, y0, x1 - x0, py(r + l) - 3 - y0];
};

/** 墙上的其他海报：同一套网格，每张的条换一种排法，每张只有一个红色元素 */
const Variant: React.FC<{ k: number }> = ({ k }) => {
  const n = 5 + Math.floor(random(`n${k}`) * 3);
  const bars = Array.from({ length: n }, (_, i) => {
    const c = Math.floor(random(`c${k}-${i}`) * 7);
    const r = Math.floor(random(`r${k}-${i}`) * 13);
    const l = 1 + Math.floor(random(`l${k}-${i}`) * 4);
    return [c, r, Math.min(l, 16 - r)] as const;
  });
  const rc = Math.floor(random(`rc${k}`) * 5);
  const rr = Math.floor(random(`rr${k}`) * 10);
  return (
    <>
      <div style={{ position: "absolute", left: px(Math.abs(k) % 7), top: py(0), width: M.cw, height: 16 * M.rh, background: SW.second }} />
      {bars.map(([c, r, l], i) => (
        <div key={i} style={{ position: "absolute", left: px(c) + 4, top: py(r) + 3, width: M.cw - 8, height: l * M.rh - 6, background: SW.ink }} />
      ))}
      <div style={{ position: "absolute", left: px(rc), top: py(rr), width: 2 * M.cw, height: 2 * M.cw, borderRadius: k % 2 ? "50%" : 0, background: SW.signal }} />
      <div style={{ position: "absolute", left: M.x0, top: 880 - 170 * 1.03, fontSize: 170, fontWeight: 800, lineHeight: `${170 * 1.3}px`, letterSpacing: "-0.03em", color: SW.ink }}>
        {`周${DAYS[(k + 7) % 7]}`}
      </div>
    </>
  );
};

const D3: React.FC = () => {
  const t = useT();
  const g = useSwiss();
  const { u, W, H, portrait } = g;
  const k0 = (portrait ? W * 0.8 : H * 0.86) / (portrait ? PW : PH);
  const kRot = portrait ? (W * 0.86) / PH : 1.34 * u;
  const home = { x: W / 2, y: H / 2, s: k0, r: 0 };
  const cam = camTrack([
    [0, home],
    [T.rot, { x: W / 2, y: H / 2, s: kRot, r: -90 }, T.rotD],
    [T.wall, { x: W / 2, y: portrait ? H * 0.45 : 452 * u, s: portrait ? 0.3 * u : 0.42 * u, r: 0 }, T.wallD],
  ])(t);
  const row = playRow(t, T.sweep, T.sweepEnd, 16);
  const on = (b: number) => row !== null && row >= FINAL[b][1] && row < FINAL[b][1] + FINAL[b][2];
  const gridIn = snap(t, T.rot + E8, E8) * (1 - snap(t, T.wall - T.wallD + E8, E8));
  const labelsOut = T.wall - T.wallD + E8;
  const slot = PW + 80;
  return (
    <SwissShot>
      <Artifact w={PW} h={PH} cam={cam}>
        <Wall w={PW} h={PH} side={2} render={(k) => <Variant k={k} />} visible={[T.wall - T.wallD, 7]} cut={T.cut} cam={cam} W={W} />
        <ModuleGrid spec={M} start={-5} extend={gridIn} extLen={1600} paper={{ w: PW, h: PH }} color={SW.gridPaper} />
        <Paper w={PW} h={PH} at={-1}>
          {gridIn > 0 ? <ModuleGrid spec={M} start={T.grid} colStep={E16 / 2} rowStart={T.grid + E16} rowStep={E16 / 4} end={T.wall - T.wallD} color={SW.gridPaper} /> : null}
          {[[0, 0, 8], [2, 8, 4], [3, 12, 4]].map(([c, r, l], i) => (
            <Block key={`b${i}`} rect={[px(c), py(r), M.cw, l * M.rh]} at={-1} color={SW.second} />
          ))}
          {FINAL.map(([c, r, l], b) => (
            <Block key={b} rect={barRect(c, r, l, b)} at={-1} color={on(b) ? SW.signal : SW.ink} />
          ))}
          <Exception path={{ from: CIRCLE, to: CIRCLE, depart: -1, land: -0.5 }} pulse={row === null ? 0 : seg(row, 12.5, 16.5)} />
          <RevealText text="影展" x={M.x0} y={880} size={170} weight={800} start={-1} whole />
          <RevealText text="七天 · 十六场" x={px(4)} y={870} size={32} weight={700} start={-1} whole />
          <RevealText text={"每晚 18:00 起\n每场 30 分钟\n入场免费"} x={px(4)} y={910} size={20} weight={500} start={-1} whole leading={1.3} />
        </Paper>
        <Playhead x={-24} w={PW + 48} y0={py(0)} y1={py(16)} start={T.sweep} end={T.sweepEnd} />
      </Artifact>

      {/* 旋转停住之后才出标注：直立的字画在画面坐标里 */}
      {DAYS.map((d, c) => {
        const p = toScreen(cam, PW, PH, px(c) + M.cw / 2, -22);
        return <RevealText key={d} text={`周${d}`} x={p.x - 64 * u} y={p.y + 9 * u} size={26 * u} weight={700} start={T.labels + c * E16 * 0.5} end={labelsOut} whole />;
      })}
      {["18:00", "22:00"].map((s, i) => {
        const p = toScreen(cam, PW, PH, PW + 16, py(i * 8));
        return <RevealText key={s} text={s} x={p.x} y={p.y - 10 * u} size={22 * u} weight={600} start={T.labels + BEAT + i * E8} end={labelsOut} whole />;
      })}

      {/* 墙下的展签 */}
      {[-2, -1, 0, 1, 2].map((k, i) => {
        const p = toScreen(cam, PW, PH, k * slot, PH + 190);
        return (
          <RevealText key={k} text={k === 0 ? "影展 · 打破网格" : `周${DAYS[(k + 7) % 7]} · ${["打破字体", "打破留白", "", "打破齐左", "全部打破"][k + 2]}`} x={p.x} y={p.y + 20 * u} size={22 * u}
            weight={k === 0 ? 700 : 500} color={k === 0 ? SW.signal : SW.ink} start={T.wall + E8 + i * E16} end={T.cut} whole />
        );
      })}
      <RevealText text="同一套规则，每天一张" x={g.x(0)} y={portrait ? H * 0.9 : 1004 * u} size={40 * u} weight={700} start={T.wall} stagger={E16} />
      <Rule x={0} y={cam.y - 1.5 * u} len={W} thick={3 * u} color={SW.signal} start={T.cut} dur={0.5} />
    </SwissShot>
  );
};
export default D3;
