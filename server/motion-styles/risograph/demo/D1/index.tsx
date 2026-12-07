// D1 · 周日的街：只有蓝版的清晨街道横移，片名用滚筒刷出、拍点撤下；4 秒处硬切到面包店，黄版滚筒刷入
// （每加一版，世界多一种颜色）。
import React from "react";
import { RisoPrint, registration, plates, DrawCtx } from "../../kit/risograph";
import { SHOT } from "./shots";

const CUT = 4.0;
const draw = ({ t, W, u }: DrawCtx) => {
  if (t < CUT) SHOT.street(t + 1.7);   // 横移 240 px/s；片名 0.3 s 刷出、3.8 s 撤下
  else SHOT.bakery(8 + (t - CUT));     // 推近 1.3 倍的中景横移，黄版上机、晨光亮起
  return {
    off: registration(t, { shot: t < CUT ? 1 : 2, kicks: [[0.3, 9], [3.8, 5], [CUT, 12]], scale: u }),
    ...plates(t, W, [{ plate: 1, at: CUT }, { plate: 2, at: 99 }]),
    sheet: t < CUT ? 3.7 : 7.4,
  };
};

const D1: React.FC = () => <RisoPrint draw={draw} />;
export default D1;
