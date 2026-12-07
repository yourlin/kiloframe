// 示范 D3（讲解：线变曲线图）：笔已经在纸上跑，横线一路变成全年 12 个月的气温曲线，镜头横向跟笔卷动；
// 夏天那一段变成唯一的强调色，最后收成一个小小的度数圈并停一下，镜头连续拉远看到整条曲线，标题写在空白纸上。
import React from "react";
import { CamKey, circle, graphPath, OneLineStage, OneLineTitle, Seg, useOneLine } from "../../kit/one-line";

const TEMP = [-4, -2, 5, 12, 18, 24, 28, 27, 21, 13, 5, -1]; // 每月平均气温（示意）
const G = { x0: -640, width: 1180, y0: 40, scale: 11 };
const part = (a: number, b: number) =>
  graphPath(TEMP.slice(a, b + 1), { ...G, x0: G.x0 + (G.width * a) / 11, width: (G.width * (b - a)) / 11 });
const END: [number, number] = [G.x0 + G.width, G.y0 - TEMP[11] * G.scale];

const SEGS: Seg[] = [
  { id: "run", voice: "adult", t: [0, 0.7], parts: [{ d: `M -900,${G.y0 + 44} C -800,${G.y0 + 44} -700,${G.y0 + 50} ${G.x0},${G.y0 - TEMP[0] * G.scale}` }], slowK: 1 },
  { id: "spring", voice: "adult", t: [0.7, 2.0], parts: [{ d: part(0, 4) }], slowK: 2.2 },
  { id: "summer", voice: "adult", t: [2.0, 3.4], parts: [{ d: part(4, 8) }], slowK: 2.6, accent: { f: 0.05 } },
  { id: "autumn", voice: "adult", t: [3.4, 4.5], parts: [{ d: part(8, 11) }], slowK: 2.2 },
  // 度数圈：曲线尾巴往上一挑，绕一个小圈，停 0.6 秒（不洇墨）
  { id: "deg", voice: "adult", t: [4.5, 5.6], parts: [{ d: `M ${END[0]},${END[1]} C ${END[0] + 30},${END[1] - 10} ${END[0] + 46},${END[1] - 60} ${END[0] + 60},${END[1] - 96}` }, { d: circle(END[0] + 74, END[1] - 110, 14, 135) }],
    slowK: 3, holds: [{ f: 0.999, t: 5.0, dur: 0.6, blot: false }] },
];

const CAM: CamKey[] = [
  { t: 0, x: -760, y: 40, z: 1.75, r: 0, f: 0.85 },        // 跟笔横向卷动
  { t: 3.6, x: 200, y: -120, z: 1.55, r: 0, f: 0.75 },
  { t: 5.2, x: -10, y: -100, z: 0.93, r: 0, f: 0 },         // 连续拉远：整条曲线
  { t: 6.5, x: -10, y: -104, z: 0.88, r: 0, f: 0 },
];

export default function D3() {
  const ol = useOneLine(SEGS, CAM);
  return (
    <>
      <OneLineStage ol={ol} />
      <OneLineTitle text="一年的气温" sub="每月平均 · 摄氏度" from={4.6} to={9} x={0.06} y={0.16} align="left" size={64} />
    </>
  );
}
