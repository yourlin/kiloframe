// 示范 D2（讲解类，4 小节 = 6.4 秒）：1 小节关卡卡 → 小节线硬切白闪 → 3 小节玩法。
// 玩法是"对答"：领队每拍前两拍喊，面团在后两拍被揉（星爆 + 挤压），最后一拍重击 + 判定字。
import React from "react";
import {
  GameStage, GameSet, Table, LevelCard, Banner, Burst, Judge, Contestant, Bean, Human, GText,
  useStage, useT, grid, hitSq, nearestIn, beats, type Punch, K, SETS,
} from "../../kit/game-show";

const G = grid(150);
const P = grid(150, G.at(1)); // 玩法从第 1 小节开始

const Dough: React.FC<{ x: number; y: number; hits: number[] }> = ({ x, y, hits }) => {
  const t = useT();
  const sq = hitSq(t, nearestIn(hits, t, 0, 0.35), 0.35);
  return (
    <g transform={`translate(${x} ${y}) scale(${1 / Math.sqrt(sq)} ${sq})`}>
      <ellipse cx={14} cy={-56} rx={150} ry={70} fill={K.ol} opacity={1} />
      <ellipse cx={0} cy={-66} rx={150} ry={70} fill={K.cream} stroke={K.ol} strokeWidth={8} />
      <path d="M -60 -90 Q -20 -110 30 -96" fill="none" stroke={K.ol} strokeWidth={6} strokeLinecap="round" />
    </g>
  );
};

const D2: React.FC = () => {
  const t = useT();
  const s = useStage();
  const calls = [...beats(P, 0, 0, 2), ...beats(P, 1, 0, 2)];
  const kneads = [...beats(P, 0, 2, 2), ...beats(P, 1, 2, 2), ...beats(P, 2, 0, 3, 0.5)];
  const slam = P.at(2, 3);
  const punches: Punch[] = [...kneads.map((k) => [k, 0.02] as Punch), [slam, 0.05]];
  const doughX = s.portrait ? s.cx : s.W * 0.56;
  const doughY = s.floorY - 110;
  if (t < G.at(1)) {
    return (
      <GameStage>
        <LevelCard
          num="GAME 1"
          name="揉面打卡"
          tag="STEP 1"
          set="tangerine"
          t0={0}
          t1={G.at(1)}
          grid={G}
          icon={
            <g transform="scale(1.1)">
              <Bean body="snow" head="sprout" y={90} />
            </g>
          }
        />
      </GameStage>
    );
  }
  return (
    <GameStage cuts={[G.at(1)]} punches={punches}>
      <GameSet set="tangerine" scroll={0} />
      <Table x={doughX} y={s.floorY - 70} w={s.portrait ? 760 : 880} />
      <Human shirt="#6C8EF5" glasses x={s.W * 0.2} y={s.H + 30} scale={s.portrait ? 0.8 : 0.95} open={nearestIn(calls, t, 0.02, 0.24) !== null} sweat={t > P.at(2)} />
      <Dough x={doughX} y={doughY} hits={[...kneads, slam]} />
      {[...kneads, slam].map((k, i) => (
        <Burst key={i} x={doughX} y={doughY - 150} t0={k} color={k === slam ? K.yellow : K.white} size={k === slam ? 1.5 : 0.7} />
      ))}
      <Contestant body="sea" head="ball" ball={K.yellow} name="教练" x={s.portrait ? s.W * 0.8 : s.W * 0.86} y={s.floorY + 20} scale={0.8} hop={16} shouts={calls} grid={P} />
      <Banner year="STEP 1" name="揉面" sub="揉到面团表面光滑、不粘手" color={SETS.ocean.bg} t0={P.at(0)} t1={P.at(3)} />
      {calls.map((c, i) =>
        t >= c && t < c + 0.24 ? (
          <GText key={i} text="嘿！" x={s.portrait ? s.W * 0.8 : s.W * 0.86} y={s.floorY - 200} size={64} fill={K.yellow} />
        ) : null,
      )}
      <Judge word="Perfect!" t0={slam} color={K.pink} dur={0.8} />
    </GameStage>
  );
};
export default D2;
