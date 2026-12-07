// 示范 D1（宣传类片头，4 小节 = 6.4 秒）：黄色放射布景上，标题逐字弹出，
// 参赛选手每半拍掉进来一个，第 4 小节全员举手喊 1-2-3-4，每拍一次镜头冲击。
import React from "react";
import {
  GameStage, GameSet, Chars, GText, Contestant, useStage, useT, GRID, E, seg,
  type Punch, type BodyName, type HeadMark, K, FONT,
} from "../../kit/game-show";

const G = GRID;
const CAST: { body: BodyName; head: HeadMark; name: string }[] = [
  { body: "coral", head: "ball", name: "小面" },
  { body: "sea", head: "heart", name: "糖霜" },
  { body: "honey", head: "sprout", name: "蛋挞" },
  { body: "violet", head: "q", name: "可颂" },
  { body: "mint", head: "beret", name: "抹茶" },
  { body: "rose", head: "brush", name: "马卡龙" },
  { body: "pearl", head: "moon", name: "奶油" },
];

const D1: React.FC = () => {
  const t = useT();
  const s = useStage();
  const counting = t >= G.at(3);
  const counts = [0, 1, 2, 3].map((i) => G.at(3, i));
  const punches: Punch[] = [[G.at(0), 0.03], ...counts.map((c) => [c, 0.025] as Punch)];
  const n = CAST.length;
  const span = s.W * (s.portrait ? 0.84 : 0.78);
  const titleOp = counting ? 1 - seg(t, G.at(3), G.at(3) + 0.12) : 1;
  return (
    <GameStage punches={punches}>
      <GameSet set="sun" dotsOver floor={false} />
      <g opacity={titleOp}>
        <Chars text="周末烘焙大赛" x={s.cx} y={s.H * (s.portrait ? 0.3 : 0.31)} size={s.portrait ? 150 : 190} sw={26} ls={6} t0={G.at(0)} hopFrom={G.at(0, 3)} />
        <Chars text="BAKE-OFF · ROUND 1 → 3" x={s.cx} y={s.H * (s.portrait ? 0.37 : 0.42)} size={s.portrait ? 46 : 60} fill={K.ol} stroke="none" family={FONT.round} stagger={0.015} d={0.25} from={30} t0={G.at(0, 1)} />
      </g>
      {CAST.map((c, i) => (
        <Contestant
          key={i}
          // nosemgrep: react-props-spreading -- video-frame SVG/JSX in a render kit: shared shape/style props, not a DOM form
          {...c}
          x={s.cx - span / 2 + (span * i) / (n - 1)}
          y={s.H * (i % 2 ? 0.8 : 0.93)}
          scale={s.portrait ? 0.62 : 0.68}
          enterAt={G.at(0, 2) + (i * G.B) / 2}
          phase={i % 2 ? 0.5 : 0}
          hop={24}
          shouts={counting ? counts : []}
          pose={counting ? { hey: 1, open: G.frac(t) < 0.5 } : {}}
        />
      ))}
      {counts.map((c, i) =>
        t >= c && t < c + G.B ? (
          <g key={i} transform={`translate(${s.cx} ${s.H * 0.36}) rotate(${i % 2 ? 6 : -6}) scale(${E.back(seg(t, c, c + 0.12)) * (1 + 0.15 * Math.exp(-(t - c) * 10))})`}>
            <GText text={String(i + 1)} y={110} size={340} fill={K.red} sw={36} family={FONT.round} />
          </g>
        ) : null,
      )}
    </GameStage>
  );
};
export default D1;
