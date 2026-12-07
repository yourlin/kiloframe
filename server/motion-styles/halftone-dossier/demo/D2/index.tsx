// 示范 D2：罪状 02 夜景（深墨底反色、月亮星点、电子钟、角色跑过画面）→ 网点擦除 → 罪状 03（浅粉网点编号、文档窗口、乱码打字、落地挤压）。
import React from "react";
import { Sequence, useVideoConfig } from "remotion";
import {
  At, C, CaptionBar, CaseHud, CritterLoaf, CritterRun, DigitalClock, DocWindow, DossierShot, DotWipe, E, Halftone, HalftoneNumeral, Layer, Moon, Page,
  PopText, SpeedLines, Stars, StickyNote, Txt, TypeOn, blinkAt, edge, heartPath, lerp, pop, radial, rampY, seg, squash, useT,
} from "../../kit/halftone-dossier";

const Night: React.FC = () => {
  const t = useT();
  const awake = t > 2.5;
  // 路线：1.0 左→右，2.0 右→左
  let x = -400;
  let dir = 1;
  let vis = false;
  let fast = 0;
  if (t >= 0.95 && t < 1.7) {
    const p = seg(t, 1.0, 1.6);
    x = lerp(-350, 2300, E.io(p));
    vis = true;
    fast = Math.sin(p * Math.PI);
  } else if (t >= 1.95 && t < 2.7) {
    const p = seg(t, 2.0, 2.6);
    x = lerp(2300, -350, E.io(p));
    dir = -1;
    vis = true;
    fast = Math.sin(p * Math.PI);
  }
  const sx = 1 + 0.35 * fast;
  const y = 800 - Math.abs(Math.sin(t * 28)) * 12;
  return (
    <>
      <Page bg={C.night} shakes={[[2.5, 5, 0.2]]}>
        <Halftone color={C.night2} f={edge(960, 540, 700, 1.1)} step={24} angle={20} maxK={0.72} />
        <Moon x={1240} y={230} s={E.back(seg(t, 0, 0.4))} />
        <Stars />
        <PopText text="凌晨四点跑酷" x={120} y={330} size={120} at={0.05} stagger={0.05} fill={C.cream} shadow={{ fill: C.pink, dx: 8, dy: 8 }} />
        <DigitalClock x={1650} y={190} s={pop(t, 0.25)} time="04:00" />
        <rect x={0} y={890} width={1920} height={190} fill="#10152E" />
        {/* 床和熟睡的人 */}
        <g>
          <rect x={1030} y={800} width={700} height={90} rx={10} fill={C.night2} stroke={C.cream} strokeWidth={6} />
          <rect x={1680} y={620} width={60} height={300} rx={12} fill={C.night2} stroke={C.cream} strokeWidth={6} />
          <ellipse cx={1590} cy={770} rx={90} ry={40} fill={C.cream} stroke={C.navy} strokeWidth={6} />
          <circle cx={1575} cy={735} r={50} fill={C.skin} stroke={C.navy} strokeWidth={6} />
          <path d="M 1530 715 Q 1570 650 1630 700 L 1650 690 Q 1620 740 1530 725 Z" fill={C.blue} stroke={C.navy} strokeWidth={5} strokeLinejoin="round" />
          {awake ? (
            [1556, 1588].map((ex) => (
              <g key={ex}>
                <circle cx={ex} cy={740} r={12} fill={C.white} stroke={C.navy} strokeWidth={4} />
                <circle cx={ex - 3} cy={742} r={4.5} fill={C.navy} />
              </g>
            ))
          ) : (
            <path d="M 1548 745 q 8 7 16 0 M 1580 745 q 8 7 16 0" fill="none" stroke={C.navy} strokeWidth={4.5} strokeLinecap="round" />
          )}
          <path d="M 1040 810 C 1060 690 1200 670 1330 700 C 1430 720 1500 700 1530 760 L 1540 812 Z" fill={C.blue} stroke={C.navy} strokeWidth={6} strokeLinejoin="round" />
        </g>
        {!awake
          ? ["Z", "z", "z"].map((s, i) => {
              const p = (t * 0.7 + i / 3) % 1;
              return (
                <g key={i} opacity={Math.sin(p * Math.PI)} transform={`translate(${1630 + p * 60 + Math.sin(p * 6) * 10} ${680 - p * 160}) rotate(-10)`}>
                  <Txt x={0} y={0} size={60 - i * 12} role="display" fill={C.cream}>{s}</Txt>
                </g>
              );
            })
          : <At x={1650} y={640} s={pop(t, 2.5, 0.3)}><Txt x={0} y={0} size={110} role="display" anchor="middle" fill={C.yellow}>!?</Txt></At>}
        {vis ? (
          <>
            <SpeedLines x={x} y={y} dir={dir} opacity={fast * 0.9} />
            <At x={x} y={y} s={0.8} sx={dir * sx} sy={1 / Math.sqrt(sx)}>
              <CritterRun t={t} />
            </At>
          </>
        ) : null}
        <CaptionBar text="每晚【4:00】准时开跑，从不迟到。" at={0.7} hi={C.pink} ink={C.cream} textColor={C.navy} shadow={C.pink} />
      </Page>
      <Layer>
        <CaseHud caseNo="案卷 No.2026-CAT-001" section="罪状 02" title="深夜跑酷" date="2026.09" dark />
      </Layer>
    </>
  );
};

