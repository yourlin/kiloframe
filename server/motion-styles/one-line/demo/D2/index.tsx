// 示范 D2（停笔）：线画出鼻子里的小房子，进到右眼，闭着的眼睑画完后笔停下 3 秒，墨洇成下坠的泪滴，镜头极慢推近。
import React from "react";
import { OneLineStage, useOneLine } from "../../kit/one-line";
import { FACE, FACE_CAM } from "../D1/face";

export default function D2() {
  const ol = useOneLine(FACE, FACE_CAM, { offset: 20.0 });
  return <OneLineStage ol={ol} />;
}
