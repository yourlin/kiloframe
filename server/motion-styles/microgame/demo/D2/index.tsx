// 示范 D2（讲解类）：失败要“演”出来。水墨关托着的一碗水泼开 → 缩回电视盖 ✗、头盔裂开掉下、主持人捂脸
// → 推进电视进入琥珀终端关（口令词砸下后缩成角标，进度条按拍走）。
import React from "react";
import { Freeze, Sequence } from "remotion";
import { MicroShot, HomeStage, stageCam, useT, seg, TAU, beatOf } from "../../kit/microgame";
import { CarryGame, ConnectGame } from "../D1/games";

const STAGE_DUR = 43 / 30;
const StageAfterSpill: React.FC = () => {
  const { t, fps } = useT();
  const cam = stageCam(t, STAGE_DUR, { inDur: 0.33, outDur: 0.25 });
  const pushing = t > STAGE_DUR - 0.25;
  const beat = Math.floor(beatOf(120, t + 5));
  const facepalm = t >= 0.05 && t < 0.9;
  const slapAt = STAGE_DUR - 0.45, slap = t >= slapAt - 0.2 && t < slapAt + 0.15;
  return (
    <HomeStage
      cam={cam}
      screen={pushing ? <Freeze frame={0}><ConnectGame /></Freeze> : <Freeze frame={Math.round(3.0 * fps) - 1}><CarryGame /></Freeze>}
      lives={2} crack={t > 0.15 && t < 1.0 ? [2, seg(t, 0.15, 1.0)] : null} stage={3} marquee="新手的一天"
      host={slap ? { pose: "slap", face: "shout", press: t >= slapAt ? 1 : 0, hand: (beat * TAU) / 12 } : facepalm ? { pose: "facepalm", face: "facepalm", hand: (beat * TAU) / 12 } : { pose: "present", face: "grin", hand: (beat * TAU) / 12 }}
      stamp={!pushing && t > 0.12 ? { ok: false, lt: t - 0.12 } : null}
    />
  );
};

const D2: React.FC = () => (
  <MicroShot>
    {/* 水墨关的后半段（关内 1.4～3.0 秒）：from 取负数让关内时间接上 */}
    <Sequence from={-42} durationInFrames={89}><CarryGame /></Sequence>
    <Sequence from={47} durationInFrames={43}><StageAfterSpill /></Sequence>
    <Sequence from={90} durationInFrames={90}><ConnectGame /></Sequence>
  </MicroShot>
);
export default D2;