const GARBAGE = "ggggggggggggggggggjjjjjjjjjjjjj;;;;;;;;;;;;;;;;;;''''''''hhhhhhhhhhhhhhhhhhhhh000000000000000000]]]]]]]]";

const Count03: React.FC = () => {
  const t = useT();
  const walking = t < 1.45;
  const wx = lerp(2200, 1300, E.out(seg(t, 0.4, 1.3)));
  const sq = squash(t - 1.45, 0.3, 7, 22);
  const breathe = 1 + 0.018 * Math.sin(t * 4);
  return (
    <>
      <Page pulse={0.5} shakes={[[1.45, 7, 0.25]]}>
        <g opacity={seg(t, 0, 0.25)}>
          <HalftoneNumeral text="03" x={1940} y={760} size={700} fill={C.pinkPale} dotColor={C.pink} f={rampY(200, 800, 0.2, 0.9)} />
        </g>
        <Halftone color={C.blue} f={radial(0, 1080, 520, 1.2)} angle={60} maxK={0.6} multiply />
        <PopText text="代写周报" x={120} y={330} size={150} at={0.05} shadow={{ fill: C.pink, dx: 8, dy: 8 }} />
        <g transform={`translate(0 ${400 * (1 - E.out(seg(t, 0, 0.4)))})`}>
          <DocWindow x={660} y={300} title="周报_最终版_v7.docx">
            <TypeOn text={GARBAGE} x={0} y={130} size={38} at={1.6} rate={42} perLine={22} lineH={48} />
          </DocWindow>
          <path d="M 560 800 L 1620 800 L 1580 860 L 600 860 Z" fill={C.navy} />
          <rect x={1030} y={800} width={120} height={14} rx={7} fill={C.night2} />
        </g>
        <StickyNote x={1545} y={330 + 400 * (1 - E.back(seg(t, 0.3, 0.65)))} rot={8 + Math.sin(t * 3) * 1.5} big="18:00" small="必须交！" />
        {walking ? (
          t > 0.3 ? (
            <At x={wx} y={745 - Math.abs(Math.sin(t * 16)) * 10} s={0.7} sx={-1}>
              <CritterRun t={t} speed={16} amp={30} face={{ open: blinkAt(t, [0.9]), lookX: -4 }} />
            </At>
          ) : null
        ) : (
          <At x={1290} y={872} s={0.88} sx={1 / sq} sy={sq * breathe}>
            <CritterLoaf face={{ happy: t > 1.8, earL: Math.sin(t * 7) > 0.95 ? 14 : 0 }} tail={Math.sin(t * 3) * 4} />
          </At>
        )}
        {t > 2.0 ? (
          <g opacity={0.5 + 0.5 * Math.sin(t * 6)} transform={`translate(${1500 + Math.sin(t * 3) * 10} ${720 - ((t * 20) % 20)})`}>
            <Txt x={0} y={0} size={54} role="cute" fill={C.pink}>呼噜～</Txt>
          </g>
        ) : null}
        {[0, 1, 2].map((i) => {
          if (t < 1.9) return null;
          const p = ((t - 1.9 + i * 0.5) % 1.5) / 1.5;
          return (
            <g key={i} opacity={Math.sin(p * Math.PI)} transform={`translate(${1120 + i * 80 + Math.sin(p * 8) * 14} ${640 - p * 180}) scale(${0.7 + 0.3 * p})`}>
              <path d={heartPath(0.5)} fill={C.pink} stroke={C.navy} strokeWidth={4} />
            </g>
          );
        })}
        <CaptionBar text="你的周报，【它来写】。" at={2.1} />
      </Page>
      <Layer>
        <CaseHud caseNo="案卷 No.2026-CAT-001" section="罪状 03" title="代写周报" date="2026.09" />
      </Layer>
    </>
  );
};

const D2: React.FC = () => {
  const { fps } = useVideoConfig();
  const cut = 3 * fps;
  return (
    <DossierShot>
      <Sequence durationInFrames={cut}><Night /></Sequence>
      <Sequence from={cut}><Count03 /></Sequence>
      <Layer><DotWipe at={3} color={C.yellow} /></Layer>
    </DossierShot>
  );
};
export default D2;
