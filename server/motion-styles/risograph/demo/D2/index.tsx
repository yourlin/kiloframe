// D2 · 面包店到公园：黄版已上机，面包店门口不减速接过法棍；3 秒处硬切到公园大全景，粉版滚筒刷入。
import React from "react";
import { RisoPrint, registration, plates, DrawCtx } from "../../kit/risograph";
import { SHOT } from "../D1/shots";

const CUT = 3.0;
const draw = ({ t, W, u }: DrawCtx) => {
  if (t < CUT) SHOT.bakery(10.6 + t);   // 法棍 11.3 递出、12.0 接住（旧片时间）
  else SHOT.park(16 + (t - CUT));       // 静止大全景，人物从左入画
  return {
    off: registration(t, { shot: t < CUT ? 2 : 3, kicks: [[1.4, 8], [CUT, 12]], scale: u }),
    ...plates(t, W, [{ plate: 2, at: CUT }]),
    sheet: t < CUT ? 7.4 : 11.1,         // 换镜 = 换一张纸
  };
};

const D2: React.FC = () => <RisoPrint draw={draw} />;
export default D2;
