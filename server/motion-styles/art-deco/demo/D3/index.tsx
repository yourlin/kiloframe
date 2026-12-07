// 示范 D3（讲解 + 宣传）：楼梯井的建筑剖面，镜头一路上升，楼层徽章往上数；停在 30 层徽章上，中缝开门，灯泡招牌一字一拍点亮，全亮后追光。
import React from "react";
import {
  DecoShot, useShotTime, FloorMedallion, GLine, Sunburst, Glow, DoorSplit, BulbSign, buildSign, litSequence,
  TitleBar, DecoFigure, Airbrush, onTwos, seg, eio, ei, lerp, Pt, C,
} from "../../kit/art-deco";

const Stairwell: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => {
  const u = H / 1080;
  const rise = ei(seg(t, 0, 0.6)) * 0.15 + eio(seg(t, 0.3, 2.6)) * 0.85; // 上升：先慢后快再停稳
  const floor = Math.round(lerp(2, 30, rise));
  const move = eio(seg(t, 2.5, 3.4)); // 剖面拉开，徽章移到左上
  const vx = W * 0.13,
    vy = H * 0.57;
  const stepW = W * 0.117,
    stepH = H * 0.055;
  const off = ((rise * 14) % 1) * stepH * 2; // 楼梯一级级往下走 = 镜头在上升
  const flights: React.ReactNode[] = [];
  for (const sd of [-1, 1]) {
    for (let k = 0; k < 3; k++) {
      const pts: Pt[] = [];
      const y0 = vy + sd * (k * stepH * 2.2 + stepH * 0.6) + off * -sd * 0.5;
      for (let i = 0; i < 8; i++) {
        const x = vx + W * 0.08 + i * stepW;
        const y = y0 - sd * i * stepH;
        pts.push([x, y], [x, y - sd * stepH]);
      }
      if (k === 0) {
        const solid: Pt[] = [...pts, [pts[pts.length - 1][0], vy], [pts[0][0], vy]];
        flights.push(<Airbrush key={"s" + sd} pts={solid} base={sd < 0 ? "#2a1e10" : "#1a100a"} dir={-2.3} />);
      }
      flights.push(<GLine key={sd + "-" + k} pts={pts} w={(k === 0 ? 3.6 : 1.8) * u} alpha={k === 0 ? 1 : 0.65} glow={k === 0 ? 0.3 : 0} />);
    }
  }
  const rays = [-0.62, -0.3, 0.3, 0.62].map((a) => <GLine key={a} pts={[[vx, vy], [vx + Math.cos(a) * W, vy + Math.sin(a) * W]]} w={1.4 * u} alpha={0.6} />);
  const mx = lerp(W * 0.09, W * 0.25, move),
    my = lerp(H * 0.68, H * 0.18, move);
  return (
    <g>
      <Glow x={mx} y={my} r={H * 0.6} color="#c98a3a" a={0.32} />
      <g opacity={1 - 0.6 * move}>
        {rays}
        {flights}
      </g>
      {move > 0 && (
        <g opacity={move}>
          <GLine pts={[[W * 0.02, H * 0.25], [W * 0.02, H]]} w={2 * u} />
          <GLine pts={[[W * 0.095, H * 0.25], [W * 0.095, H]]} w={2 * u} />
          <GLine pts={[[W * 0.105, H * 0.35], [W * 0.21, H * 0.35], [W * 0.21, H]]} w={2 * u} />
          <GLine pts={[[W * 0.32, H * 0.78], [W * 0.79, H]]} w={2 * u} />
        </g>
      )}
      <FloorMedallion label={String(floor)} sub={floor >= 30 ? "BALLROOM" : "FLOOR"} cx={mx} cy={my} r={H * lerp(0.135, 0.155, move)} lit={0.6 + 0.4 * seg(t, 2.6, 3)} />
      {t > 2.7 && <DecoFigure x={W * 0.3} y={H * 1.1} s={H * 0.6} walk={onTwos(t) * 1.2} face="closed" hold="letter" turn={1} armR={0.2} />}
    </g>
  );
};

const SignScene: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => {
  const u = H / 1080;
  const text = "GALA NIGHT";
  const sz = H * 0.2;
  const sign = buildSign(text, sz);
  const x0 = (W - sign.width) / 2,
    y0 = H * 0.42 - sign.height / 2;
  const beat = 0.15;
  const times = sign.letters.map((_, i) => 0.45 + i * beat);
  const lit = litSequence(t, times, { chaseFrom: 0.45 + sign.letters.length * beat + 0.15 });
  return (
    <g>
      <Sunburst cx={W / 2} cy={H * 0.42} rays={72} r1={W} mode="wedges" colorA="rgba(201,162,75,.08)" />
      <Glow x={W / 2} y={H * 0.42} r={W * 0.4} color="#ffc45c" a={0.12 + 0.2 * seg(t, 0.45, 2)} sy={0.5} />
      <GLine pts={[[x0 - sz * 0.4, y0 - sz * 0.35], [x0 + sign.width + sz * 0.4, y0 - sz * 0.35]]} w={2.6 * u} double={7 * u} />
      <GLine pts={[[x0 - sz * 0.4, y0 + sign.height + sz * 0.35], [x0 + sign.width + sz * 0.4, y0 + sign.height + sz * 0.35]]} w={2.6 * u} double={7 * u} />
      <BulbSign sign={sign} x={x0} y={y0} lit={lit} />
      <TitleBar text="十二月三十一日 · 午夜开席" cx={W / 2} cy={H * 0.8} size={40 * u} track={8 * u} p={seg(t, 0.5, 1.7)} />
    </g>
  );
};

const D3: React.FC = () => {
  const { t, W, H } = useShotTime();
  return (
    <DecoShot>
      <DoorSplit p={seg(t, 3.5, 4.1)} outgoing={<Stairwell t={Math.min(t, 3.5)} W={W} H={H} />}>
        <SignScene t={t - 3.7} W={W} H={H} />
      </DoorSplit>
    </DecoShot>
  );
};
export default D3;
