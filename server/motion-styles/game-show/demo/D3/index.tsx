// 示范 D3（讲解类数据 + 收尾，4 小节 = 6.4 秒）：
// 前 2 小节：蓝色条纹布景，柱子每拍长一根、计数器跳到目标，最后一拍判定字；
// 第 2 小节线硬切到藏青放射：成绩单打字机逐行打出，最后一拍盖星形评级章。
import React from "react";
import {
  GameStage, GameSet, BarChart, Counter, Judge, ReportCard, Contestant, Banner,
  useStage, useT, GRID, countTo, fmt, type Punch, K,
} from "../../kit/game-show";

const G = GRID;

const D3: React.FC = () => {
  const t = useT();
  const s = useStage();
  const cut = G.at(2);
  const barsAt = [G.at(0, 1), G.at(0, 2), G.at(0, 3), G.at(1, 0), G.at(1, 1)];
  const slam = G.at(1, 3);
  const gradeAt = G.at(3, 3);
  const punches: Punch[] = [...barsAt.map((b) => [b, 0.012] as Punch), [slam, 0.04], [gradeAt, 0.05]];
  const days = ["一", "二", "三", "四", "五"];
  const vals = [0.35, 0.5, 0.42, 0.72, 1];
  const cols = [K.yellow, K.pink, K.green, K.sky, K.red];
  if (t < cut) {
    return (
      <GameStage punches={punches}>
        <GameSet set="ocean" />
        <Banner year="WEEK 3" name="跑步打卡" sub="五天一共跑了多少步" color={K.purple} t0={0} t1={cut} />
        <BarChart
          x={s.portrait ? s.cx : s.W * 0.42}
          y={s.floorY - 30}
          maxH={s.portrait ? 520 : 420}
          barW={s.portrait ? 120 : 130}
          gap={s.portrait ? 40 : 60}
          items={days.map((d, i) => ({ label: `周${d}`, value: vals[i], color: cols[i], t0: barsAt[i] }))}
          valueText={(v) => `${Math.round(v * 18)}k`}
        />
        <Counter label="总步数" value={fmt(countTo(t, barsAt[0], slam, 0, 54000, 6))} x={s.portrait ? s.cx : s.W * 0.8} y={s.portrait ? s.H * 0.22 : s.H * 0.18} />
        <Contestant body="tang" head="bolt" x={s.portrait ? s.W * 0.8 : s.W * 0.83} y={s.floorY + 10} scale={0.75} hop={20} hits={barsAt} shouts={[slam]} />
        <Judge word="新纪录！" t0={slam} color={K.yellow} dur={0.8} />
      </GameStage>
    );
  }
  const l0 = G.at(2, 1);
  return (
    <GameStage cuts={[cut]} punches={punches}>
      <GameSet set="night" floor={false} />
      {(["mint", "coral", "sea", "honey", "violet", "rose", "tang", "pearl"] as const).map((b, i) => (
        <Contestant key={b} body={b} head={(["ball", "heart", "q", "sprout", "moon", "brush", "bolt", "cloud"] as const)[i]} x={s.W * (0.08 + i * 0.12)} y={s.H * 1.02} scale={0.46} hop={12} phase={i % 2 ? 0.5 : 0} shouts={[gradeAt]} />
      ))}
      <ReportCard
        title="第三周 · 成绩单"
        lines={["跑了五天，一天比一天多", "周五一口气跑满 18k", "下周目标：六天打卡"]}
        lineAt={[l0, l0 + G.B * 2, l0 + G.B * 4]}
        grade="A+"
        gradeAt={gradeAt}
        t0={cut}
        x={s.cx}
        y={s.H * 0.42}
        scale={Math.min(1, (s.W * 0.92) / 1520)}
      />
    </GameStage>
  );
};
export default D3;
