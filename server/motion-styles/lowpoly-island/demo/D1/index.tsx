// 示范 1（宣传类片头）：只有一只浮标的空海，片名逐字从水线下升起；第一块沙地在拍点上冲出水面，接着第二、三块。
// 天色从黎明走向早晨，相机近景（fh 7.5）慢慢拉远并转台。
import React from "react";
import { useVideoConfig } from "remotion";
import {
  BEAT, Buoy, camKeys, growOrder, hex2w, isoCam, IslandShot, placeAt, IslandStage, IslandTitle, schedule, skyKeys, sunSide,
  useIslandTime, village, withTimes,
} from "../../kit/lowpoly-island";

const V = village(0);
const FIRST: [number, number] = [3, -1];
const [fx, fz] = hex2w(...FIRST);
const BUOY: [number, number] = [fx + 2.6, fz + 1.9];
// 第一块在第 6 拍（3.75 s）落定，然后每两拍、每拍一块
const order = growOrder(V.cells, FIRST, 0);
const times = schedule([[6 * BEAT, 2 * BEAT, 2], [9 * BEAT, BEAT, 3]]);
const CELLS = withTimes(order.slice(0, times.length), times);

const D1: React.FC = () => {
  const T = useIslandTime();
  const { width: W, height: H } = useVideoConfig();
  // 浮标放在右下角，画面留空：什么都没有，第一块地才是事件
  const cam = camKeys(T.t, [
    [0, placeAt(isoCam({ az: 28, el: 28, fh: 5.4, hz: [0.1, 0.52] }), [BUOY[0], 0.3, BUOY[1]], 0.6, -0.72, W, H)],
    [3.4, placeAt(isoCam({ az: 33, el: 28.5, fh: 5.9, hz: [0.1, 0.52] }), [BUOY[0], 0.3, BUOY[1]], 0.62, -0.74, W, H)],
    [6, placeAt(isoCam({ az: 40, el: 29.5, fh: 6.8 }), [fx, 0.4, fz], 0.62, -0.42, W, H)],
  ]);
  // 太阳放在相机侧面：低太阳在目标背后时，三角面片的海面会一片反光
  const sky = sunSide(skyKeys(T.t, [[0, "dawn"], [6, "morning"]]), cam.az, 115);
  return (
    <IslandShot>
      <IslandStage cam={cam} sky={sky} cells={CELLS}>
        <Buoy x={BUOY[0]} z={BUOY[1]} bells={[0.25, 2.9, 6 * BEAT]} />
      </IslandStage>
      <IslandTitle text="会长大的岛" sub="一块地，一个音符" at={0.5} out={3.2} />
    </IslandShot>
  );
};
export default D1;
