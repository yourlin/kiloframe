// 示范 D3：综上所述（证据卡钉上再一起抖、慢推）→ 硬切宣判（深墨底放射光、印章砸下、震屏闪白、彩纸）→ 硬切理由（粉底网点、超大头像、描边拟声字、爱心迸发）→ 淡出到深墨。
import React from "react";
import { Sequence, useVideoConfig } from "remotion";
import {
  At, C, CaseHud, Confetti, CritterHead, DossierShot, E, EvidenceCard, FadeTo, Flash, Halftone, Layer, Page, PopText, Rays, Stamp, Txt,
  burstAt, edge, heartPath, lerp, radial, seg, useT,
} from "../../kit/halftone-dossier";

const Summary: React.FC = () => {
  const t = useT();
  const shake = seg(t, 1.0, 2.0);
  const cards = [
    { x: 560, r: -7, label: "推杯 × 17", tint: C.yellow },
    { x: 960, r: 3, label: "凌晨 4:00", tint: C.blue },
    { x: 1360, r: -3, label: "周报 ggg", tint: C.pink },
  ];
  return (
    <>
      <Page zoom={{ to: 1.08, start: 0, end: 2, ease: "in", cy: 560 }}>
        <Halftone color={C.blue} f={edge(960, 540, 760, 1.3)} step={24} angle={20} maxK={0.7} multiply />
        <PopText text="综上所述" x={960} y={230} size={100} at={0} stagger={0.05} anchor="middle" ls={8} />
        {cards.map((c, i) => {
          const t0 = 0.25 + i * 0.25;
          if (t < t0) return null;
          const p = seg(t, t0, t0 + 0.3);
          return (
            <EvidenceCard key={i} x={c.x + Math.sin(t * 60 + i) * 5 * shake} y={lerp(-300, 560, E.back(p)) + Math.cos(t * 55 + i) * 4 * shake} rot={c.r + (1 - p) * 30} label={c.label} tint={c.tint}>
              {i === 0 ? (
                <g>
                  <path d="M -50 -60 L 50 -60 L 44 40 L -44 40 Z" fill={C.cream} stroke={C.navy} strokeWidth={6} strokeLinejoin="round" />
                  <path d="M -10 -60 L 4 -20 L -8 0 L 10 40" fill="none" stroke={C.navy} strokeWidth={5} />
                  <path d={heartPath(0.4)} fill={C.pink} transform="translate(20 -10)" />
                </g>
              ) : i === 1 ? (
                <g>
                  <circle cx={0} cy={-10} r={62} fill={C.cream} stroke={C.navy} strokeWidth={6} />
                  <path d="M 0 -10 L 0 -52 M 0 -10 L 30 12" stroke={C.navy} strokeWidth={7} strokeLinecap="round" />
                  <circle cx={0} cy={-10} r={7} fill={C.pink} />
                </g>
              ) : (
                <g>
                  <rect x={-70} y={-70} width={140} height={90} rx={8} fill={C.cream} stroke={C.navy} strokeWidth={6} />
                  <path d="M -90 20 L 90 20 L 80 44 L -80 44 Z" fill={C.navy} />
                  {/* nosemgrep: jsx-not-internationalized -- on-screen text of a video frame (the scene's content), not UI copy */}
                  <Txt x={0} y={-12} size={36} role="mono" anchor="middle" fill={C.pink}>ggg</Txt>
                </g>
              )}
            </EvidenceCard>
          );
        })}
        <PopText text="罪名成立？" x={960} y={960} size={130} at={1.0} stagger={0.07} anchor="middle" fill={C.red} shadow={{ fill: C.navy, dx: 7, dy: 7 }} tremble={[1.4, 2.0]} />
      </Page>
      <Layer>
        <CaseHud caseNo="案卷 No.2026-CAT-001" section="综上" title="证据链" date="2026.09" />
      </Layer>
    </>
  );
};

const Verdict: React.FC = () => {
  const t = useT();
  return (
    <>
      <Page bg={C.night} shakes={[[0.5, 26, 0.45]]}>
        <Halftone color={C.night2} f={edge(960, 540, 700, 1.1)} step={26} angle={20} maxK={0.72} />
        <Rays x={960} y={620} opacity={seg(t, 0.5, 0.7)} />
        <PopText text="结论：" x={960} y={330} size={110} at={0.05} stagger={0.12} anchor="middle" fill={C.cream} />
        <Stamp text="无罪释放" x={960} y={640} at={0.5} rot={-6} size={200} color={C.pink} />
        <Confetti x={960} y={620} at={0.5} />
      </Page>
      <Layer>
        <CaseHud caseNo="案卷 No.2026-CAT-001" section="结论" title="当庭宣判" date="2026.09" dark />
        <Flash hits={[[0.5, 0.5, 0.12]]} />
      </Layer>
    </>
  );
};

const Reason: React.FC = () => {
  const t = useT();
  const slow = seg(t, 1.25, 1.45) - seg(t, 1.65, 1.85);
  const ear = seg(t, 0.5, 0.8);
  return (
    <>
      <Page bg={C.pink} pulse={0.5}>
        <Halftone color={C.yellow} f={radial(960, 1080, 900, 0.8)} step={24} angle={30} maxK={0.64} />
        <Halftone color={C.red} f={edge(960, 540, 800, 1.5)} step={22} angle={70} maxK={0.6} multiply />
        <At x={960} y={lerp(1500, 925, E.back(seg(t, 0, 0.55)))} s={3.1} rot={Math.sin(t * 2.5) * 2} boil>
          <CritterHead face={{ open: 1 - slow, lookY: -6, earL: Math.sin(t * 10) * 6 * ear, earR: Math.sin(t * 10 + 1) * 6 * ear }} />
        </At>
        <PopText text="理由：" x={960} y={170} size={80} at={0.05} stagger={0.05} anchor="middle" />
        <PopText text="太可爱了" x={960} y={420} size={250} at={0.45} stagger={0.08} d={0.42} from={100} role="cute" anchor="middle" fill={C.cream} stroke={C.navy} sw={16} shadow={{ fill: C.blue, dx: 12, dy: 12 }} idle={{ from: 1.0 }} tilt={3} />
        {Array.from({ length: 16 }, (_, i) => {
          const b = burstAt(t, 0.5, i, "hearts", 960, 560);
          if (!b.show) return null;
          return (
            <At key={i} x={b.x} y={b.y} s={b.s} rot={b.rot} opacity={b.o}>
              <path d={heartPath(1)} fill={i % 3 ? C.cream : C.yellow} stroke={C.navy} strokeWidth={5} />
            </At>
          );
        })}
      </Page>
      <Layer>
        <CaseHud caseNo="案卷 No.2026-CAT-001" section="结论" title="当庭宣判" date="2026.09" />
      </Layer>
    </>
  );
};

const D3: React.FC = () => {
  const { fps } = useVideoConfig();
  const a = 2 * fps;
  const b = Math.round(3.2 * fps);
  return (
    <DossierShot>
      <Sequence durationInFrames={a}><Summary /></Sequence>
      <Sequence from={a} durationInFrames={b - a}><Verdict /></Sequence>
      <Sequence from={b}><Reason /></Sequence>
      <Layer><FadeTo start={6.3} end={6.95} /></Layer>
    </DossierShot>
  );
};
export default D3;
