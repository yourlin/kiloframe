// 示范 D2（讲解类）：一点透视的大厅。中轴上阶梯拱、电梯门、半圆楼层表、八角时钟，表针机械地走到位；旋转门扫过，切到主角的惊讶特写。
import React from "react";
import {
  DecoShot, useShotTime, PerspectiveFloor, ArchFrame, archOpening, DecoDoors, Dial, ClockFace, Chevrons, Rules, Fan, Glow, Sunburst,
  DecoFigure, RevolveWipe, DecoGround, toD, settle, seg, eio, onTwos,
} from "../../kit/art-deco";

const Lobby: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => {
  const u = H / 1080;
  const cx = W / 2;
  const push = 1 + 0.08 * eio(seg(t, 0, 3));
  const floorTop = H * 0.9;
  const archW = H * 0.62,
    archH = H * 0.66;
  const inner = archOpening(cx, floorTop, archW, archH, 3, 14 * u);
  const dial = 0.15 + 0.8 * settle(seg(t, 0.4, 2.2));
  const minute = 55 + Math.min(4, Math.floor(seg(t, 0.3, 2.6) * 5)); // 一格一格跳
  return (
    <g transform={`translate(${cx} ${H * 0.55}) scale(${push}) translate(${-cx} ${-H * 0.55})`}>
      <rect x={0} y={0} width={W} height={floorTop} fill="#14100a" />
      <rect x={0} y={0} width={W * 0.3} height={floorTop} fill="#2a2012" opacity={0.6} />
      <rect x={W * 0.7} y={0} width={W * 0.3} height={floorTop} fill="#2a2012" opacity={0.6} />
      <Glow x={W * 0.14} y={H * 0.5} r={H * 0.5} color="#c98a3a" a={0.22} />
      <Glow x={W * 0.86} y={H * 0.5} r={H * 0.5} color="#c98a3a" a={0.22} />
      {[0.08, 0.2, 0.8, 0.92].map((k, i) => (
        <g key={i}>
          <Rules x0={W * k} y0={H * 0.24} x1={W * k} y1={floorTop} n={5} gap={9 * u} w={1.3 * u} />
          <Fan cx={W * k} cy={H * 0.24} r={H * 0.05} a0={Math.PI} a1={Math.PI * 2} ribs={6} />
        </g>
      ))}
      <Chevrons x0={W * 0.25} x1={cx - archW * 0.55} y={H * 0.2} n={8} h={18 * u} rows={2} gap={9 * u} w={1.4 * u} />
      <Chevrons x0={cx + archW * 0.55} x1={W * 0.75} y={H * 0.2} n={8} h={18 * u} rows={2} gap={9 * u} w={1.4 * u} />
      <path d={toD(inner, true)} fill="#0a0806" />
      <Sunburst cx={cx} cy={floorTop} rays={40} r1={archH} a0={Math.PI} a1={Math.PI * 2} mode="wedges" colorA="rgba(201,162,75,.12)" />
      <ArchFrame cx={cx} base={floorTop} w={archW} h={archH} gap={14 * u} burst={false} />
      <DecoDoors cx={cx} base={floorTop} w={archW * 0.42} h={archH * 0.46} open={0} />
      <Dial cx={cx} cy={floorTop - archH * 0.52} r={H * 0.065} value={dial} labels={["L", "5", "10", "15", "20", "25", "R"]} lit={0.6} />
      {[-1, 1].map((sd) => (
        <g key={sd}>
          <DecoDoors cx={cx + sd * archW * 0.78} base={floorTop} w={archW * 0.24} h={archH * 0.4} main={false} />
          <Dial cx={cx + sd * archW * 0.78} cy={floorTop - archH * 0.47} r={H * 0.032} value={sd < 0 ? 0.3 : 0.7} labels={[]} ticks={10} />
        </g>
      ))}
      <ClockFace cx={cx} cy={H * 0.14} r={H * 0.06} h={11} m={minute} lit={0.5} />
      <PerspectiveFloor vx={cx} vy={H * 0.45} top={floorTop} rays={24} rows={8} light="#b8ac90" dark="#0e0b08" shift={0.6 * seg(t, 0, 3)} />
      <DecoFigure x={cx - W * 0.2} y={H * 0.95} s={H * 0.22} coat="#0e0d0c" hat="none" face="back" buttons={false} />
      <DecoFigure x={cx - W * 0.17} y={H * 0.95} s={H * 0.2} coat="#121214" hat="cloche" face="back" buttons={false} armL={0.25} />
      <DecoFigure x={cx} y={H * 1.06} s={H * 0.32} face="back" walk={onTwos(t) * 0.8} armR={0.15} />
    </g>
  );
};

const CloseUp: React.FC<{ t: number; W: number; H: number }> = ({ t, W, H }) => {
  const cx = W / 2;
  const s = H * 4.6;
  const tq = onTwos(t);
  const lean = -0.03 + 0.03 * seg(tq, 0.2, 0.7);
  return (
    <g>
      <DecoGround top="#1a140c" bot="#0a0806" vig={0.6} />
      <g style={{ filter: `blur(${H * 0.012}px)` }} opacity={0.75}>
        <Glow x={W * 0.75} y={H * 0.45} r={H * 0.55} color="#c99a3a" a={0.45} />
        <Glow x={W * 0.4} y={H * 0.7} r={H * 0.4} color="#9a7a30" a={0.35} />
        <ArchFrame cx={W * 0.78} base={H * 0.5} w={H * 0.6} h={H * 0.7} burst={false} />
        <Fan cx={W * 0.35} cy={H * 0.4} r={H * 0.12} a0={Math.PI} a1={Math.PI * 2} />
      </g>
      <DecoFigure x={W * 0.7} y={H * 0.76 + s * (6.45 / 7)} s={s} face={tq > 0.3 ? "surprise" : "calm"} lean={lean} turn={0.15} />
    </g>
  );
};

const D2: React.FC = () => {
  const { t, W, H } = useShotTime();
  return (
    <DecoShot>
      <RevolveWipe p={seg(t, 2.7, 3.5)} outgoing={<Lobby t={t} W={W} H={H} />}>
        <CloseUp t={t - 3.0} W={W} H={H} />
      </RevolveWipe>
    </DecoShot>
  );
};
export default D2;
