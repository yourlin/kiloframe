// 示范 D3（宣传类）：一页涂色画讲"周末图书馆开门"——窗户涂亮，手写标题和时间，最后拉出成桌上的一本书。
import React from "react";
import {
  CrayonPage, Layer, Grass, ChildHouse, Kid, FaceBall, HandText, CrayonArrow, RoundTree, BookOnDesk,
  useShotTime, alt2, K,
} from "../../kit/crayon-book";

export default function D3() {
  const T = useShotTime();
  const page = (
    <CrayonPage id="d3" vignette={1 - T.p(3.9, 5.6)}>
      <Layer boil={0.6}>
        <Grass x0={-40} x1={1960} y={930} bottom={1120} tufts={10} flowers={5} />
        <ChildHouse x={540} y={950} sc={0.72} wall={K.sky} roof={K.violet} windowLit={T.d(0.5, 1.6)} />
        <RoundTree x={1790} y={950} sc={0.68} fruit={K.orange} />
      </Layer>
      <Layer>
        <FaceBall x={250} y={200} r={100} rays look={[0.6, 0.4]} mouth="grin" fillDraw={T.d(0, 0.8)} lineDraw={T.d(0, 0.5)} />
        <HandText text="周末来图书馆" x={1060} y={300} size={100} weight={900} reveal={T.d(0.9, 2.1)} seed={5} />
        <HandText text="周六 · 周日  9:00 开门" x={1080} y={420} size={56} weight={700} col={K.red} reveal={T.d(2.1, 2.9)} seed={8} />
        <CrayonArrow from={[1180, 470]} to={[1010, 700]} bend={-0.2} draw={T.d(2.8, 3.4)} col={K.red} />
        <Kid x={1420} y={950} h={300} pose="wave" alt={alt2(T.t12, 0.42) as 0 | 1} hairStyle="pigtails" hair={K.orange} outfit={K.green} clip={null} face={{ mouth: "grin" }} />
      </Layer>
    </CrayonPage>
  );
  return (
    <BookOnDesk zoom={T.p(3.9, 5.6)} left={<CrayonPage id="d3l" vignette={0} />}>
      {page}
    </BookOnDesk>
  );
}
