// 示范 D1（宣传类）：片头。金点炸开成放射线和阶梯拱，标题牌从中线展开，年份徽章弹出；然后画面沿中缝像门一样打开，露出夜色里的塔楼。
import React from "react";
import {
  DecoShot, useShotTime, Sunburst, ArchFrame, TitleBar, YearBadge, Fan, SpeedLines, Glow, Sparkle, DoorSplit,
  DecoGround, Stars, Skyline, Beam, TowerFacade, DecoFigure, onTwos, eo, ei, eio, seg, lerp, C,
} from "../../kit/art-deco";

const TitleScene: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => {
  const u = H / 1080;
  const cx = W / 2,
    cy = H * 0.5;
  const burst = eo(seg(t, 0.15, 1.3));
  const arch = ei(seg(t, 0.3, 1.5)) * 0.65 + eo(seg(t, 0.9, 1.6)) * 0.35; // 先慢后快，落在重拍上
  const push = 1 + 0.06 * seg(t, 0, 6);
  const fanX = lerp(-W * 0.1, cx - W * 0.26, eio(seg(t, 1.6, 2.7)));
  return (
    <g transform={`translate(${cx} ${cy}) scale(${push}) translate(${-cx} ${-cy})`}>
      <Glow x={cx} y={cy} r={H * (0.08 + 0.6 * burst)} color="#ffcf7a" a={0.35} />
      <Sunburst cx={cx} cy={cy} rays={64} r1={W * 0.9} mode="wedges" part={burst} colorA="rgba(201,162,75,.2)" />
      <Sunburst cx={cx} cy={cy} rays={64} r0={H * 0.05} r1={W * 0.8} part={burst} w={1.8 * u} alpha={0.8} glow={0.4} />
      <ArchFrame cx={cx} base={H * 0.97} w={H * 0.95} h={H * 0.86} rings={3} gap={16 * u} part={arch} lw={2.4 * u} glow={0.4} fill="rgba(6,5,4,.55)" />
      {t < 0.5 && <Sparkle x={cx} y={cy} r={H * 0.05 * (1 - seg(t, 0.15, 0.5))} />}
      <TitleBar text="MIDNIGHT" sub="AT THE STARLIGHT HOTEL" cx={cx} cy={cy} p={seg(t, 1.2, 2.6)} size={112 * u} track={12 * u} />
      <YearBadge year="1930" cx={cx} cy={H * 0.82} r={H * 0.075} p={seg(t, 2.2, 2.9)} />
      {t > 1.6 && (
        <g>
          <SpeedLines x={fanX - H * 0.03} y={H * 0.63} ang={Math.PI} n={3} len={W * 0.09} spread={H * 0.05} w={4 * u} />
          <Fan cx={fanX} cy={H * 0.645} r={H * 0.04} a0={Math.PI} a1={Math.PI * 2} ribs={6} open={eo(seg(t, 1.6, 2.2))} />
        </g>
      )}
    </g>
  );
};

const TowerScene: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => {
  const u = H / 1080;
  const tilt = eio(seg(t, 0, 2.4)); // 从塔顶往下摇到街上
  const fy = lerp(H * 0.18, -H * 0.05, tilt);
  return (
    <g>
      <DecoGround night horizon={0.9} vig={0.5} />
      <Stars t={t} n={70} maxY={0.7} sparkles={4} />
      <Beam x={W * 0.3} y={H * 0.95} ang={-Math.PI / 2 + 0.18 + 0.12 * Math.sin(t * 0.9)} len={H * 1.1} wid={H * 0.28} a={0.16} color="#9fb4c8" />
      <Beam x={W * 0.18} y={H * 0.95} ang={-Math.PI / 2 - 0.25 + 0.1 * Math.sin(t * 0.7 + 1)} len={H * 1.1} wid={H * 0.22} a={0.12} color="#9fb4c8" />
      <Skyline horizon={H * 0.9} n={7} maxH={H * 0.42} seed={5} />
      <TowerFacade x={W * 0.39} y={fy} w={W * 0.62} h={H * 1.2} cols={10} rows={13} lit={0.45} />
      <rect x={0} y={H * 0.9} width={W} height={H * 0.1} fill={C.ink} />
      <DecoFigure x={W * 0.33} y={H * 0.985} s={H * 0.16} walk={onTwos(t) * 1.4} armR={0.25} hold="letter" turn={0.6} />
    </g>
  );
};

const D1: React.FC = () => {
  const T = useShotTime();
  const { W, H, t } = T;
  const split = seg(t, 3.6, 4.4);
  return (
    <DecoShot ground="lacquer">
      <DoorSplit p={split} outgoing={<TitleScene t={Math.min(t, 3.6)} W={W} H={H} />}>
        <TowerScene t={t - 3.6} W={W} H={H} />
      </DoorSplit>
    </DecoShot>
  );
};
export default D1;
