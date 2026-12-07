// 示范 D1（讲解类）：“新手的一天”第一关。开场直接在蜡笔关里、口令词正在砸下 → 缩回电视、盖 OK 章、灯牌逐字点亮
// → 主持人拍表冠 → 推进电视进入水墨关。
import React from "react";
import { Freeze, Sequence } from "remotion";
import { MicroShot, HomeStage, stageCam, useT, seg, TAU, beatOf } from "../../kit/microgame";
import { CoffeeGame, CarryGame } from "./games";

const STAGE_DUR = 65 / 30;
const StageAfterCoffee: React.FC = () => {
  const { t, fps } = useT();
  const cam = stageCam(t, STAGE_DUR, { inDur: 0.33, outDur: 0.25 });
  const pushing = t > STAGE_DUR - 0.25;
  const slapAt = STAGE_DUR - 0.5;
  const slap = t >= slapAt - 0.25 && t < slapAt + 0.15;
  const beat = Math.floor(beatOf(120, t + 2.5));
  return (
    <HomeStage
      cam={cam}
      screen={pushing ? <Freeze frame={0}><CarryGame /></Freeze> : <Freeze frame={73 - 1}><CoffeeGame dur={2.45} /></Freeze>}
      lives={3} stage={2} marquee="新手的一天" title={seg(t, 0.05, 0.75)}
      host={slap ? { pose: "slap", face: "shout", press: t >= slapAt ? 1 : 0, hand: (beat * TAU) / 12 } : { pose: "present", face: "grin", hand: (beat * TAU) / 12 }}
      stamp={!pushing && t > 0.2 ? { ok: true, lt: t - 0.2 } : null}
    />
  );
};

const D1: React.FC = () => (
  <MicroShot>
    <Sequence durationInFrames={73}><CoffeeGame dur={2.45} /></Sequence>
    <Sequence from={73} durationInFrames={65}><StageAfterCoffee /></Sequence>
    <Sequence from={138} durationInFrames={42}><CarryGame /></Sequence>
  </MicroShot>
);
export default D1;
