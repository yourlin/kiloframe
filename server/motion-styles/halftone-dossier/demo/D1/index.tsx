// 示范 D1：嫌疑人档案照（身高尺、网点光圈、号牌、闪光灯）→ 网点擦除 → 罪状 01（巨型网点编号、错版标题、推杯子、字幕条）。
import React from "react";
import { Sequence, random, useVideoConfig } from "remotion";
import {
  At, C, CaptionBar, CaseHud, CritterHead, CritterSit, DossierShot, DotWipe, E, Flash, Halftone, HalftoneNumeral, HeightChart,
  Layer, NamePlate, Page, Paw, PopText, Starburst, Txt, blinkAt, flat, lerp, pop, radial, rise, seg, useT, Bubble, heartPath, LW,
} from "../../kit/halftone-dossier";

const Mugshot: React.FC = () => {
  const t = useT();
  const squint = (t > 1.0 && t < 1.35) || (t > 2.0 && t < 2.35);
  const meow = t > 3.0 && t < 3.45;
  const tilt = lerp(0, 9, E.io(seg(t, 2.4, 2.8))) * (1 - seg(t, 3.3, 3.6));
  const hp = seg(t, 2.55, 3.4);
  return (
    <>
      <Page zoom={{ to: 1.05, start: 0, end: 3.6, cy: 560 }} shakes={[[1.0, 5, 0.2]]}>
        <HeightChart x0={150} x1={1770} y0={170} />
        <Halftone color={C.blue} f={radial(960, 560, 560, 0.9)} step={22} angle={30} maxK={0.66} multiply />
        <g opacity={seg(t, 0.5, 0.8)} transform={`translate(${30 * (1 - E.out(seg(t, 0.5, 0.8)))} 0)`}>
          <Txt x={1330} y={330} size={26} role="mono" fill={C.pink}>嫌疑人档案 · PROFILE</Txt>
          {/* nosemgrep: jsx-not-internationalized -- on-screen text of a video frame (the scene's content), not UI copy */}
          <Txt x={1330} y={400} size={58} role="headline">Mochi</Txt>
          <Txt x={1330} y={460} size={36}>橘色 · 6.2 kg</Txt>
          <Txt x={1330} y={515} size={36} parts={[["特长："], ["装无辜", C.pink]]} />
        </g>
        <g opacity={seg(t, 0.6, 0.9)} transform={`translate(${-30 * (1 - E.out(seg(t, 0.6, 0.9)))} 0)`}>
          <Txt x={230} y={330} size={26} role="mono" fill={C.pink}>前科</Txt>
          <Txt x={230} y={440} size={120} role="display">99+</Txt>
          <Txt x={234} y={500} size={34}>次 · 均未悔改</Txt>
        </g>
        <At x={960} y={rise(t, 0, 470, 1200, 0.45)} s={1.18}>
          <CritterSit
            face={{ open: squint ? 0.1 : blinkAt(t, [0.9, 3.6]), lookX: Math.sin(t * 1.3) * 3, mouthOpen: meow, earL: t > 0.55 && t < 0.75 ? 18 : 0, earR: meow ? 10 : 0 }}
            tail={Math.sin(t * 2.4) * 10} headTilt={tilt} headBob={Math.sin(t * 2.6) * 2}
          />
        </At>
        <NamePlate x={960} y={rise(t, 0.2, 850, 1400)} rot={-1.5} name="MOCHI, O." no="案号 2026-CAT-001" line3={[["罪名："], ["可爱过度", C.yellow]]} />
        <At x={960} y={rise(t, 0.25, 780, 1400)} boil>
          <Paw x={-208} y={0} />
          <Paw x={208} y={0} />
        </At>
        {hp > 0 && hp < 1 ? (
          <At x={1120 + Math.sin(hp * 9) * 12} y={330 - 120 * E.out(hp)} s={E.back(seg(t, 2.55, 2.8)) * 1.1} opacity={1 - Math.pow(hp, 3)}>
            <path d={heartPath(1)} fill={C.pink} stroke={C.navy} strokeWidth={5} />
          </At>
        ) : null}
        {t > 3.0 ? <Bubble x={1150} y={300} s={pop(t, 3.0, 0.3)} text="喵。" /> : null}
      </Page>
      <Layer>
        <CaseHud caseNo="案卷 No.2026-CAT-001" section="嫌疑人" title="档案照" date="2026.09" />
        <Flash hits={[[1.0, 0.95, 0.3], [2.0, 0.95, 0.3]]} />
      </Layer>
    </>
  );
};

