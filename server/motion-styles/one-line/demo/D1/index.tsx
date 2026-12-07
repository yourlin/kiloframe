// 示范 D1（品牌故事开场）：微距对着空白纸，笔落下，婴儿的小拳头攥住一根手指；线沿脸边爬上去变成风筝，片名写在空白纸上。
import React from "react";
import { OneLineStage, OneLineTitle, useOneLine } from "../../kit/one-line";
import { FACE, FACE_CAM } from "./face";

const OFFSET = 1.2; // 这一镜从长线时间轴的 1.2 秒开始（笔刚落下不久）

export default function D1() {
  const ol = useOneLine(FACE, FACE_CAM, { offset: OFFSET });
  return (
    <>
      <OneLineStage ol={ol} />
      <OneLineTitle text="一根不离纸的线" sub="一 笔 画" from={5.6 - OFFSET} to={8.2 - OFFSET} x={0.94} y={0.17} />
    </>
  );
}
