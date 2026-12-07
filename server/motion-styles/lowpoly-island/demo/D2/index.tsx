// 示范 2（讲解类）：一件事是怎么一步步“长”出来的。
// 前半（0–3.1 s）全岛转台：最后几块地在半拍上升起，中心礁石冲出水面（最大的水花），树一棵棵“啵”地长出。
// 拍点上硬切到近景（3.1–6 s）：两栋房子的楼层和屋顶按十六分音符一件件落下、压扁、回弹，烟囱跟着屋顶冒出来。
import React from "react";
import { useVideoConfig } from "remotion";
import {
  BEAT, camKeys, growOrder, House, isoCam, IslandShot, IslandStage, Mill, placeAt, Plinth, S16, schedule, sky, Tree,
  turntable, useIslandTime, village, withTimes,
} from "../../kit/lowpoly-island";

const V = village(0);
const CUT = 5 * BEAT; // 3.125 s
// 前半：大部分地已经在了，最后 8 块每半拍一块，中心礁石在第 1 拍
const order = growOrder(V.cells.filter((c) => !(c.q === 0 && c.r === 0)), [3, -1], 0);
const late = order.slice(-8);
const lateT = schedule([[1.5 * BEAT, BEAT / 2, 8]]);
const CELLS_A = [
  ...order.slice(0, -8),
  ...withTimes(late, lateT),
  { ...V.cells.find((c) => c.q === 0 && c.r === 0)!, at: BEAT },
];
const treeT = (i: number) => 3 * BEAT + Math.floor(i / 2) * (BEAT / 2);
// 近景：第 0、1 号房子（第 2 圈 0° 和 30° 两格），从 3.4 s 起每十六分音符落一件
const HS = V.houses.slice(0, 2);
const houseAt = [CUT + 0.3, CUT + 0.3 + 3 * S16];

const D2: React.FC = () => {
  const T = useIslandTime();
  const { width: W, height: H } = useVideoConfig();
  const a = T.t < CUT;
  const mid: [number, number, number] = [(HS[0].pos[0] + HS[1].pos[0]) / 2, 1.2, (HS[0].pos[2] + HS[1].pos[2]) / 2];
  const cam = a
    ? turntable(placeAt(isoCam({ az: 74, el: 34, fh: 12.4 }), [0, 0.6, 0], 0.32, -0.28, W, H), 4.5, T.t)
    : camKeys(T.t, [
        [CUT, placeAt(isoCam({ az: 112, el: 26, fh: 5.6 }), mid, 0, -0.25, W, H)],
        [6, placeAt(isoCam({ az: 122, el: 26, fh: 5.3 }), mid, 0, -0.2, W, H)],
      ], (u) => u);
  const s = a ? sky("noon", { az: 74 + 115 }) : sky("day", { az: 117 + 110 });
  return (
    <IslandShot>
      <IslandStage cam={cam} sky={s} cells={a ? CELLS_A : V.cells}>
        {V.trees.map((tr, i) => (
          <Tree key={i} pos={tr.pos} kind={tr.kind} seed={tr.seed} scale={0.95 + (tr.seed % 3) * 0.08} at={a ? treeT(i) : undefined} />
        ))}
        <Plinth pos={V.center} at={a ? BEAT + 0.3 : undefined} />
        {a ? null : (
          <>
            {HS.map((h, i) => (
              <House key={i} pos={h.pos} rotY={h.rotY} floors={i === 0 ? 2 : 1} idx={h.idx} at={houseAt[i]} chimney />
            ))}
            <Mill pos={V.mill.pos} rotY={V.mill.rotY} spinFrom={0} />
          </>
        )}
      </IslandStage>
    </IslandShot>
  );
};
export default D2;