const Count01: React.FC = () => {
  const t = useT();
  // 杯子：两次试探 + 最后一推，掉下去碎掉
  let cx = 850;
  cx -= 45 * E.back(seg(t, 0.8, 0.95));
  cx -= 45 * E.back(seg(t, 1.3, 1.45));
  cx -= 230 * E.in(seg(t, 2.0, 2.12));
  let cy = 700;
  let rot = 0;
  if (t >= 2.12) {
    const tt = t - 2.12;
    cy = 700 + 0.5 * 4200 * tt * tt;
    rot = -tt * 520;
    cx -= tt * 180;
  }
  const broken = t >= 2.45;
  const reach = E.out(seg(t, 0.45, 0.8));
  const target = Math.max(cx + 95, 580);
  const ax = 1290;
  const px = lerp(ax - 20, lerp(target, ax - 120, E.io(seg(t, 2.25, 2.7))), reach);
  const look = t > 1.6 && t < 2.0;
  return (
    <>
      <Page shakes={[[2.45, 14, 0.3]]} pulse={0.5}>
        <g opacity={seg(t, 0, 0.25)} transform={`translate(${60 * (1 - E.out(seg(t, 0, 0.4)))} 0)`}>
          <HalftoneNumeral text="01" x={1920} y={820} size={760} fill={C.yellow} dotColor={C.orange} />
        </g>
        <Halftone color={C.pink} f={radial(0, 1080, 520, 1.2)} angle={70} maxK={0.6} multiply />
        <PopText text="测试重力" x={120} y={330} size={150} at={0.05} shadow={{ fill: C.yellow, dx: 8, dy: 8 }} />
        <At x={1560} y={170} s={pop(t, 0.3)}>
          <Txt x={0} y={0} size={28} role="mono" fill={C.pink}>今日次数</Txt>
          <g transform={`translate(40 60) scale(${t >= 2.45 ? 1 + 0.4 * Math.exp(-(t - 2.45) * 8) : 1}) translate(-40 -60)`}>
            <Txt x={0} y={92} size={100} role="display" fill={t >= 2.45 ? C.red : C.navy}>{t >= 2.45 ? "17" : "16"}</Txt>
          </g>
        </At>
        {/* 猫在桌子后面 */}
        <At x={1400} y={lerp(900, 560, E.back(seg(t, 0.15, 0.55)))} s={1.05} boil>
          <path d="M -150 150 C -160 110 -110 60 0 60 C 110 60 160 110 150 150 Z" fill={C.orange} stroke={C.navy} strokeWidth={LW.outline} />
          <g transform={`rotate(${-8 + Math.sin(t * 2) * 2})`}>
            <CritterHead face={{ open: look ? 1 : blinkAt(t, [1.2, 2.9]), lookX: look ? 0 : -9, lookY: look ? 4 : 2, earL: look ? -10 : 0, earR: look ? -10 : 0, happy: t > 2.55 }} />
          </g>
        </At>
        {/* 前爪 */}
        {reach > 0 ? (
          <g transform={`translate(${ax} 650)`} filter="url(#hd-boil)">
            <line x1={0} y1={0} x2={px - ax} y2={0} stroke={C.navy} strokeWidth={50 + LW.outline * 2} strokeLinecap="round" />
            <line x1={0} y1={0} x2={px - ax} y2={0} stroke={C.orange} strokeWidth={50} strokeLinecap="round" />
            <Paw x={px - ax} y={0} pads />
          </g>
        ) : null}
        {/* 桌子 */}
        <g transform={`translate(0 ${300 * (1 - E.out(seg(t, 0, 0.35)))})`}>
          <rect x={560} y={700} width={1500} height={46} fill={C.blue} stroke={C.navy} strokeWidth={LW.outline} />
          <Halftone color={C.navy} f={flat(0.5)} x0={560} y0={700} w={1360} h={46} step={12} angle={45} maxK={0.5} clip />
          <rect x={600} y={746} width={40} height={400} fill={C.navy} />
        </g>
        {!broken ? (
          <g transform={`translate(${cx} ${Math.min(cy, 1080)}) rotate(${rot})`}>
            <g filter="url(#hd-boil)">
              <path d="M 58 -96 C 108 -96 108 -30 56 -30" fill="none" stroke={C.navy} strokeWidth={30} strokeLinecap="round" />
              <path d="M 58 -96 C 108 -96 108 -30 56 -30" fill="none" stroke={C.cream} strokeWidth={16} strokeLinecap="round" />
              <path d="M -62 -132 L 62 -132 L 56 -8 Q 55 0 46 0 L -46 0 Q -55 0 -56 -8 Z" fill={C.cream} stroke={C.navy} strokeWidth={LW.outline} strokeLinejoin="round" />
              <path d="M -60 -110 L 60 -110" stroke={C.pink} strokeWidth={10} />
              <path d={heartPath(0.62)} fill={C.pink} transform="translate(0 -56)" />
            </g>
            <path d="M -20 -150 q 12 -18 0 -36 q -12 -18 0 -36 M 20 -150 q 12 -18 0 -36 q -12 -18 0 -36" fill="none" stroke={C.navy} strokeWidth={5} strokeLinecap="round" opacity={0.5}
              transform={`translate(0 ${-((t * 30) % 12)})`} />
          </g>
        ) : (
          Array.from({ length: 9 }, (_, i) => {
            const r = (k: string) => random(`shard-${i}-${k}`);
            const tt = t - 2.45;
            const y = Math.min(990 + (-500 - r("vy") * 600) * tt + 0.5 * 2600 * tt * tt, 1010);
            return (
              <path key={i} d={`M 0 0 L ${20 + r("a") * 30} ${-10 - r("b") * 20} L ${10 + r("c") * 30} ${20 + r("d") * 20} Z`} fill={i % 3 === 0 ? C.pink : C.cream} stroke={C.navy} strokeWidth={5} strokeLinejoin="round"
                transform={`translate(${520 + (r("vx") - 0.5) * 900 * tt} ${y}) rotate(${(r("vr") - 0.5) * 900 * tt})`} />
            );
          })
        )}
        {broken ? <Starburst x={440} y={880} s={pop(t, 2.45, 0.25) * (1 + 0.03 * Math.sin(t * 40))} rot={-8} /> : null}
        {look ? (
          <g transform={`translate(1500 ${380 - Math.sin(t * 12) * 4})`}>
            {[0, 1, 2].map((i) => <circle key={i} cx={i * 34} cy={0} r={9} fill={C.navy} />)}
          </g>
        ) : null}
        <CaptionBar text="每天测试【17 次】重力，结论永远一样。" at={1.0} />
      </Page>
      <Layer>
        <CaseHud caseNo="案卷 No.2026-CAT-001" section="罪状 01" title="测试重力" date="2026.09" />
      </Layer>
    </>
  );
};

const D1: React.FC = () => {
  const { fps } = useVideoConfig();
  const cut = Math.round(3.6 * fps);
  return (
    <DossierShot>
      <Sequence durationInFrames={cut}><Mugshot /></Sequence>
      <Sequence from={cut}><Count01 /></Sequence>
      <Layer><DotWipe at={3.6} color={C.pink} /></Layer>
    </DossierShot>
  );
};
export default D1;
