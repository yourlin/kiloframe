// 示范 D1：一 田毎の朝。空白纸上一版一版印出来（墨线 → 蓝 → 绿 → 红），片名签和印章落下，再揭起；雁阵飞过，旅人沿田埂走来
import React from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  PrintShot, Sheet, Block, Bokashi, Kasumi, Mountain, Pine, Sun, TreeLine, Geese, Traveler, Carve, Cartouche, TitleSlip, Seal,
  PAL, REVEAL_SEC, clamp, seg, ss, lerp, mulberry, vnoise, q8, useSheet, smooth, poly, carve, wob, Pt,
} from "../../kit/ukiyoe";

const HZ = 500;
const ROWS = [516, 540, 568, 600, 638, 684, 740, 806, 890, 980, 1070];
const sc1 = (y: number) => 0.25 + ((y - 500) / 570) * 0.75;
const rowY = (r: number, X: number) => ROWS[r] + (r > 0 && r !== 6 && r !== 7 ? (vnoise(X * 0.003 + r * 3.7) - 0.5) * 16 * sc1(ROWS[r]) + Math.sin(X * 0.0018 + r) * 5 : 0);
const SLANT = 0.28; // 纵埂统一斜度：平行、不汇聚
type Cell = { r: number; q: Pt[]; tint: number; sprout: boolean };
const buildFields = (W: number) => {
  const R = mulberry(42), cells: Cell[] = [], dikes: { r: number; a: Pt; b: Pt; w: number }[] = [];
  for (let r = 0; r < ROWS.length - 1; r++) {
    if (r === 6) continue;
    const y0 = ROWS[r], y1 = ROWS[r + 1], sp = 300 + 260 * sc1((y0 + y1) / 2);
    let X = -300 - R() * sp;
    const xs: number[] = [];
    while (X < W + 300) { xs.push(X); X += sp * (0.55 + R()); }
    for (let i = 0; i < xs.length; i++) {
      const xa = xs[i], xb = xs[i + 1] ?? W + 600, dx = (y1 - y0) * (SLANT + (R() - 0.5) * 0.12);
      cells.push({ r, q: [[xa, rowY(r, xa)], [xb, rowY(r, xb)], [xb + dx, rowY(r + 1, xb + dx)], [xa + dx, rowY(r + 1, xa + dx)]], tint: R(), sprout: r >= 7 ? R() < 0.75 : R() < 0.3 });
      dikes.push({ r, a: [xa, rowY(r, xa)], b: [xa + dx, rowY(r + 1, xa + dx)], w: 3 + 11 * sc1(y1) * (0.6 + R() * 0.8) });
    }
  }
  return { cells, dikes };
};
const rowPts = (r: number, W: number, dy = 0): Pt[] => { const p: Pt[] = []; for (let X = -40; X <= W + 40; X += 60) p.push([X, rowY(r, X) + dy]); return p; };

// 时间（秒）
const PRINT = [0.2, 0.6, 1.0, 1.4];
const TITLE = [1.9, 3.7];

