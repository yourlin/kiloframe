// 示范 D3：四 海立起来。从圆窗手卷平移（0.6 秒，更急）到海边；巨浪立起，镜头越过上边框上摇，浪头冲出画框高悬一拍，倒下，泡沫把画洗回白纸
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  PrintShot, Mount, Sheet, Block, Bokashi, Kasumi, Mountain, Sea, WaveWall, waveState, Rock, Pine, Traveler, Carve, WashToPaper,
  PAL, sheetX, sheetCam, camTrack, slowPush, seg, ss, eio, lerp, hash, q8, q12, useSheet, Pt,
} from "../../kit/ukiyoe";
import { WindowView } from "../D2/views";

const HZ = 612;
const ROCK: Pt[] = [[1300, 1060], [1330, 900], [1380, 830], [1440, 790], [1560, 772], [1680, 740], [1760, 660], [1830, 600], [1900, 590], [1940, 1060]];
const FACETS: Pt[][] = [[[1420, 820], [1520, 860], [1480, 1060], [1360, 1060]], [[1700, 760], [1800, 700], [1860, 900], [1760, 1060], [1640, 1060]]];

export default function D3() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W, H } = useSheet();
  const t = frame / fps, tq = q8(t), t12 = q12(t);
  const K = { rise: [3.2, 4.6] as [number, number], hang: [4.6, 5.3] as [number, number], fall: [5.3, 6.0] as [number, number] };
  const ws = waveState(t, K);
  const win = slowPush(1, 0, 1, sheetCam(0, W, H));
  const sea = sheetCam(1, W, H);
  let cam = camTrack(t, [[1.2, win], [1.8, sea]]);
  if (t > 1.8) {
    const u = eio(seg(t, K.rise[0] + 0.2, K.hang[0] + 0.1)), h = ss(seg(t, K.hang[0], K.fall[0])), f = Math.pow(seg(t, K.fall[0], K.fall[1]), 2);
    cam = { cx: sea.cx + lerp(0, -120, f), cy: lerp(540, 262, u) - 10 * h + lerp(0, 200, f), z: (lerp(1, 0.975, u) + 0.02 * h) * lerp(1, 1.8, f), rot: lerp(0, -0.03, u) - 0.01 * h - 0.05 * f };
  }
  const hold = t > 3.1;
  return (
    <PrintShot camera={cam} screen={<WashToPaper p={ss(seg(t, 5.6, 6.0))} />}>
      <Mount x0={sheetX(1, W)} x1={W} roller={false} />
      <Sheet x={sheetX(0, W)} flip><WindowView t={t + 7} W={W} /></Sheet>
      <Sheet x={sheetX(1, W)} breakout={<WaveWall rise={ws.rise} crash={ws.fall} t12={t12} hold={ws.hold} open={ws.open} />}>
        <Block g={1} grain={0.07} seed={31}>
          <Bokashi x0={0} y0={-600} x1={W} y1={330} color={PAL.prus} a0={0.95} a1={0} rough={30} seed={31} />
          <Bokashi x0={0} y0={380} x1={W} y1={HZ} color="#d8b58c" a0={0} a1={0.5} rough={16} seed={32} />
          <Mountain cx={430} by={HZ - 2} w={240} h={128} body={PAL.prusL} snow={PAL.white} frac={0.38} seed={9} />
          <Kasumi cx={520} cy={HZ - 18} w={420} h={16} color={PAL.beniP} a={0.9} />
          <defs><linearGradient id="d3sea" x1={0} x2={0} y1={HZ} y2={1042} gradientUnits="userSpaceOnUse"><stop offset={0} stopColor="#6f8fae" /><stop offset={1} stopColor={PAL.prus} /></linearGradient></defs>
          <rect x={0} y={HZ} width={W} height={460} fill="url(#d3sea)" />
          <Carve pts={[[0, HZ], [W, HZ]]} w={2} opts={{ taper: [0, 0] }} />
          <Sea hz={HZ} W={W} tq={tq} rise={ws.rise} part="far" />
        </Block>
        <Block g={1} grain={0} baren={0.2} speck={0.2} seed={32}>
          <Sea hz={HZ} W={W} tq={tq} rise={ws.rise} part="near" />
        </Block>
        <Block g={2} grain={0.05} seed={33}>
          <Rock pts={ROCK} fill="#6a6f67" face="#4c5a55" facets={FACETS} />
          {Array.from({ length: 40 }, (_, i) => { const X = 1420 + hash(i) * 460, Y = 780 + hash(i + 9) * 240; return Y > 760 + (X > 1700 ? -60 : 0) ? <circle key={i} cx={X} cy={Y} r={3 + hash(i + 3) * 4} fill={PAL.greenD} /> : null; })}
          <Pine bx={1800} by={640} sc={1.25} seed={11} lean={-1.25} lines={false} extra={[[-260, -40, 40]]} />
        </Block>
        <Block g={0} seed={34}>
          <Mountain cx={430} by={HZ - 2} w={240} h={128} lines lw={2} snowLine={PAL.sumi} frac={0.38} seed={9} />
          <Rock pts={ROCK} lines facets={FACETS.map((f) => f.slice(0, 3))} seed={4} />
          <Pine bx={1800} by={640} sc={1.25} seed={11} lean={-1.25} fills={false} lw={2.4} extra={[[-260, -40, 40]]} />
        </Block>
        <Block g={3} grain={0} baren={0} speck={0.15}>
          <Traveler x={1500} y={776} s={118} mode="stand" t={tq} wind={1 + ws.rise * 2} holdHat={hold} lean={hold ? 0.06 : 0} />
        </Block>
      </Sheet>
    </PrintShot>
  );
}
