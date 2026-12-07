// D1 实验室对白：中景双人（紧张搭档走进来说个不停，天才眼皮抽动）→ 硬切天才特写，预备动作后举起遥控器、按下
import React from "react";
import {
  ToonShot, ToonCanvas, cam, lab, genius, sidekick, geniusPose, sidekickPose,
  walk, legsWalk, seg, ss, lerp, q, Line,
} from "../../kit/scifi-toon";

const LINES: Line[] = [
  { from: 0.45, to: 3.15, who: "side" },
  { from: 4.5, to: 5.3, who: "genius" },
];

const draw = (t: number) => {
  const tq = q(t);
  if (t < 3.3) {
    // 中景双人：极慢的横移
    cam(lerp(990, 970, seg(t, 0, 3.3)), 560, 1.28);
    lab(t, { potDrops: 1 });
    const twitch = [0.7, 2.3].find((a) => t >= a && t < a + 0.45);
    genius(geniusPose(t, { holdR: "mug", armR: { h: [40, 100], bend: 44 }, look: [0.1, 0.45], twitch: twitch ? t - twitch : 0, lid: 0.5 }, LINES, "genius"));
    const walking = tq < 0.55;
    const [lL, lR] = legsWalk(tq, walking);
    sidekick(sidekickPose(t, {
      x: walk(tq, 0, 0.55, 380, 760), legL: lL, legR: lR, look: [0.6, -0.5], lean: walking ? 0.08 : 0,
      armR: walking ? { h: [30, 80], bend: 10 } : { h: [-40, 70 + Math.sin(tq * 9) * 6], bend: 20 },
      armL: walking ? { h: [-30, 80], bend: -10 } : { h: [40, 70 - Math.sin(tq * 9) * 6], bend: -20 },
    }, LINES, "side"));
  } else {
    // 硬切特写：先微沉（预备），再抬起遥控器，按下
    cam(1175, 470, 1.95);
    lab(t, { potDrops: 1 });
    const raise = 4.4, press = 5.55;
    const up = ss(seg(tq, raise + 0.08, raise + 0.4)), dip = Math.sin(seg(tq, raise - 0.05, raise + 0.12) * Math.PI);
    genius(geniusPose(t, {
      holdR: "remote", armR: { h: [lerp(30, 95, up), lerp(170 + dip * 10, -30, up)], bend: 40, ra: 0.1 },
      look: [-0.2, 0.1], lid: 0.5, press: tq >= press && tq < press + 0.2 ? 1 : 0,
      holdL: "mug", armL: { h: [-10, 120], bend: -30 }, bob: dip * 6,
    }, LINES, "genius"));
  }
};

const D1: React.FC = () => (
  <ToonShot>
    <ToonCanvas draw={draw} />
  </ToonShot>
);
export default D1;