export default function D1() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const { W } = useSheet();
  const t = frame / fps, tq = q8(t);
  const rev = (g: number) => clamp((t - PRINT[g]) / REVEAL_SEC);
  const { cells, dikes } = buildFields(W);
  const titleIn = clamp((t - TITLE[0]) / 0.3), out = ss(seg(t, TITLE[1], TITLE[1] + 0.6));
  const walk = seg(t, 2.6, 7.5);
  return (
    <PrintShot>
      <Sheet border={rev(0)} top={
        out < 1 ? (
          <g opacity={1 - out} transform={`translate(0 ${-out * 30})`}>
            <Cartouche cx={170} y0={100} title="一 稻田之晨" w={104} size={70} p={titleIn} />
            <TitleSlip x0={250} y0={100} title="一张纸上的晨光" sub="FIVE VIEWS ON THE WAY" p={titleIn} />
            <Seal chars="晨光" x={925} y={300} size={80} p={clamp((t - TITLE[0] - 0.45) / 0.3)} seed={9} rot={0.03} />
          </g>
        ) : null
      }>
        {/* 蓝版：天空 ぼかし、远山、水田倒映 */}
        <Block g={1} reveal={rev(1)} grain={0.1} seed={1}>
          <Bokashi x0={0} y0={38} x1={W} y1={360} color={PAL.prus} a0={0.92} a1={0} rough={26} seed={2} />
          <Bokashi x0={0} y0={250} x1={W} y1={HZ} color={PAL.sky} a0={0} a1={0.35} rough={18} seed={6} />
          <Mountain cx={330} by={HZ - 6} w={132} h={64} body={PAL.prusL} snow={PAL.white} frac={0.36} seed={4} />
          <defs>
            {cells.map((c, i) => (
              <linearGradient key={i} id={`d1c${i}`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={c.q[0][1]} y2={c.q[2][1]}>
                <stop offset={0} stopColor={c.tint > 0.8 ? PAL.beniP : PAL.skyL} stopOpacity={0.35} />
                <stop offset={1} stopColor={PAL.sky} stopOpacity={0.95 - c.r * 0.03} />
              </linearGradient>
            ))}
          </defs>
          {cells.map((c, i) => <path key={i} d={poly(c.q)} fill={`url(#d1c${i})`} />)}
          <g opacity={0.4} transform={`translate(0 ${2 * (HZ + 18)}) scale(1 -1)`}><Mountain cx={330} by={HZ + 18} w={132} h={50} body={PAL.prusL} /></g>
          {[[1560, 70], [1655, 54], [1740, 84]].map(([cx, w], i) => <path key={i} d={poly([[cx - w / 2, HZ - 4], [cx - w * 0.28, HZ - 24], [cx + w * 0.28, HZ - 24], [cx + w / 2, HZ - 4]])} fill={PAL.greyD} />)}
        </Block>
        {/* 红版：晨霞、红日、霞带 */}
        <Block g={3} reveal={rev(3)} seed={3}>
          <Bokashi x0={0} y0={330} x1={W} y1={HZ - 2} color={PAL.beniL} a0={0} a1={0.8} rough={14} seed={9} />
          <Sun x={1250} y={452} r={34} part="fill" />
          <Kasumi cx={760} cy={478} w={620} h={18} color={PAL.beniP} a={0.9} />
          <Kasumi cx={1330} cy={492} w={460} h={14} color={PAL.beniP} a={0.85} />
          <Kasumi cx={170} cy={472} w={320} h={13} color={PAL.beniP} a={0.8} />
        </Block>
        {/* 绿版：远树、田埂、主田埂、松 */}
        <Block g={2} reveal={rev(2)} grain={0.03} seed={2}>
          <TreeLine x0={0} x1={W} y={HZ} color={PAL.greenD} />
          {ROWS.slice(1, -1).map((_, k) => { const r = k + 1; if (r === 6 || r === 7) return null; return <path key={r} d={smooth(rowPts(r, W))} fill="none" stroke={PAL.green} strokeWidth={3 + 16 * sc1(ROWS[r])} strokeLinecap="round" />; })}
          {dikes.map((d, i) => <path key={i} d={`M${d.a[0]} ${d.a[1]}L${d.b[0]} ${d.b[1]}`} stroke={PAL.green} strokeWidth={d.w} strokeLinecap="round" />)}
          <rect x={0} y={746} width={W} height={54} fill={PAL.ochreL} />
          <rect x={0} y={738} width={W} height={12} fill={PAL.green} />
          <rect x={0} y={796} width={W} height={12} fill={PAL.greenD} />
          <Pine bx={1790} by={1060} sc={2.6} seed={3} lean={-0.4} lines={false} minI={4} />
          {/* 秧苗：风吹成排起伏（8 格/秒） */}
          <path fill="none" stroke={PAL.greenD} strokeLinecap="round" strokeWidth={1.6} d={cells.filter((c) => c.sprout && c.r >= 3).map((c) => {
            const [a, b, cc, d] = c.q, rows = Math.max(1, Math.round((d[1] - a[1]) / (14 + 26 * sc1(d[1])))); let s = "";
            for (let k = 0; k < rows; k++) {
              const v = (k + 0.6) / (rows + 0.2), y = lerp(a[1], d[1], v), sc = 0.35 + 1.5 * sc1(y), xl = lerp(a[0], d[0], v) + 10 * sc, xr = lerp(b[0], cc[0], v) - 10 * sc;
              for (let X = xl + (k % 2) * 9 * sc; X < xr; X += 22 * sc) { const sw = Math.sin(X * 0.005 - tq * 3.2 + c.r) * 4 * sc; for (const dx of [-4, 0, 4]) s += `M${(X + dx * sc * 0.4).toFixed(1)} ${y.toFixed(1)}Q${(X + dx * sc * 0.7 + sw * 0.3).toFixed(1)} ${(y - 7 * sc).toFixed(1)} ${(X + dx * sc + sw).toFixed(1)} ${(y - (11 - Math.abs(dx) * 0.6) * sc).toFixed(1)}`; }
            }
            return s;
          }).join("")} />
        </Block>
        {/* 墨线版 */}
        <Block g={0} reveal={rev(0)} seed={0}>
          <Mountain cx={330} by={HZ - 6} w={132} h={64} lines lw={1.8} snowLine={PAL.sumi} frac={0.36} seed={4} />
          {ROWS.slice(1, -1).map((_, k) => {
            const r = k + 1; if (r === 6 || r === 7) return null; const w = 3 + 16 * sc1(ROWS[r]);
            return <g key={r} fill={PAL.sumi}><path d={carve(rowPts(r, W, w / 2), 1 + 2.6 * sc1(ROWS[r]), { taper: [0, 0], seed: r, per: 3, jit: 0.55 })} /><path d={carve(rowPts(r, W, -w / 2), 0.6 + 1.2 * sc1(ROWS[r]), { taper: [0, 0], seed: r + 20, per: 3, jit: 0.7 })} /></g>;
          })}
          {dikes.filter((d) => d.r >= 2).map((d, i) => <Carve key={i} pts={[[d.a[0] + d.w * 0.5, d.a[1]], [d.b[0] + d.w * 0.5, d.b[1]]]} w={0.8 + d.w * 0.16} opts={{ taper: [0.15, 0.15], seed: d.a[0], jit: 0.5 }} />)}
          <Carve pts={wob([[0, 738], [700, 739], [1300, 737], [W, 738]], 1.5, 3)} w={2.6} opts={{ taper: [0, 0] }} />
          <Carve pts={wob([[0, 808], [700, 809], [1300, 807], [W, 808]], 1.5, 4)} w={3} opts={{ taper: [0, 0] }} />
          <Pine bx={1790} by={1060} sc={2.6} seed={3} lean={-0.4} fills={false} lw={2.8} minI={4} />
          <Sun x={1250} y={452} r={34} part="line" />
        </Block>
        {/* 每帧动的：雁阵、旅人（8 格/秒） */}
        {t > 2.6 ? <Geese tq={tq} u={(tq - 2.6) / 5} from={[1500, 175]} to={[520, 175]} /> : null}
        <Block g={3} reveal={rev(3)} grain={0} baren={0} speck={0.15}>
          <Traveler x={lerp(1480, 930, walk)} y={772} s={128} mode={t > 2.6 ? "walk" : "stand"} ph={tq * 1.05} t={tq} wind={1} />
        </Block>
      </Sheet>
    </PrintShot>
  );
}
