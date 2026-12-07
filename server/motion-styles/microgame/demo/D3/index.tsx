// 示范 D3（宣传类）：新应用上线。孔版关“接住！”→ 舞台盖 OK 章 → 大红按钮极近特写（手套砸下、60% 白闪）
// → 老虎机三列滚过前几关的画面，一拍停一列：加 / 速 / ！
import React from "react";
import { Freeze, Sequence } from "remotion";
import { MicroShot, HomeStage, ButtonInsert, SlotReels, Flash, stageCam, useT, seg, P } from "../../kit/microgame";
import { CatchGame, CoffeeGame, CarryGame } from "../D1/games";

const StageAfterCatch: React.FC = () => {
  const { t, fps } = useT();
  return (
    <HomeStage cam={stageCam(t, 0.6, { inDur: 0.33, toTV: false })}
      screen={<Freeze frame={Math.round(2.4 * fps) - 1}><CatchGame /></Freeze>}
      lives={2} stage={5} marquee="上线倒计时" host={{ pose: "point", face: "sly" }}
      stamp={t > 0.2 ? { ok: true, lt: t - 0.2 } : null} />
  );
};
const Insert: React.FC = () => { const { t } = useT(); return <ButtonInsert t={t} hit={0.25} text="按下！" />; };
const Reels: React.FC = () => {
  const { t, fps } = useT();
  const items = [
    <Freeze key="a" frame={Math.round(2.5 * fps) - 1}><CoffeeGame /></Freeze>,
    <Freeze key="b" frame={Math.round(3.0 * fps) - 1}><CarryGame /></Freeze>,
    <Freeze key="c" frame={Math.round(2.4 * fps) - 1}><CatchGame /></Freeze>,
  ];
  return (
    <>
      <SlotReels t={t} items={items} stops={[0.5, 0.9, 1.3]} labels={["加", "速", "！"]} colors={[P.gold, P.mag, P.cyan]} />
      <Flash level={seg(t, 1.8, 2.0) * 0.9} />
    </>
  );
};

const D3: React.FC = () => (
  <MicroShot>
    <Sequence durationInFrames={72}><CatchGame /></Sequence>
    <Sequence from={72} durationInFrames={18}><StageAfterCatch /></Sequence>
    <Sequence from={90} durationInFrames={30}><Insert /></Sequence>
    <Sequence from={120} durationInFrames={60}><Reels /></Sequence>
  </MicroShot>
);
export default D3;
