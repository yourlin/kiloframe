// 示范 D1（宣传类）：新春剪纸市集的片名卡 → 对折翻页 → 夜村，一轮红色剪纸月从锯齿山后升起。
import React from "react";
import { AbsoluteFill } from "remotion";
import {
  PaperShot, PaperSvg, PaperGround, CutTitle, Seal, SawStrip, InkLine, Tuanhua, FoldOver, Hills, House, Lantern, PlumBranch,
  PunchedSnow, NightLight, GlowWindow, Layer, FAMILY, PAL, EASE, seg, step12, usePaperTime, useU,
} from "../../kit/papercut-red";

const TitleCard: React.FC<{ t: number }> = ({ t }) => {
  const { W, H, u, portrait } = useU();
  const sl = EASE.out(seg(t, 0, 0.35));
  const big = (portrait ? 150 : 210) * u;
  return (
    <PaperShot ground="rice">
      <PaperSvg>
        <SawStrip x={W * 0.16 - (1 - sl) * W * 0.8} y={H * 0.14} w={W * 0.68} />
        <SawStrip x={W * 0.16 + (1 - sl) * W * 0.8} y={H * 0.82} w={W * 0.68} flip />
        {t > 0.5 ? (portrait ? null : [W * 0.135, W * 0.865].map((fx, i) => <Tuanhua key={i} x={fx} y={H * 0.46} r={130 * u} rot={(t - 0.5) * 0.08 * (i ? -1 : 1)} />)) : null}
        <CutTitle text="剪春" x={W / 2} y={H * 0.5} size={big} t={t} t0={0.15} stagger={0.12} spacing={30 * u} />
        <CutTitle text="新春剪纸市集" x={W / 2} y={H * 0.66} size={(portrait ? 64 : 80) * u} t={t} t0={0.45} stagger={0.05} spacing={10 * u} z={1.1} />
        <Seal char="春" x={W / 2 + (portrait ? 170 : 260) * u} y={H * 0.29} size={96 * u} t={t} t0={0.95} />
        <InkLine text="腊月二十八 · 老街口 · 现场剪窗花" x={W / 2} y={H * 0.75} size={30 * u} t={t} t0={1.2} />
      </PaperSvg>
    </PaperShot>
  );
};

const Night: React.FC<{ t: number }> = ({ t }) => {
  const { W, H, u } = useU();
  const camX = -40 * u + t * 26 * u; // 横摇（24 格顺滑）
  const rise = EASE.out(seg(step12(t), 0.6, 2.4)); // 剪纸月按 12 步升起
  const lit = (k: number) => (t > 1.0 + k * 0.5 ? 1 : 0);
  return (
    <PaperShot ground="ink">
      <PaperSvg>
        <PunchedSnow t={t} n={70} fall={0} color="#cdd3ef" area={[0, 0, W, H * 0.6]} size={0.8} seed={3} />
        <Layer depth={0.3} camX={camX}>
          <Tuanhua x={W * 0.66} y={H * (0.86 - 0.44 * rise)} r={190 * u} color={PAL.red} rot={t * 0.05} />
          <Hills y={H * 0.74} height={240 * u} color={FAMILY.night.far} seed={81} />
        </Layer>
        <Layer depth={0.6} camX={camX}>
          <Hills y={H * 0.86} height={170 * u} color={FAMILY.night.mid} seed={47} />
        </Layer>
        <Layer depth={1} camX={camX}>
          {[0, 1, 2].map((k) => {
            const hx = W * (0.18 + k * 0.32), hy = H * 1.0, s = 0.85 * u;
            return (
              <g key={k}>
                <GlowWindow x={hx - 420 * 0.26 * s} y={hy - 230 * 0.62 * s} w={420 * 0.26 * s} h={230 * 0.36 * s} I={lit(k)} lattice={3} />
                <House x={hx} y={hy} s={s} color={FAMILY.night.near} seed={70 + k} />
                <Lantern x={hx + 150 * s} y={hy - 270 * s} h={56 * u} />
              </g>
            );
          })}
          <PlumBranch x={W * 0.02} y={H * 1.02} s={0.9 * u} color={FAMILY.night.tree} />
        </Layer>
        <PunchedSnow t={t} n={60} fall={50} seed={9} />
      </PaperSvg>
      <NightLight />
    </PaperShot>
  );
};

export default function D1() {
  const { t } = usePaperTime();
  const T_FOLD = 3.6;
  return (
    <AbsoluteFill>
      {t >= T_FOLD ? <Night t={t - T_FOLD} /> : <PaperGround kind="rice" />}
      <FoldOver t={t} t0={T_FOLD} backGround="rice">
        <TitleCard t={t} />
      </FoldOver>
    </AbsoluteFill>
  );
}
