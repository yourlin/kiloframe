// 示范用的两幅画：二 雨中的桥、三 茶屋的圆窗（D2、D3 共用）
import React from "react";
import {
  Block, Bokashi, Kasumi, Mountain, Rain, Traveler, Carve, Kasa, Steam, Leaf, Ripples,
  PAL, FONT, lerp, seg, hash, vnoise, mix, rgba, q8, mulberry, poly, smooth, wob, Pt, TAU,
} from "../../kit/ukiyoe";

const bridgeY = (X: number) => 452 + Math.pow((X - 960) / 780, 2) * 250;

/** 二 雨中的桥：墨色 ぼかし压低的天、灰山、侧面太鼓桥、两组雨线、披蓑衣的旅人、前景柳枝。walk = [起, 止] 秒 */
export const BridgeView: React.FC<{ t: number; W: number; walk: [number, number] }> = ({ t, W, walk }) => {
  const tq = q8(t), u = seg(t, walk[0], walk[1]), px = lerp(1400, 900, u);
  const sky: Pt[] = [[0, 620]];
  for (let X = 0; X <= W; X += 14) sky.push([X, 588 - vnoise(X * 0.018) * 26 - Math.abs(Math.sin(X * 0.045)) * 10]);
  sky.push([W, 630]);
  const far: Pt[] = [[1150, 630]];
  for (let X = 1150; X <= W; X += 12) far.push([X, 596 - vnoise(X * 0.03 + 4) * 34]);
  far.push([W, 640]);
  const piers = [330, 470, 640, 820, 1100, 1280, 1450, 1590];
  const deck: Pt[] = [], deckB: Pt[] = [];
  for (let X = 170; X <= 1750; X += 10) { deck.push([X, bridgeY(X)]); deckB.push([X, bridgeY(X) + 30]); }
  const line = (y: number, x0: number, x1: number, step = 40): Pt[] => { const p: Pt[] = []; for (let X = x0; X <= x1; X += step) p.push([X, bridgeY(X) + y]); return p; };
  return (
    <>
      <Block g={1} grain={0.06} seed={11}>
        <Bokashi x0={0} y0={38} x1={W} y1={400} color={PAL.sumi} a0={0.88} a1={0} rough={30} seed={12} />
        <Bokashi x0={0} y0={300} x1={W} y1={600} color={PAL.greyL} a0={0} a1={0.45} rough={20} seed={13} />
        <Mountain cx={560} by={600} w={560} h={270} body="#8e959b" shade="#7b8389" frac={0.2} seed={8} />
        <path d={poly(sky)} fill={PAL.greyL} />
        <path d={poly(far)} fill="#9ea39f" />
        <defs><linearGradient id="d2river" x1={0} x2={0} y1={615} y2={1042} gradientUnits="userSpaceOnUse"><stop offset={0} stopColor="#aebfc6" /><stop offset={1} stopColor={PAL.ai} /></linearGradient></defs>
        <rect x={0} y={615} width={W} height={440} fill="url(#d2river)" />
        <Ripples y0={650} W={W} tq={tq} />
      </Block>
      <Block g={2} grain={0.05} seed={12}>
        <path d={smooth([[-20, 700], [120, 690], [260, 730], [300, 820], [200, 1060], [-20, 1060]], true)} fill={PAL.greenD} />
        <path d={smooth([[1940, 690], [1760, 700], [1660, 740], [1640, 830], [1760, 1060], [1940, 1060]], true)} fill={PAL.greenD} />
        {piers.map((X) => { const y = bridgeY(X) + 28; return <rect key={X} x={X - 9} y={y} width={18} height={900 - y + (X % 3) * 6} fill={PAL.woodD} />; })}
        {[[330, 470], [470, 640], [1280, 1450], [1450, 1590]].map(([a, b]) => <path key={a} d={`M${a} ${bridgeY(a) + 60}L${b} ${bridgeY(b) + 160}`} stroke={PAL.woodD} strokeWidth={7} />)}
        <path d={poly(deck.concat(deckB.slice().reverse()))} fill={PAL.woodL} />
        {Array.from({ length: 17 }, (_, i) => 200 + i * 95).map((X) => <rect key={X} x={X - 5} y={bridgeY(X) - 50} width={10} height={50} fill={PAL.wood} />)}
        <path d={poly(line(-46, 190, 1730, 10), false)} fill="none" stroke={PAL.wood} strokeWidth={9} />
      </Block>
      <Block g={0} seed={13}>
        <Carve pts={line(0, 170, 1750)} w={2.6} opts={{ taper: [0.02, 0.02] }} />
        <Carve pts={line(30, 170, 1750)} w={2.4} opts={{ taper: [0.02, 0.02], seed: 3 }} />
        <Carve pts={line(-50, 190, 1730)} w={2.2} opts={{ taper: [0.02, 0.02], seed: 5 }} />
        <Carve pts={line(-41, 190, 1730)} w={1.5} opts={{ taper: [0.02, 0.02], seed: 6 }} />
        {piers.map((X) => { const y = bridgeY(X) + 30, y2 = 900 + (X % 3) * 6; return <g key={X}><Carve pts={[[X - 9, y], [X - 9, y2]]} w={1.8} opts={{ taper: [0, 0.3] }} /><Carve pts={[[X + 9, y], [X + 9, y2]]} w={1.8} opts={{ taper: [0, 0.3] }} /></g>; })}
        <Carve pts={wob([[-20, 700], [120, 690], [260, 730], [300, 820], [240, 960]], 2, 3)} w={2.4} opts={{ taper: [0, 0.3] }} />
        <Carve pts={wob([[1940, 690], [1760, 700], [1660, 740], [1640, 830], [1700, 960]], 2, 4)} w={2.4} opts={{ taper: [0, 0.3] }} />
        <Mountain cx={560} by={600} w={560} h={270} lines lw={1.6} lineCol="#5d6166" />
      </Block>
      <Block g={3} grain={0} baren={0} speck={0.15}>
        <Traveler x={px} y={bridgeY(px) + 1} s={124} mode={t > walk[0] && t < walk[1] ? "walk" : "stand"} ph={tq * 0.9} t={tq} tilt={-0.16} mino />
      </Block>
      <Block g={2} grain={0} baren={0} speck={0.1}>
        {Array.from({ length: 11 }, (_, i) => {
          const bx = 1440 + i * 44 + hash(i) * 20, len = 280 + hash(i + 3) * 300, sw = Math.sin(tq * 2.1 + i * 0.8) * 20 - 14;
          const P = (s: number): Pt => [lerp(bx, bx - 40 + sw, s * s) - 12 * Math.sin(s * 3), 30 + len * s];
          const pts = Array.from({ length: 17 }, (_, k) => P(k / 16));
          return (
            <g key={i}>
              <path d={poly(pts, false)} fill="none" stroke={PAL.sumi} strokeWidth={1.5} />
              {pts.slice(2, 16).map((p, k) => { const sd = (k + 2) % 2 ? 1 : -1; return <ellipse key={k} cx={p[0] + sd * 5} cy={p[1] + 2} rx={8} ry={1.8} transform={`rotate(${sd * 71.6} ${p[0] + sd * 5} ${p[1] + 2})`} fill={PAL.greenD} />; })}
            </g>
          );
        })}
      </Block>
      <Rain t={t} rect={[-56, -162, 1876, 1042]} />
    </>
  );
};

