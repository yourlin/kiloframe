// 示范 D1（绘本开场，讲解 / 故事类）：白纸上画出房子、手写标题；镜头推向月亮，月亮累得睡不着，数羊——羊每数一下换一张画。
import React from "react";
import {
  CrayonPage, Layer, Grass, RoundTree, ChildHouse, FaceBall, Sheep, WaxStars, HandText,
  useShotTime, camPath, K,
} from "../../kit/crayon-book";

export default function D1() {
  const T = useShotTime();
  // 一大张纸（世界 3200×1800，整页 = s 0.6）：先锁定全页，标题写完后推向月亮
  const cam = camPath(T.t, [
    [0, { x: 1600, y: 860, s: 0.6 }],
    [2.7, { x: 1600, y: 860, s: 0.6 }],
    [4.0, { x: 2120, y: 640, s: 1.05 }],
  ]);
  const count = T.t12 >= 6.2 ? 3 : T.t12 >= 5.6 ? 2 : T.t12 >= 5.0 ? 1 : 0;
  const sheepPos: [number, number][] = [[1420, 1022], [1580, 880], [1760, 1000]];
  return (
    <CrayonPage camera={cam}>
      {/* 背景：线 0.6 倍抖动、涂色不抖 */}
      <Layer boil={0.6}>
        <WaxStars x={40} y={30} w={3120} h={1150} n={110} avoid={[[2450, 560, 330], [50, 120, 900, 300], [830, 900, 1160, 900]]} />
        <Grass x0={-60} x1={3260} y={1618} bottom={1860} lineDraw={T.d(0.2, 1.0)} fillDraw={T.d(0.9, 2.0)} />
        <RoundTree x={530} y={1640} lineDraw={T.d(0.3, 1.2)} fillDraw={T.d(1.0, 2.2)} />
        <ChildHouse x={1100} y={1640} lineDraw={T.d(0.1, 1.5)} fillDraw={T.d(1.1, 2.6)} windowLit={0} />
      </Layer>
      {/* 角色和字：全抖 */}
      <Layer>
        <HandText text="月亮" x={130} y={300} size={170} weight={900} reveal={T.d(0.4, 1.0)} seed={3} />
        <HandText text="睡不着" x={190} y={490} size={170} weight={900} reveal={T.d(1.0, 1.9)} seed={9} />
        <FaceBall
          x={2450} y={560} r={240}
          lineDraw={T.d(2.6, 3.3)} fillDraw={T.d(3.0, 4.0)}
          look={count > 0 ? [-0.7, 0.6] : [0, 0]} lids={0} bags mouth="flat"
        />
        {["1", "2", "3"].map((n, i) =>
          count > i ? <HandText key={n} text={n} x={1400 + i * 150} y={290 + (i === 1 ? 45 : 0)} size={150} weight={900} seed={20 + i} reveal={T.d(5.0 + i * 0.6, 5.2 + i * 0.6)} /> : null,
        )}
        {count > 0 ? <Sheep x={sheepPos[count - 1][0]} y={sheepPos[count - 1][1]} sc={1.1} seed={600 + count} /> : null}
      </Layer>
    </CrayonPage>
  );
}
