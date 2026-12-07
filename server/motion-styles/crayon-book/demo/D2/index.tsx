// 示范 D2（故事类，招牌手法）：梯子一格一格画出来，小女孩爬上屋顶；水彩刷过整片天空，白蜡星星显形。
import React from "react";
import {
  CrayonPage, Layer, Wash, Grass, ChildHouse, FaceBall, Kid, Sheep, WaxStars, Ladder,
  useShotTime, camPath, alt2, BoilScale,
} from "../../kit/crayon-book";

export default function D2() {
  const T = useShotTime();
  const cam = camPath(T.t, [
    [0, { x: 1640, y: 1330, s: 1.2 }],
    [2.6, { x: 1640, y: 1130, s: 1.2 }],
    [3.4, { x: 1600, y: 900, s: 0.62 }],
  ]);
  const rungs = T.d(0.2, 2.2) * 8;
  const onRoof = T.t12 >= 2.4;
  // 爬梯子：每一格换一张画（两张关键画交替），不做中间帧
  const climbY = 1640 - Math.min(7, Math.floor(rungs)) * 44;
  return (
    <CrayonPage camera={cam}>
      {/* 水彩在最下面：上面的蜡笔都防染，白蜡星星在水彩里显形 */}
      <Wash
        bands={[
          { y0: -120, y1: 640, from: 3.0, to: 4.4, dir: 1, seed: 1 },
          { y0: 540, y1: 1090, from: 3.7, to: 5.1, dir: -1, seed: 2 },
          { y0: 990, y1: 1655, from: 4.4, to: 5.8, dir: 1, seed: 3 },
        ]}
      />
      <Layer boil={0.6}>
        <WaxStars x={40} y={30} w={3120} h={1150} n={160} avoid={[[2450, 560, 320], [830, 900, 1160, 900]]} />
        <Grass x0={-60} x1={3260} y={1618} bottom={1860} />
        <ChildHouse x={1100} y={1640} windowLit={1} />
        <Ladder x={1792} y={1640} h={348} rungs={rungs} rail={T.d(0, 0.4)} />
      </Layer>
      <BoilScale amp={T.t > 5.6 ? 0.5 : 1}>
        <Layer>
          <FaceBall x={2450} y={560} r={240} look={[-0.6, 0.7]} lids={T.t12 > 5 ? 0.6 : 0.2} mouth="smile" />
          <Sheep x={1420} y={1022} sc={1.1} />
          {onRoof ? (
            <Kid x={1660} y={1016} h={250} pose="armsUp" alt={alt2(T.t12, 0.5) as 0 | 1} outfit="#f0a8b8" face={{ look: [0.5, -0.6], mouth: "o" }} />
          ) : (
            <Kid x={1792} y={climbY} h={250} pose="armsUp" alt={(Math.floor(rungs) % 2) as 0 | 1} outfit="#f0a8b8" face={{ look: [0, -1] }} />
          )}
        </Layer>
      </BoilScale>
    </CrayonPage>
  );
}
