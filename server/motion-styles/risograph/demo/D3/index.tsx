// D3 · 叠印转场：低机位的鸽群炸开（跳版），粉色圆从画面里长大吞没一切（下面的蓝都变紫），
// 再缩成河上的太阳；他在河边停下，三块版慢慢漂开，最后"咔"地套准。
import React from "react";
import { RisoPrint, registration, plates, DrawCtx, over, g, inkA, lerp, seg, ei, eio, ss } from "../../kit/risograph";
import { SHOT } from "../D1/shots";
import { RIVER } from "../D1/world";

const GROW = 1.5, SWAP = 2.1, STOP = 3.6, SNAP = 5.3;
const draw = ({ t, u }: DrawCtx) => {
  let water = null;
  if (t < SWAP) {
    SHOT.pigeons(19.8 + t);                               // 鸽群 0.2 s 起飞（旧片 20.0）
    if (t >= GROW) {
      const r = lerp(20, 2300, ei(seg(t, GROW, SWAP)));
      over(() => { g.beginPath(); g.arc(1180, 700, r, 0, 7); g.fillStyle = inkA([0, 0, 1]); g.fill(); });
    }
  } else {
    if (t < STOP) SHOT.riverRide(24.6 + (t - SWAP) * 0.93);
    else SHOT.stop(26 + (t - STOP));
    if (t < SWAP + 0.9) {
      const k = eio(seg(t, SWAP, SWAP + 0.9));
      const r = lerp(2300, 330, k), cx = lerp(960, 1000, k), cy = lerp(540, 500, k);
      over(() => { g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fillStyle = inkA([0, 0, 1]); g.fill(); });
    }
    const br = t >= STOP && t < SNAP ? ss(seg(t, STOP + 0.05, SNAP - 0.1)) : 0;
    water = { y: RIVER.horizon * u, b: RIVER.quay * u, amp: 6 + br * 12, t, sep: 0.3 + br * 1.4, refl: 0.6 };
  }
  return {
    off: registration(t, { shot: t < SWAP ? 5 : 6, kicks: [[0.2, 14], [GROW, 12]], drift: { from: STOP, snap: SNAP }, scale: u }),
    ...plates(t, 1920, []),
    sheet: t < SWAP ? 18.5 : 22.2,
    water,
  };
};

const D3: React.FC = () => <RisoPrint draw={draw} />;
export default D3;
