// 示范 D1（6 秒）：冷开场钥匙孔 → 沿 30° 斜线劈开 → 红底斜线网格长出、三段字幕沿网格线滑入落在拍点
// → 重音硬切：纸色底大红斜带，特工跑进来、急停、回头、冲出画面。
import React from "react";
import {
  SpyShot, Camera, DiagonalGrid, gridBY, CutLine, layoutLine, landAt, Keyhole, DiagonalSplit, Slash, Floor, Agent,
  POSE, runPose, C, EASE, seg, mix, tempo, twos, useShotTime, useStage,
} from "../../kit/spy-titles";

const TM = tempo(132);
const HIT = { split: TM.B(1, 3), words: [TM.B(2, 1), TM.B(2, 2), TM.B(2, 3)], cut: TM.B(3, 1) };
const RUN = { in: TM.B(3, 1), skid: TM.B(3, 4), look: TM.B(4, 1), dash: TM.B(4, 2) + 0.1 };

const Opening: React.FC<{ t: number }> = ({ t }) => {
  const { W, H, u } = useStage();
  const kx = W / 2, ky = H * 0.4, cy = ky + 90 * u;
  const grow = EASE.back(seg(twos(t), 0.08, 0.5));
  // [字, 字号, 网格 B 族第几条线, 落点 x, 从哪边滑进来]
  const words: [string, number, number, number, number][] = [
    ["A", 170, -3, W * 0.27, 1],
    ["STUDIO", 340, -1, W * 0.34, 1],
    ["PICTURE", 340, 1, W * 0.47, -1],
  ];
  // 字幕落定后镜头慢慢推进（一拍一）
  const push = 1 + 0.18 * EASE.inOut(seg(t, HIT.words[2] + 0.1, HIT.cut));
  return (
    <>
      <Camera cx={W * 0.5 + (push - 1) * W * 0.6} cy={H / 2} s={push}>
      <DiagonalGrid prog={seg(t, HIT.split, HIT.split + TM.beat * 2.2)} cx={kx} cy={cy} col={C.ink} dA={170 * u} dB={150 * u} />
      {words.map(([w, size, j, x, from], i) => {
        const tl = HIT.words[i];
        if (t < tl - 0.22) return null;
        const p = landAt(t, tl);
        const L = layoutLine(w, size * u);
        const x1 = x + from * (1 - p) * 1400 * u;
        return <CutLine key={w} text={w} layout={L} x={x1} y={gridBY(j, x1 + L.width / 2, kx, cy, 150 * u) + 8 * u + size * u * 0.37} size={size * u} col={C.paper} seed={80 + i * 7} jit={0.8} />;
      })}
      </Camera>
      <DiagonalSplit p={seg(t, HIT.split, HIT.split + 0.32)} cx={kx} cy={ky + 40 * u} dist={1300 * u}>
        <rect x={-100} y={-100} width={W + 200} height={H + 200} fill={C.ink} />
        <Keyhole x={kx} y={ky} h={560 * u} grow={grow} />
      </DiagonalSplit>
    </>
  );
};

const Intro: React.FC<{ t: number }> = ({ t }) => {
  const { W, H, u } = useStage();
  const t2 = twos(t);
  const floor = H * 1.02;
  let x = 0, pose = runPose(0);
  const step = TM.beat * 2;
  if (t2 < RUN.skid) { x = mix(-250 * u, W * 0.68, seg(t2, RUN.in, RUN.skid)); pose = runPose((((t2 - RUN.in) / step) * 1.5) % 1); }
  else if (t2 < RUN.look) { x = mix(W * 0.68, W * 0.72, EASE.out(seg(t2, RUN.skid, RUN.look))); pose = POSE.skid; }
  else if (t2 < RUN.dash) { x = W * 0.72; pose = POSE.overShoulder; }
  else { x = mix(W * 0.72, W * 1.4, EASE.in(seg(t2, RUN.dash, RUN.dash + 0.4))); pose = runPose((((t2 - RUN.dash) / step) * 1.5) % 1); }
  // 镜头一拍一：慢慢推近
  const s = mix(1, 1.12, EASE.inOut(seg(t, RUN.in, RUN.dash)));
  return (
    <Camera cx={W / 2} cy={H / 2} s={s}>
      <Slash x={W * 0.8} cy={H / 2} w={260 * u} col={C.hot} />
      <Floor y={floor} col={C.ink} x0={-200} x1={W + 200} />
      <Agent x={x} y={floor + 4 * u} s={1.3 * u} pose={pose} />
    </Camera>
  );
};

const D1: React.FC = () => {
  const { t } = useShotTime();
  const intro = t >= HIT.cut;
  return (
    <SpyShot ground={intro ? C.paper : C.hot}>
      {intro ? <Intro t={t} /> : <Opening t={t} />}
    </SpyShot>
  );
};
export default D1;