const WC: Pt = [760, 450], WR = 318;
/** 三 茶屋的圆窗：圆窗框住暮色里的大山，梁柱、灰泥墙、灯笼、风铃、红叶枝、铁壶热气 */
export const WindowView: React.FC<{ t: number; W: number }> = ({ t, W }) => {
  const tq = q8(t);
  const pines: Pt[] = [[WC[0] - WR, 700]];
  for (let X = WC[0] - WR; X <= WC[0] + WR; X += 12) pines.push([X, 672 - vnoise(X * 0.04) * 22 - Math.abs(Math.sin(X * 0.09)) * 8]);
  pines.push([WC[0] + WR, 800], [WC[0] - WR, 800]);
  const fs = Math.sin(tq * 3.1) * 0.18, lsw = Math.sin(tq * 1.6) * 0.05;
  const R = mulberry(33), leaves: [number, number, number, number, number][] = [];
  const br: Pt[] = [[0, 0], [-120, 70], [-230, 110], [-330, 190], [-380, 290]];
  const twigs = [[1, -60, 150], [2, -40, 220], [2, 30, 180], [3, -20, 300], [3, 60, 260], [1, 80, 90], [4, 10, 360]];
  const twigEls = twigs.map(([i, dx, dy], k) => { const p = br[i], q: Pt = [p[0] + dx * 0.6 - 40, p[1] + dy * 0.35]; for (let j = 0; j < 5; j++) leaves.push([q[0] + (R() - 0.5) * 90, q[1] + (R() - 0.3) * 70, 16 + R() * 10, R() * TAU, R()]); return <path key={k} d={`M${p[0]} ${p[1]}Q${(p[0] + q[0]) / 2} ${p[1] + 10} ${q[0]} ${q[1]}`} stroke={PAL.sumi} strokeWidth={3} fill="none" />; });
  for (let k = 0; k < 8; k++) { const p = br[1 + (k % 4)]; leaves.push([p[0] + (R() - 0.5) * 70, p[1] + 20 + R() * 40, 14 + R() * 8, R() * TAU, R()]); }
  const fall = (tq * 0.16) % 1;
  return (
    <>
      <Block g={1} grain={0.06} seed={21}>
        <defs><clipPath id="d2win"><circle cx={WC[0]} cy={WC[1]} r={WR} /></clipPath></defs>
        <g clipPath="url(#d2win)">
          <rect x={0} y={0} width={W} height={1080} fill="#f0dcc0" />
          <Bokashi x0={WC[0] - WR} y0={WC[1] - WR} x1={WC[0] + WR} y1={WC[1] + 40} color={PAL.prus} a0={0.95} a1={0} rough={14} seed={21} />
          <Bokashi x0={WC[0] - WR} y0={WC[1] - 20} x1={WC[0] + WR} y1={WC[1] + 170} color="#e9a27c" a0={0} a1={0.85} rough={10} seed={22} />
          <Mountain cx={790} by={700} w={820} h={450} grad={[[0, PAL.prus], [0.55, PAL.prusL], [1, "#7f9cb4"]]} shade={rgba(PAL.prusD, 0.45)} snow={PAL.white} glow="#e9a27c" frac={0.34} seed={5} />
          <Kasumi cx={640} cy={600} w={520} h={30} color={PAL.beniP} a={0.92} />
          <Kasumi cx={980} cy={648} w={460} h={26} color={PAL.beniP} a={0.9} />
          <path d={poly(pines)} fill={PAL.pine} />
        </g>
      </Block>
      <Block g={2} grain={0.018} baren={0.22} seed={22}>
        <path d={`M0 0H${W}V890H0Z M${WC[0] + WR + 16} ${WC[1]}A${WR + 16} ${WR + 16} 0 1 0 ${WC[0] - WR - 16} ${WC[1]}A${WR + 16} ${WR + 16} 0 1 0 ${WC[0] + WR + 16} ${WC[1]}Z`} fill={PAL.plaster} fillRule="evenodd" />
        <circle cx={WC[0]} cy={WC[1]} r={WR + 9} fill="none" stroke={PAL.wood} strokeWidth={22} />
        <rect x={0} y={38} width={W} height={74} fill={PAL.woodD} />
        <rect x={0} y={112} width={W} height={16} fill={PAL.wood} />
        <rect x={44} y={112} width={106} height={778} fill={PAL.woodD} />
        <rect x={W - 110} y={112} width={70} height={778} fill={PAL.woodD} />
        <rect x={0} y={880} width={W} height={200} fill={PAL.woodL} />
        {Array.from({ length: 7 }, (_, i) => 900 + i * i * 4.5 + i * 8).map((y) => <path key={y} d={`M0 ${y}H${W}`} stroke={rgba(PAL.woodD, 0.55)} strokeWidth={2} />)}
        <rect x={1140} y={812} width={22} height={93} fill={PAL.woodD} /><rect x={1790} y={812} width={22} height={93} fill={PAL.woodD} />
        <path d={poly([[1110, 790], [1850, 790], [1854, 842], [1106, 842]])} fill={PAL.beni} />
        <rect x={1106} y={830} width={748} height={12} fill={mix(PAL.beni, "#000000", 0.25)} />
        <path d={poly([[930, 842], [1090, 842], [1080, 906], [940, 906]])} fill={PAL.woodD} />
        <path d="M958 820C958 770 1062 770 1062 820C1062 846 958 846 958 820Z" fill={PAL.sumiL} />
        <path d="M966 800Q1010 700 1054 800" fill="none" stroke={PAL.sumi} strokeWidth={5} />
      </Block>
      <Block g={0} seed={23}>
        <circle cx={WC[0]} cy={WC[1]} r={WR} fill="none" stroke={PAL.sumi} strokeWidth={3} />
        <circle cx={WC[0]} cy={WC[1]} r={WR + 20} fill="none" stroke={PAL.sumi} strokeWidth={2.4} />
        {Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * TAU + 0.2; return <path key={i} d={`M${WC[0] + Math.cos(a) * WR} ${WC[1] + Math.sin(a) * WR}L${WC[0] + Math.cos(a) * (WR + 20)} ${WC[1] + Math.sin(a) * (WR + 20)}`} stroke={PAL.sumi} strokeWidth={2} />; })}
        <g clipPath="url(#d2win)"><Mountain cx={790} by={700} w={820} h={450} lines lw={2.4} snowLine={PAL.prusD} frac={0.34} seed={5} /></g>
        {[[[0, 112], [W, 112], 3], [[0, 128], [W, 128], 2.6], [[150, 128], [150, 890], 2.6], [[W - 110, 128], [W - 110, 890], 2.6], [[0, 880], [W, 880], 3],
          [[1106, 790], [1854, 790], 2.6], [[1106, 842], [1854, 842], 2.6], [[930, 842], [1090, 842], 2.6], [[940, 906], [1080, 906], 2.6]].map(([a, b, w], i) => (
          <Carve key={i} pts={wob([a as Pt, b as Pt], 1.2, (a as Pt)[0] + (b as Pt)[1])} w={w as number} opts={{ taper: [0, 0] }} />
        ))}
      </Block>
      <Block g={3} grain={0} baren={0} speck={0.15}>
        <g transform={`translate(1450 128) rotate(${(lsw * 180) / Math.PI})`}>
          <path d="M0 0L0 40" stroke={PAL.sumi} strokeWidth={2} />
          <rect x={-42} y={40} width={84} height={16} fill={PAL.sumi} /><rect x={-42} y={236} width={84} height={16} fill={PAL.sumi} />
          <ellipse cx={0} cy={146} rx={70} ry={92} fill="#f2dfa8" stroke={PAL.sumi} strokeWidth={2.2} />
          {[-3, -2, -1, 0, 1, 2, 3].map((k) => <path key={k} d={`M${-70 * Math.cos(k * 0.33)} ${146 + k * 25}A${70 * Math.cos(k * 0.33)} 5 0 0 0 ${70 * Math.cos(k * 0.33)} ${146 + k * 25}`} fill="none" stroke={rgba(PAL.sumi, 0.6)} strokeWidth={1} />)}
          <text x={0} y={150} fontFamily={FONT} fontWeight={900} fontSize={86} fill={PAL.beni} textAnchor="middle" dominantBaseline="central" filter="url(#uk-carve)">茶</text>
        </g>
        <g transform={`translate(${WC[0] + 180} 128) rotate(${(fs * 180) / Math.PI})`}>
          <path d="M0 0L0 30M0 58L0 80" stroke={PAL.sumi} strokeWidth={1.4} />
          <path d="M-17 58Q-17 30 0 30Q17 30 17 58Z" fill={rgba("#a9c8d0", 0.95)} stroke={PAL.sumi} strokeWidth={1.4} />
          <rect x={-9} y={80} width={18} height={58} fill={PAL.beniL} stroke={PAL.sumi} strokeWidth={1.4} transform={`rotate(${Math.sin(tq * 3.1 + 1) * 17} 0 80)`} />
        </g>
        <g transform={`translate(1935 8) scale(0.82) rotate(${Math.sin(tq * 1.3) * 1.4})`}>
          <path d={smooth(br)} fill="none" stroke={PAL.sumi} strokeWidth={11} strokeLinecap="round" />
          <path d={smooth(br)} fill="none" stroke="#5a3a2a" strokeWidth={7} strokeLinecap="round" />
          {twigEls}
          {leaves.map(([lx, ly, r, a, c], i) => <Leaf key={i} x={lx} y={ly} r={r} a={a + Math.sin(tq * 2 + lx) * 0.06} color={c < 0.7 ? PAL.beni : c < 0.9 ? "#d0602e" : PAL.ochre} />)}
        </g>
        <Leaf x={1560 - fall * 260 + Math.sin(fall * 12) * 40} y={220 + fall * 640} r={14} a={fall * 9} />
        <Kasa x={1640} y={786} tilt={0.05} lw={2.2} scale={3.1} />
      </Block>
      <Steam x={1094} y={786} tq={tq} n={4} sc={1.1} />
    </>
  );
};
