// 示范镜头 D1（讲解）：一周的课程表。红线划过、画面栏长出、片名逐字升起 →
// 纸张擦出，作品网格一条条画出（7 栏 = 7 天，16 行 = 16 节课），巨型数字分 4 级升起，规则句和技术注释，课程块踩着十六分音符落位。
import React from "react";
import {
  Artifact, BarCounter, Block, CaptionRow, cellRect, ColumnBands, E16, ModuleGrid, ModuleSpec, Notes, Numeral, Paper,
  RevealText, Rule, Statement, SwissShot, SW, useSwiss,
} from "../../kit/swiss-motion";

// 作品局部坐标：706 × 1008（瑞士世界格式 0.70），7 列 × 91、16 行 × 40
const PW = 706;
const PH = 1008;
const M: ModuleSpec = { x0: 34.5, y0: 35, cw: 91, rh: 40, cols: 7, rows: 16 };
// 课程块：[列(天), 行(节), 长]
const CLASSES: [number, number, number][] = [
  [0, 1, 2], [1, 3, 2], [2, 1, 4], [3, 6, 2], [4, 2, 3], [5, 8, 4], [6, 12, 3], [0, 9, 3], [2, 11, 2], [4, 13, 2],
];
// 次声部：自习时间，浅灰长条垫在下面
const STUDY: [number, number, number][] = [[1, 6, 8], [3, 0, 6], [5, 0, 8]];

const D1: React.FC = () => {
  const g = useSwiss();
  const { u, W, H, portrait } = g;
  const A = g.pages.artifact;
  const k = Math.min(A.w / PW, A.h / PH);
  const cam = { x: A.x + A.w / 2, y: A.y + A.h / 2, s: k, r: 0 };
  const Y = portrait ? H * 0.2 : 300 * u; // 开场红线
  const base = portrait ? g.pages.program.y + g.pages.program.h : 1044 * u;
  const numH = portrait ? H * 0.2 : 700 * u;
  return (
    <SwissShot>
      <ColumnBands y={Y} start={0.25} end={2.75} />
      <Rule x={0} y={Y} len={W} thick={3 * u} color={SW.signal} start={0} dur={0.5} out={2.5} />
      <RevealText text={"一周\n课程表"} x={g.x(0)} y={Y - 132 * u} size={120 * u} start={0.75} stagger={E16 * 2} end={2.75} leading={0.9} />
      <CaptionRow items={["一周的课程表", "七天 · 十六节", "♩ = 120"]} start={1.0} end={2.875} />
      <CaptionRow items={["一周的课程表", "规则 01 / 03", "一栏一天"]} start={3.0} />

      <Numeral n="1" x={g.x(0)} base={base} height={numH} start={3.0} />
      <Statement lead="规则一" text="一天只占一栏" y={portrait ? H * 0.08 : 168 * u} start={3.25} />
      <Notes lines={["栏 7 · 行 16", "模块 91 × 40", "一栏 = 一天"]} x={portrait ? g.x(3) : g.x(4)} y={portrait ? H * 0.3 : 962 * u} w={g.span(0, 2)} start={4.0} />
      {portrait ? null : <BarCounter x={g.x(6)} y={1044 * u} />}

      <Artifact w={PW} h={PH} cam={cam}>
        <Paper w={PW} h={PH} at={2.75}>
          <ModuleGrid spec={M} start={3.0} colStep={E16} rowStart={3.5} rowStep={E16 / 2} color={SW.gridBuild} />
          {STUDY.map(([c, r, l], i) => (
            <Block key={`s${i}`} rect={[34.5 + c * 91, 35 + r * 40, 91, l * 40]} at={4.25 + i * E16} color={SW.second} />
          ))}
          {CLASSES.map(([c, r, l], i) => (
            <Block key={i} rect={cellRect(M, c, r, l)} at={4.5 + i * E16} />
          ))}
        </Paper>
      </Artifact>
    </SwissShot>
  );
};
export default D1;
